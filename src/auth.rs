//! Profile session cookie and HMAC-signed parent cookie (DESIGN.md §6 "Sesi").

use crate::error::ApiError;
use crate::state::{AppState, get_setting};
use argon2::{
    Argon2, PasswordHash, PasswordHasher, PasswordVerifier,
    password_hash::{SaltString, rand_core::OsRng},
};
use axum::extract::FromRequestParts;
use axum::http::request::Parts;
use axum_extra::extract::cookie::{Cookie, CookieJar, SameSite};
use chrono::Utc;
use hmac::{Hmac, Mac};
use serde::Serialize;
use sha2::Sha256;
use sqlx::FromRow;
use uuid::Uuid;

pub const PROFILE_COOKIE: &str = "suugaku_profile";
pub const PARENT_COOKIE: &str = "suugaku_parent";
pub const PARENT_SESSION_SECS: i64 = 12 * 60 * 60;
const PROFILE_COOKIE_DAYS: i64 = 365;
pub const PIN_HASH_KEY: &str = "parent_pin_hash";

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct Profile {
    pub id: Uuid,
    pub name: String,
    pub avatar: String,
    pub grade: i32,
}

pub async fn find_profile(pool: &sqlx::PgPool, id: Uuid) -> Result<Option<Profile>, sqlx::Error> {
    sqlx::query_as::<_, Profile>("SELECT id, name, avatar, grade FROM profiles WHERE id = $1")
        .bind(id)
        .fetch_optional(pool)
        .await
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

pub fn parent_cookie(state: &AppState, pin_hash: &str) -> Cookie<'static> {
    let exp = Utc::now().timestamp() + PARENT_SESSION_SECS;
    Cookie::build((PARENT_COOKIE, sign_parent_token(state, exp, pin_hash)))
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

fn mac(state: &AppState, exp: i64, pin_hash: &str) -> Hmac<Sha256> {
    let mut m =
        Hmac::<Sha256>::new_from_slice(&state.hmac_secret).expect("HMAC accepts any key length");
    // Binding the PIN hash means changing the PIN invalidates old sessions.
    m.update(format!("parent|{}|{}", exp, pin_hash).as_bytes());
    m
}

/// Token format: `<unix expiry>.<hex hmac-sha256>`.
pub fn sign_parent_token(state: &AppState, exp: i64, pin_hash: &str) -> String {
    let sig = mac(state, exp, pin_hash).finalize().into_bytes();
    format!("{}.{}", exp, hex::encode(sig))
}

pub fn verify_parent_token(state: &AppState, token: &str, pin_hash: &str) -> bool {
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
    mac(state, exp, pin_hash).verify_slice(&sig).is_ok()
}

pub fn hash_pin(pin: &str) -> anyhow::Result<String> {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(pin.as_bytes(), &salt)
        .map(|h| h.to_string())
        .map_err(|e| anyhow::anyhow!("argon2 hash failed: {e}"))
}

pub fn verify_pin(pin: &str, hash: &str) -> bool {
    PasswordHash::new(hash)
        .map(|parsed| {
            Argon2::default()
                .verify_password(pin.as_bytes(), &parsed)
                .is_ok()
        })
        .unwrap_or(false)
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

pub async fn parent_status(state: &AppState, jar: &CookieJar) -> Result<ParentStatus, ApiError> {
    let pin_hash = get_setting(&state.pool, PIN_HASH_KEY).await?;
    let unlocked = match &pin_hash {
        // No PIN configured yet: there is no gate.
        None => true,
        Some(h) => jar
            .get(PARENT_COOKIE)
            .is_some_and(|c| verify_parent_token(state, c.value(), h)),
    };
    Ok(ParentStatus { pin_hash, unlocked })
}

/// Extractor for the selected profile (`suugaku_profile` cookie). 401 otherwise.
pub struct CurrentProfile(pub Profile);

impl FromRequestParts<AppState> for CurrentProfile {
    type Rejection = ApiError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let jar = CookieJar::from_headers(&parts.headers);
        let id = jar
            .get(PROFILE_COOKIE)
            .and_then(|c| Uuid::parse_str(c.value()).ok())
            .ok_or_else(ApiError::no_profile)?;
        let profile = find_profile(&state.pool, id)
            .await?
            .ok_or_else(ApiError::no_profile)?;
        Ok(CurrentProfile(profile))
    }
}

/// Extractor that passes when no PIN is set or the parent cookie is valid. 403 otherwise.
pub struct ParentAccess;

impl FromRequestParts<AppState> for ParentAccess {
    type Rejection = ApiError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let jar = CookieJar::from_headers(&parts.headers);
        if parent_status(state, &jar).await?.unlocked {
            Ok(ParentAccess)
        } else {
            Err(ApiError::parent_locked())
        }
    }
}
