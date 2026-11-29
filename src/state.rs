use crate::content::Content;
use anyhow::{Context, Result};
use chrono::{Duration, NaiveDate, Utc};
use rand::RngCore;
use sqlx::{PgPool, postgres::PgPoolOptions};
use std::sync::{Arc, Mutex};
use std::time::{Duration as StdDuration, Instant};

pub const DEFAULT_DATABASE_URL: &str = "postgres://ardfard@127.0.0.1:5432/suugaku_dev";
/// WIB (UTC+7).
pub const DEFAULT_TZ_OFFSET_MINUTES: i32 = 7 * 60;

#[derive(Debug, Clone)]
pub struct Config {
    /// Mark cookies `Secure` (set when served over HTTPS).
    pub cookie_secure: bool,
    /// Offset from UTC used to decide what "today" is (streaks, due dates).
    pub tz_offset_minutes: i32,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            cookie_secure: false,
            tz_offset_minutes: DEFAULT_TZ_OFFSET_MINUTES,
        }
    }
}

impl Config {
    pub fn from_env() -> Self {
        let cookie_secure = std::env::var("COOKIE_SECURE")
            .map(|v| matches!(v.trim().to_ascii_lowercase().as_str(), "1" | "true" | "yes"))
            .unwrap_or(false);
        let tz_offset_minutes = std::env::var("TZ_OFFSET_MINUTES")
            .ok()
            .and_then(|v| v.trim().parse().ok())
            .unwrap_or(DEFAULT_TZ_OFFSET_MINUTES);
        Self {
            cookie_secure,
            tz_offset_minutes,
        }
    }
}

/// Simple brute-force brake for the parent PIN: after `MAX_FAILURES`
/// consecutive wrong PINs, further attempts are rejected for `LOCKOUT`.
#[derive(Debug, Default)]
pub struct PinGuard {
    failures: u32,
    locked_until: Option<Instant>,
}

impl PinGuard {
    pub const MAX_FAILURES: u32 = 5;
    pub const LOCKOUT: StdDuration = StdDuration::from_secs(60);

    pub fn is_locked(&mut self) -> bool {
        match self.locked_until {
            Some(t) if Instant::now() < t => true,
            Some(_) => {
                self.locked_until = None;
                self.failures = 0;
                false
            }
            None => false,
        }
    }

    pub fn record_failure(&mut self) {
        self.failures += 1;
        if self.failures >= Self::MAX_FAILURES {
            self.locked_until = Some(Instant::now() + Self::LOCKOUT);
        }
    }

    pub fn record_success(&mut self) {
        self.failures = 0;
        self.locked_until = None;
    }
}

#[derive(Clone)]
pub struct AppState {
    pub pool: PgPool,
    pub content: Arc<Content>,
    pub config: Arc<Config>,
    pub hmac_secret: Arc<Vec<u8>>,
    pub pin_guard: Arc<Mutex<PinGuard>>,
}

impl AppState {
    /// Run migrations, ensure the HMAC secret exists, and build the state.
    pub async fn new(pool: PgPool, content: Content, config: Config) -> Result<Self> {
        run_migrations(&pool).await?;
        let hmac_secret = ensure_hmac_secret(&pool).await?;
        Ok(Self {
            pool,
            content: Arc::new(content),
            config: Arc::new(config),
            hmac_secret: Arc::new(hmac_secret),
            pin_guard: Arc::new(Mutex::new(PinGuard::default())),
        })
    }

    /// Local calendar date according to `tz_offset_minutes`.
    pub fn today(&self) -> NaiveDate {
        (Utc::now() + Duration::minutes(self.config.tz_offset_minutes as i64)).date_naive()
    }
}

pub async fn connect(database_url: &str) -> Result<PgPool> {
    PgPoolOptions::new()
        .max_connections(10)
        .acquire_timeout(StdDuration::from_secs(10))
        .connect(database_url)
        .await
        .with_context(|| {
            format!(
                "Failed to connect to PostgreSQL ({})",
                sanitize_database_url(database_url)
            )
        })
}

pub async fn run_migrations(pool: &PgPool) -> Result<()> {
    sqlx::migrate!("./migrations")
        .run(pool)
        .await
        .context("Failed to run PostgreSQL migrations")?;
    Ok(())
}

pub async fn get_setting(pool: &PgPool, key: &str) -> Result<Option<String>, sqlx::Error> {
    sqlx::query_scalar::<_, String>("SELECT value FROM settings WHERE key = $1")
        .bind(key)
        .fetch_optional(pool)
        .await
}

pub async fn set_setting(pool: &PgPool, key: &str, value: &str) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO settings (key, value) VALUES ($1, $2)
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
    )
    .bind(key)
    .bind(value)
    .execute(pool)
    .await?;
    Ok(())
}

async fn ensure_hmac_secret(pool: &PgPool) -> Result<Vec<u8>> {
    let mut bytes = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut bytes);
    // Insert-if-absent so concurrent starts agree on one secret.
    sqlx::query(
        "INSERT INTO settings (key, value) VALUES ('hmac_secret', $1) ON CONFLICT (key) DO NOTHING",
    )
    .bind(hex::encode(bytes))
    .execute(pool)
    .await?;
    let stored = get_setting(pool, "hmac_secret")
        .await?
        .context("hmac_secret missing after insert")?;
    hex::decode(stored.trim()).context("settings.hmac_secret is not valid hex")
}

/// Strip the password from a database URL for logging.
pub fn sanitize_database_url(url: &str) -> String {
    if let Some((scheme, rest)) = url.split_once("://")
        && let Some((creds, host)) = rest.split_once('@')
    {
        let user = creds.split(':').next().unwrap_or("");
        return format!("{}://{}@{}", scheme, user, host);
    }
    url.to_string()
}
