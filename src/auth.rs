//! Account sessions (DESIGN.md §6b), profile cookie and the HMAC-signed
//! parent cookie (DESIGN.md §6 "Sesi").

use crate::error::ApiError;
use crate::state::AppState;
use argon2::{
    Argon2, PasswordHash, PasswordHasher, PasswordVerifier,
    password_hash::{SaltString, rand_core::OsRng},
};
use axum::extract::{ConnectInfo, FromRequestParts, Request, State};
use axum::http::{HeaderMap, HeaderValue, Method, header, request::Parts};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use axum_extra::extract::cookie::{Cookie, CookieJar, SameSite};
use chrono::{DateTime, Duration, Utc};
use hmac::{Hmac, Mac};
use rand::RngCore;
use serde::Serialize;
use sha2::{Digest, Sha256};
use sqlx::FromRow;
use std::net::SocketAddr;
use std::sync::LazyLock;
use uuid::Uuid;

pub const SESSION_COOKIE: &str = "suugaku_session";
pub const PROFILE_COOKIE: &str = "suugaku_profile";
pub const PARENT_COOKIE: &str = "suugaku_parent";
pub const PARENT_SESSION_SECS: i64 = 12 * 60 * 60;
const PROFILE_COOKIE_DAYS: i64 = 365;
/// Legacy (pre-account) location of the parent PIN; moved to
/// `users.parent_pin_hash` by the first account that registers.
pub const LEGACY_PIN_HASH_KEY: &str = "parent_pin_hash";
/// Sliding expiry is written at most this often per session.
const SESSION_TOUCH_SECS: i64 = 60 * 60;
pub const PASSWORD_MIN: usize = 8;
pub const PASSWORD_MAX: usize = 128;
const EMAIL_MAX: usize = 254;

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct User {
    pub id: Uuid,
    pub email: String,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct Profile {
    pub id: Uuid,
    pub name: String,
    pub avatar: String,
    pub grade: i32,
}

/// Profile `id`, only if it belongs to `user_id`.
pub async fn find_profile(
    pool: &sqlx::PgPool,
    user_id: Uuid,
    id: Uuid,
) -> Result<Option<Profile>, sqlx::Error> {
    sqlx::query_as::<_, Profile>(
        "SELECT id, name, avatar, grade FROM profiles WHERE id = $1 AND user_id = $2",
    )
    .bind(id)
    .bind(user_id)
    .fetch_optional(pool)
    .await
}

// ---------------------------------------------------------------------------
// Email / password
// ---------------------------------------------------------------------------

/// Trim + lowercase + a deliberately simple shape check.
pub fn normalize_email(raw: &str) -> Option<String> {
    let email = raw.trim().to_lowercase();
    if email.is_empty() || email.len() > EMAIL_MAX || email.chars().any(char::is_whitespace) {
        return None;
    }
    let (local, domain) = email.split_once('@')?;
    let domain_ok = !domain.contains('@')
        && domain.contains('.')
        && !domain.starts_with('.')
        && !domain.ends_with('.')
        && !domain.contains("..");
    (!local.is_empty() && domain_ok).then_some(email)
}

pub fn valid_password(password: &str) -> bool {
    (PASSWORD_MIN..=PASSWORD_MAX).contains(&password.chars().count())
}

/// Argon2id hash (PHC string). Used for passwords and PINs.
pub fn hash_secret(secret: &str) -> anyhow::Result<String> {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(secret.as_bytes(), &salt)
        .map(|h| h.to_string())
        .map_err(|e| anyhow::anyhow!("argon2 hash failed: {e}"))
}

pub fn verify_secret(secret: &str, hash: &str) -> bool {
    PasswordHash::new(hash)
        .map(|parsed| {
            Argon2::default()
                .verify_password(secret.as_bytes(), &parsed)
                .is_ok()
        })
        .unwrap_or(false)
}

/// Hash used to burn the same argon2 time when the email is unknown.
static DUMMY_HASH: LazyLock<String> =
    LazyLock::new(|| hash_secret("suugaku-dummy-password").expect("argon2 dummy hash"));

/// Argon2 off the async runtime.
pub async fn hash_password(password: String) -> anyhow::Result<String> {
    tokio::task::spawn_blocking(move || hash_secret(&password)).await?
}

/// Verify against `hash`, or against a dummy hash when `None` (always false).
pub async fn verify_password(password: String, hash: Option<String>) -> bool {
    tokio::task::spawn_blocking(move || match hash {
        Some(h) => verify_secret(&password, &h),
        None => {
            verify_secret(&password, &DUMMY_HASH);
            false
        }
    })
    .await
    .unwrap_or(false)
}

// ---------------------------------------------------------------------------
// Account sessions
// ---------------------------------------------------------------------------

pub fn hash_token(token: &str) -> Vec<u8> {
    Sha256::digest(token.as_bytes()).to_vec()
}

/// Create a session row; returns the raw token for the cookie.
pub async fn create_session(
    state: &AppState,
    user_id: Uuid,
    user_agent: Option<&str>,
) -> Result<String, sqlx::Error> {
    let mut bytes = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut bytes);
    let token = hex::encode(bytes);
    let ua: Option<String> = user_agent.map(|u| u.chars().take(256).collect());
    sqlx::query(
        "INSERT INTO sessions (token_hash, user_id, expires_at, user_agent)
         VALUES ($1, $2, now() + make_interval(days => $3), $4)",
    )
    .bind(hash_token(&token))
    .bind(user_id)
    .bind(state.config.session_ttl_days as i32)
    .bind(ua)
    .execute(&state.pool)
    .await?;
    Ok(token)
}

pub fn session_cookie(state: &AppState, token: &str) -> Cookie<'static> {
    Cookie::build((SESSION_COOKIE, token.to_string()))
        .path("/")
        .http_only(true)
        .same_site(SameSite::Lax)
        .secure(state.config.cookie_secure)
        .max_age(time_days(state.config.session_ttl_days))
        .build()
}

/// The logged-in account and the hash of its session token.
#[derive(Debug, Clone)]
pub struct CurrentUser {
    pub user: User,
    pub token_hash: Vec<u8>,
}

#[derive(FromRow)]
struct SessionRow {
    id: Uuid,
    email: String,
    last_seen_at: DateTime<Utc>,
}

/// Middleware for every protected `/api` route: 401 `unauthenticated` without
/// a live session. Slides the expiry (at most once per hour per session).
pub async fn require_session(
    State(state): State<AppState>,
    mut req: Request,
    next: Next,
) -> Response {
    let jar = CookieJar::from_headers(req.headers());
    let Some(token) = jar.get(SESSION_COOKIE).map(|c| c.value().to_string()) else {
        return ApiError::unauthenticated().into_response();
    };
    let token_hash = hash_token(&token);
    let row = sqlx::query_as::<_, SessionRow>(
        "SELECT u.id, u.email, s.last_seen_at FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = $1 AND s.expires_at > now()",
    )
    .bind(&token_hash)
    .fetch_optional(&state.pool)
    .await;
    let row = match row {
        Ok(Some(r)) => r,
        Ok(None) => return ApiError::unauthenticated().into_response(),
        Err(e) => return ApiError::from(e).into_response(),
    };
    let slide = Utc::now() - row.last_seen_at > Duration::seconds(SESSION_TOUCH_SECS);
    if slide
        && let Err(e) = sqlx::query(
            "UPDATE sessions SET last_seen_at = now(),
                 expires_at = now() + make_interval(days => $2)
             WHERE token_hash = $1",
        )
        .bind(&token_hash)
        .bind(state.config.session_ttl_days as i32)
        .execute(&state.pool)
        .await
    {
        tracing::warn!(error = %e, "failed to extend session");
    }
    req.extensions_mut().insert(CurrentUser {
        user: User {
            id: row.id,
            email: row.email,
        },
        token_hash,
    });
    let mut resp = next.run(req).await;
    // Keep the browser cookie in step with the extended server-side expiry,
    // unless the handler already set/removed the session cookie (logout).
    let handler_touched_session = resp
        .headers()
        .get_all(header::SET_COOKIE)
        .iter()
        .any(|v| v.as_bytes().starts_with(SESSION_COOKIE.as_bytes()));
    if slide
        && !handler_touched_session
        && let Ok(v) = HeaderValue::from_str(&session_cookie(&state, &token).to_string())
    {
        resp.headers_mut().append(header::SET_COOKIE, v);
    }
    resp
}

impl FromRequestParts<AppState> for CurrentUser {
    type Rejection = ApiError;

    async fn from_request_parts(
        parts: &mut Parts,
        _state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        parts
            .extensions
            .get::<CurrentUser>()
            .cloned()
            .ok_or_else(ApiError::unauthenticated)
    }
}

/// Client IP for rate limiting. Proxy headers are honoured only with
/// `TRUST_PROXY=true` (cloudflared on loopback is then the only client).
pub fn client_ip(state: &AppState, headers: &HeaderMap, peer: Option<SocketAddr>) -> String {
    if state.config.trust_proxy {
        let header_str = |name: &str| {
            headers
                .get(name)
                .and_then(|v| v.to_str().ok())
                .map(str::trim)
                .filter(|v| !v.is_empty())
        };
        if let Some(ip) = header_str("cf-connecting-ip") {
            return ip.to_string();
        }
        // The right-most entry is the one added by the (trusted) proxy itself.
        if let Some(ip) = header_str("x-forwarded-for")
            .and_then(|v| v.rsplit(',').next())
            .map(str::trim)
            .filter(|v| !v.is_empty())
        {
            return ip.to_string();
        }
    }
    peer.map(|p| p.ip().to_string())
        .unwrap_or_else(|| "unknown".to_string())
}

/// Extractor for [`client_ip`].
pub struct ClientIp(pub String);

impl FromRequestParts<AppState> for ClientIp {
    type Rejection = std::convert::Infallible;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let peer = parts
            .extensions
            .get::<ConnectInfo<SocketAddr>>()
            .map(|c| c.0);
        Ok(ClientIp(client_ip(state, &parts.headers, peer)))
    }
}

/// CSRF brake (production only): non-GET `/api` requests carrying an `Origin`
/// header must come from `ALLOWED_ORIGINS`. JSON bodies are enforced by the
/// `Json` extractor's Content-Type check; cookies are SameSite=Lax.
pub async fn check_origin(State(state): State<AppState>, req: Request, next: Next) -> Response {
    let safe = matches!(*req.method(), Method::GET | Method::HEAD | Method::OPTIONS);
    if state.config.production
        && !safe
        && let Some(origin) = req.headers().get(header::ORIGIN)
    {
        let origin = origin.to_str().unwrap_or("").trim_end_matches('/');
        if !state.config.allowed_origins.iter().any(|o| o == origin) {
            return ApiError::bad_origin().into_response();
        }
    }
    next.run(req).await
}

/// Baseline security headers for every response.
pub async fn security_headers(req: Request, next: Next) -> Response {
    let mut resp = next.run(req).await;
    let h = resp.headers_mut();
    let mut set = |name: &'static str, value: &'static str| {
        if !h.contains_key(name) {
            h.insert(name, HeaderValue::from_static(value));
        }
    };
    set("x-content-type-options", "nosniff");
    set("referrer-policy", "strict-origin-when-cross-origin");
    set("x-frame-options", "DENY");
    // Everything (JS, CSS, KaTeX and UI fonts) is self-hosted. Inline styles
    // are needed by KaTeX output, React style props and inline SVG visuals.
    set(
        "content-security-policy",
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; \
         img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; \
         object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
    );
    resp
}

pub fn profile_cookie(state: &AppState, id: Uuid) -> Cookie<'static> {
    Cookie::build((PROFILE_COOKIE, id.to_string()))
        .path("/")
        .http_only(true)
        .same_site(SameSite::Lax)
        .secure(state.config.cookie_secure)
        .max_age(time_days(PROFILE_COOKIE_DAYS))
        .build()
}

pub fn parent_cookie(state: &AppState, user_id: Uuid, pin_hash: &str) -> Cookie<'static> {
    let exp = Utc::now().timestamp() + PARENT_SESSION_SECS;
    Cookie::build((
        PARENT_COOKIE,
        sign_parent_token(state, user_id, exp, pin_hash),
    ))
    .path("/")
    .http_only(true)
    .same_site(SameSite::Lax)
    .secure(state.config.cookie_secure)
    .max_age(cookie::time::Duration::seconds(PARENT_SESSION_SECS))
    .build()
}

pub fn removal_cookie(name: &'static str) -> Cookie<'static> {
    Cookie::build(name).path("/").build()
}

fn time_days(days: i64) -> cookie::time::Duration {
    cookie::time::Duration::days(days)
}

fn mac(state: &AppState, user_id: Uuid, exp: i64, pin_hash: &str) -> Hmac<Sha256> {
    let mut m =
        Hmac::<Sha256>::new_from_slice(&state.hmac_secret).expect("HMAC accepts any key length");
    // Binding the account means a cookie never unlocks another family's area;
    // binding the PIN hash means changing the PIN invalidates old sessions.
    m.update(format!("parent|{}|{}|{}", user_id, exp, pin_hash).as_bytes());
    m
}

/// Token format: `<unix expiry>.<hex hmac-sha256>`.
pub fn sign_parent_token(state: &AppState, user_id: Uuid, exp: i64, pin_hash: &str) -> String {
    let sig = mac(state, user_id, exp, pin_hash).finalize().into_bytes();
    format!("{}.{}", exp, hex::encode(sig))
}

pub fn verify_parent_token(state: &AppState, user_id: Uuid, token: &str, pin_hash: &str) -> bool {
    let Some((exp, sig)) = token.split_once('.') else {
        return false;
    };
    let Ok(exp) = exp.parse::<i64>() else {
        return false;
    };
    if exp <= Utc::now().timestamp() {
        return false;
    }
    let Ok(sig) = hex::decode(sig) else {
        return false;
    };
    mac(state, user_id, exp, pin_hash)
        .verify_slice(&sig)
        .is_ok()
}

pub fn hash_pin(pin: &str) -> anyhow::Result<String> {
    hash_secret(pin)
}

pub fn verify_pin(pin: &str, hash: &str) -> bool {
    verify_secret(pin, hash)
}

pub fn valid_pin_format(pin: &str) -> bool {
    pin.len() == 4 && pin.bytes().all(|b| b.is_ascii_digit())
}

/// Parent gate state for the current request.
#[derive(Debug, Clone)]
pub struct ParentStatus {
    pub pin_hash: Option<String>,
    pub unlocked: bool,
}

pub async fn parent_status(
    state: &AppState,
    user_id: Uuid,
    jar: &CookieJar,
) -> Result<ParentStatus, ApiError> {
    let pin_hash: Option<String> =
        sqlx::query_scalar("SELECT parent_pin_hash FROM users WHERE id = $1")
            .bind(user_id)
            .fetch_optional(&state.pool)
            .await?
            .flatten();
    let unlocked = match &pin_hash {
        // No PIN configured yet: there is no gate.
        None => true,
        Some(h) => jar
            .get(PARENT_COOKIE)
            .is_some_and(|c| verify_parent_token(state, user_id, c.value(), h)),
    };
    Ok(ParentStatus { pin_hash, unlocked })
}

/// Extractor for the selected profile (`suugaku_profile` cookie), which must
/// belong to the logged-in account. 401 `no_profile` otherwise.
pub struct CurrentProfile(pub Profile);

impl FromRequestParts<AppState> for CurrentProfile {
    type Rejection = ApiError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let user = CurrentUser::from_request_parts(parts, state).await?;
        let jar = CookieJar::from_headers(&parts.headers);
        let id = jar
            .get(PROFILE_COOKIE)
            .and_then(|c| Uuid::parse_str(c.value()).ok())
            .ok_or_else(ApiError::no_profile)?;
        let profile = find_profile(&state.pool, user.user.id, id)
            .await?
            .ok_or_else(ApiError::no_profile)?;
        Ok(CurrentProfile(profile))
    }
}

/// Extractor that passes when the account has no PIN or the parent cookie is
/// valid for it. 403 otherwise.
pub struct ParentAccess;

impl FromRequestParts<AppState> for ParentAccess {
    type Rejection = ApiError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let user = CurrentUser::from_request_parts(parts, state).await?;
        let jar = CookieJar::from_headers(&parts.headers);
        if parent_status(state, user.user.id, &jar).await?.unlocked {
            Ok(ParentAccess)
        } else {
            Err(ApiError::parent_locked())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn email_rules() {
        assert_eq!(
            normalize_email("  Ibu.Budi+x@Example.CO.id ").as_deref(),
            Some("ibu.budi+x@example.co.id")
        );
        for bad in [
            "", "nope", "a@b", "a b@c.de", "@x.id", "a@@x.id", "a@.x", "a@x.", "a@x..id",
        ] {
            assert_eq!(normalize_email(bad), None, "{bad}");
        }
        let long = format!("{}@example.com", "a".repeat(242));
        assert_eq!(long.len(), 254);
        assert!(normalize_email(&long).is_some());
        assert!(normalize_email(&format!("a{long}")).is_none());
    }

    #[test]
    fn password_rules() {
        assert!(!valid_password("1234567"));
        assert!(valid_password("12345678"));
        assert!(valid_password(&"x".repeat(128)));
        assert!(!valid_password(&"x".repeat(129)));
        // Counted in characters, not bytes.
        assert!(valid_password("ñññññññn"));
    }
}
