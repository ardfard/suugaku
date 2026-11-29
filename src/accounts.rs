//! `/api/auth/*`: email + password accounts (DESIGN.md §6b), plus the helpers
//! behind the `suugaku user ...` CLI.

use crate::auth::{
    self, ClientIp, CurrentUser, LEGACY_PIN_HASH_KEY, PARENT_COOKIE, PROFILE_COOKIE,
    SESSION_COOKIE, User,
};
use crate::error::{ApiError, ApiJson, ApiResult};
use crate::state::AppState;
use axum::{
    Json, Router,
    extract::State,
    http::{HeaderMap, StatusCode, header},
    routing::{get, post},
};
use axum_extra::extract::CookieJar;
use chrono::{DateTime, Utc};
use serde::Deserialize;
use serde_json::{Value, json};
use sqlx::{FromRow, PgPool};
use uuid::Uuid;

/// Reachable without a session.
pub fn public_router() -> Router<AppState> {
    Router::new()
        .route("/auth/register", post(register))
        .route("/auth/login", post(login))
        .route("/auth/config", get(config))
}

/// Behind `auth::require_session`.
pub fn session_router() -> Router<AppState> {
    Router::new()
        .route("/auth/logout", post(logout))
        .route("/auth/me", get(me))
        .route("/auth/password", post(change_password))
}

#[derive(Deserialize)]
struct Credentials {
    email: String,
    password: String,
}

fn user_agent(headers: &HeaderMap) -> Option<&str> {
    headers
        .get(header::USER_AGENT)
        .and_then(|v| v.to_str().ok())
}

fn too_many_attempts() -> ApiError {
    ApiError::rate_limited("Terlalu banyak percobaan. Coba lagi beberapa menit lagi.")
}

/// 10 login/register attempts per minute per client IP.
fn limit_ip(state: &AppState, ip: &str) -> ApiResult<()> {
    if state.auth_limits.per_ip.check_and_record(ip) {
        Ok(())
    } else {
        Err(too_many_attempts())
    }
}

/// Fresh session cookie; drop any profile/parent cookie from a previous account.
fn signed_in(state: &AppState, jar: CookieJar, token: &str) -> CookieJar {
    jar.add(auth::session_cookie(state, token))
        .remove(auth::removal_cookie(PROFILE_COOKIE))
        .remove(auth::removal_cookie(PARENT_COOKIE))
}

async fn config(State(state): State<AppState>) -> Json<Value> {
    Json(json!({ "registration_open": state.config.registration_open }))
}

async fn register(
    State(state): State<AppState>,
    ClientIp(ip): ClientIp,
    headers: HeaderMap,
    jar: CookieJar,
    ApiJson(body): ApiJson<Credentials>,
) -> ApiResult<(StatusCode, CookieJar, Json<Value>)> {
    limit_ip(&state, &ip)?;
    if !state.config.registration_open {
        return Err(ApiError::registration_closed());
    }
    let email = auth::normalize_email(&body.email).ok_or_else(ApiError::invalid_email)?;
    if !auth::valid_password(&body.password) {
        return Err(ApiError::weak_password());
    }
    let hash = auth::hash_password(body.password).await?;
    let user = create_user(&state.pool, &email, &hash)
        .await?
        .ok_or_else(ApiError::email_taken)?;
    let token = auth::create_session(&state, user.id, user_agent(&headers)).await?;
    tracing::info!(user = %user.id, "account registered");
    Ok((
        StatusCode::CREATED,
        signed_in(&state, jar, &token),
        Json(json!({ "user": user })),
    ))
}

/// Insert the account; `None` when the email is taken. The very first account
/// claims profiles (and the parent PIN) left over from before accounts existed.
pub async fn create_user(
    pool: &PgPool,
    email: &str,
    password_hash: &str,
) -> Result<Option<User>, sqlx::Error> {
    let mut tx = pool.begin().await?;
    // Serialise registrations so exactly one account sees "no users yet".
    sqlx::query("SELECT pg_advisory_xact_lock(hashtext('suugaku.register'))")
        .execute(&mut *tx)
        .await?;
    let first: bool = sqlx::query_scalar("SELECT NOT EXISTS (SELECT 1 FROM users)")
        .fetch_one(&mut *tx)
        .await?;
    let user = sqlx::query_as::<_, User>(
        "INSERT INTO users (email, password_hash) VALUES ($1, $2)
         ON CONFLICT (email) DO NOTHING RETURNING id, email",
    )
    .bind(email)
    .bind(password_hash)
    .fetch_optional(&mut *tx)
    .await?;
    let Some(user) = user else {
        return Ok(None);
    };
    if first {
        let claimed = sqlx::query("UPDATE profiles SET user_id = $1 WHERE user_id IS NULL")
            .bind(user.id)
            .execute(&mut *tx)
            .await?
            .rows_affected();
        sqlx::query(
            "UPDATE users SET parent_pin_hash =
                 (SELECT value FROM settings WHERE key = $2)
             WHERE id = $1",
        )
        .bind(user.id)
        .bind(LEGACY_PIN_HASH_KEY)
        .execute(&mut *tx)
        .await?;
        sqlx::query("DELETE FROM settings WHERE key = $1")
            .bind(LEGACY_PIN_HASH_KEY)
            .execute(&mut *tx)
            .await?;
        if claimed > 0 {
            tracing::info!(user = %user.id, profiles = claimed, "claimed pre-account profiles");
        }
    }
    tx.commit().await?;
    Ok(Some(user))
}

#[derive(FromRow)]
struct LoginRow {
    id: Uuid,
    email: String,
    password_hash: String,
}

async fn login(
    State(state): State<AppState>,
    ClientIp(ip): ClientIp,
    headers: HeaderMap,
    jar: CookieJar,
    ApiJson(body): ApiJson<Credentials>,
) -> ApiResult<(CookieJar, Json<Value>)> {
    limit_ip(&state, &ip)?;
    let email = auth::normalize_email(&body.email);
    let email_key = email
        .clone()
        .unwrap_or_else(|| body.email.trim().to_lowercase());
    let failures = &state.auth_limits.per_email_failures;
    if failures.is_limited(&email_key) {
        return Err(too_many_attempts());
    }
    let row = match &email {
        Some(e) => {
            sqlx::query_as::<_, LoginRow>(
                "SELECT id, email, password_hash FROM users WHERE email = $1",
            )
            .bind(e)
            .fetch_optional(&state.pool)
            .await?
        }
        None => None,
    };
    // Unknown email still runs a (dummy) argon2 verify: same timing.
    let ok =
        auth::verify_password(body.password, row.as_ref().map(|r| r.password_hash.clone())).await;
    let Some(row) = row.filter(|_| ok) else {
        failures.record(&email_key);
        return Err(ApiError::invalid_credentials(StatusCode::UNAUTHORIZED));
    };
    failures.clear(&email_key);
    sqlx::query("UPDATE users SET last_login_at = now() WHERE id = $1")
        .bind(row.id)
        .execute(&state.pool)
        .await?;
    // Opportunistic cleanup of dead sessions.
    sqlx::query("DELETE FROM sessions WHERE expires_at < now()")
        .execute(&state.pool)
        .await?;
    let token = auth::create_session(&state, row.id, user_agent(&headers)).await?;
    let user = User {
        id: row.id,
        email: row.email,
    };
    Ok((
        signed_in(&state, jar, &token),
        Json(json!({ "user": user })),
    ))
}

async fn logout(
    State(state): State<AppState>,
    current: CurrentUser,
    jar: CookieJar,
) -> ApiResult<(CookieJar, StatusCode)> {
    sqlx::query("DELETE FROM sessions WHERE token_hash = $1")
        .bind(&current.token_hash)
        .execute(&state.pool)
        .await?;
    let jar = jar
        .remove(auth::removal_cookie(SESSION_COOKIE))
        .remove(auth::removal_cookie(PROFILE_COOKIE))
        .remove(auth::removal_cookie(PARENT_COOKIE));
    Ok((jar, StatusCode::NO_CONTENT))
}

async fn me(State(state): State<AppState>, current: CurrentUser) -> Json<Value> {
    Json(json!({
        "user": current.user,
        "registration_open": state.config.registration_open,
    }))
}

#[derive(Deserialize)]
struct PasswordBody {
    current_password: String,
    new_password: String,
}

async fn change_password(
    State(state): State<AppState>,
    current: CurrentUser,
    ApiJson(body): ApiJson<PasswordBody>,
) -> ApiResult<StatusCode> {
    if !auth::valid_password(&body.new_password) {
        return Err(ApiError::weak_password());
    }
    let failures = &state.auth_limits.per_email_failures;
    let email_key = current.user.email.clone();
    if failures.is_limited(&email_key) {
        return Err(too_many_attempts());
    }
    let hash: Option<String> = sqlx::query_scalar("SELECT password_hash FROM users WHERE id = $1")
        .bind(current.user.id)
        .fetch_optional(&state.pool)
        .await?;
    if !auth::verify_password(body.current_password, hash).await {
        failures.record(&email_key);
        return Err(ApiError::invalid_credentials(StatusCode::FORBIDDEN));
    }
    failures.clear(&email_key);
    let new_hash = auth::hash_password(body.new_password).await?;
    set_password(
        &state.pool,
        current.user.id,
        &new_hash,
        Some(&current.token_hash),
    )
    .await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Store a new password hash and revoke the account's sessions, except `keep`.
pub async fn set_password(
    pool: &PgPool,
    user_id: Uuid,
    password_hash: &str,
    keep: Option<&[u8]>,
) -> Result<u64, sqlx::Error> {
    let mut tx = pool.begin().await?;
    sqlx::query("UPDATE users SET password_hash = $2 WHERE id = $1")
        .bind(user_id)
        .bind(password_hash)
        .execute(&mut *tx)
        .await?;
    let revoked = sqlx::query(
        "DELETE FROM sessions WHERE user_id = $1 AND ($2::bytea IS NULL OR token_hash <> $2)",
    )
    .bind(user_id)
    .bind(keep)
    .execute(&mut *tx)
    .await?
    .rows_affected();
    tx.commit().await?;
    Ok(revoked)
}

// ---------------------------------------------------------------------------
// CLI (`suugaku user ...`)
// ---------------------------------------------------------------------------

#[derive(Debug, FromRow)]
pub struct UserSummary {
    pub id: Uuid,
    pub email: String,
    pub created_at: DateTime<Utc>,
    pub last_login_at: Option<DateTime<Utc>>,
    pub profiles: i64,
    pub sessions: i64,
}

pub async fn list_users(pool: &PgPool) -> Result<Vec<UserSummary>, sqlx::Error> {
    sqlx::query_as::<_, UserSummary>(
        "SELECT u.id, u.email, u.created_at, u.last_login_at,
                (SELECT COUNT(*) FROM profiles p WHERE p.user_id = u.id) AS profiles,
                (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND s.expires_at > now())
                    AS sessions
         FROM users u ORDER BY u.created_at",
    )
    .fetch_all(pool)
    .await
}

pub async fn find_user_id(pool: &PgPool, email: &str) -> Result<Option<Uuid>, sqlx::Error> {
    sqlx::query_scalar("SELECT id FROM users WHERE email = $1")
        .bind(email)
        .fetch_optional(pool)
        .await
}
