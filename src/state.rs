use crate::content::Content;
use anyhow::{Context, Result};
use chrono::{DateTime, Duration, NaiveDate, Utc};
use rand::RngCore;
use sqlx::{PgPool, postgres::PgPoolOptions};
use std::collections::{HashMap, VecDeque};
use std::sync::{Arc, Mutex};
use std::time::{Duration as StdDuration, Instant};
use uuid::Uuid;

pub const DEFAULT_DATABASE_URL: &str = "postgres://ardfard@127.0.0.1:5432/suugaku_dev";
/// WIB (UTC+7).
pub const DEFAULT_TZ_OFFSET_MINUTES: i32 = 7 * 60;

pub const DEFAULT_SESSION_TTL_DAYS: i64 = 30;

#[derive(Debug, Clone)]
pub struct Config {
    /// Mark cookies `Secure` (set when served over HTTPS).
    pub cookie_secure: bool,
    /// Offset from UTC used to decide what "today" is (streaks, due dates).
    pub tz_offset_minutes: i32,
    /// `APP_ENV=production`: enables the Origin check (CSRF).
    pub production: bool,
    /// `REGISTRATION=open|closed`.
    pub registration_open: bool,
    /// Take the client IP from `CF-Connecting-IP` / `X-Forwarded-For`.
    pub trust_proxy: bool,
    /// Origins accepted on non-GET `/api` requests in production.
    pub allowed_origins: Vec<String>,
    pub session_ttl_days: i64,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            cookie_secure: false,
            tz_offset_minutes: DEFAULT_TZ_OFFSET_MINUTES,
            production: false,
            registration_open: true,
            trust_proxy: false,
            allowed_origins: Vec::new(),
            session_ttl_days: DEFAULT_SESSION_TTL_DAYS,
        }
    }
}

fn env_bool(key: &str) -> Option<bool> {
    std::env::var(key)
        .ok()
        .map(|v| matches!(v.trim().to_ascii_lowercase().as_str(), "1" | "true" | "yes"))
}

impl Config {
    pub fn from_env() -> Self {
        let production = std::env::var("APP_ENV")
            .map(|v| v.trim().eq_ignore_ascii_case("production"))
            .unwrap_or(false);
        let cookie_secure = env_bool("COOKIE_SECURE").unwrap_or(production);
        let tz_offset_minutes = std::env::var("TZ_OFFSET_MINUTES")
            .ok()
            .and_then(|v| v.trim().parse().ok())
            .unwrap_or(DEFAULT_TZ_OFFSET_MINUTES);
        let registration_open = std::env::var("REGISTRATION")
            .map(|v| !v.trim().eq_ignore_ascii_case("closed"))
            .unwrap_or(true);
        let allowed_origins = std::env::var("ALLOWED_ORIGINS")
            .unwrap_or_default()
            .split(',')
            .map(|o| o.trim().trim_end_matches('/').to_string())
            .filter(|o| !o.is_empty())
            .collect();
        let session_ttl_days = std::env::var("SESSION_TTL_DAYS")
            .ok()
            .and_then(|v| v.trim().parse().ok())
            .filter(|d: &i64| *d > 0)
            .unwrap_or(DEFAULT_SESSION_TTL_DAYS);
        Self {
            cookie_secure,
            tz_offset_minutes,
            production,
            registration_open,
            trust_proxy: env_bool("TRUST_PROXY").unwrap_or(false),
            allowed_origins,
            session_ttl_days,
        }
    }
}

/// In-memory sliding-window limiter: at most `max` hits per `window` per key.
#[derive(Debug)]
pub struct RateLimiter {
    max: usize,
    window: StdDuration,
    hits: Mutex<HashMap<String, VecDeque<Instant>>>,
}

impl RateLimiter {
    pub fn new(max: usize, window: StdDuration) -> Self {
        Self {
            max,
            window,
            hits: Mutex::new(HashMap::new()),
        }
    }

    fn prune(&self, map: &mut HashMap<String, VecDeque<Instant>>, key: &str, now: Instant) {
        if let Some(q) = map.get_mut(key) {
            while q
                .front()
                .is_some_and(|t| now.duration_since(*t) >= self.window)
            {
                q.pop_front();
            }
        }
        // Bound memory: drop idle keys once the map gets large.
        if map.len() > 10_000 {
            map.retain(|_, q| {
                q.back()
                    .is_some_and(|t| now.duration_since(*t) < self.window)
            });
        }
    }

    /// True when `key` is already at the limit (does not record a hit).
    pub fn is_limited(&self, key: &str) -> bool {
        let now = Instant::now();
        let mut map = self.hits.lock().expect("rate limiter poisoned");
        self.prune(&mut map, key, now);
        map.get(key).is_some_and(|q| q.len() >= self.max)
    }

    pub fn record(&self, key: &str) {
        let now = Instant::now();
        let mut map = self.hits.lock().expect("rate limiter poisoned");
        self.prune(&mut map, key, now);
        map.entry(key.to_string()).or_default().push_back(now);
    }

    /// Record a hit; false (and nothing recorded) when the limit is reached.
    pub fn check_and_record(&self, key: &str) -> bool {
        let now = Instant::now();
        let mut map = self.hits.lock().expect("rate limiter poisoned");
        self.prune(&mut map, key, now);
        let q = map.entry(key.to_string()).or_default();
        if q.len() >= self.max {
            return false;
        }
        q.push_back(now);
        true
    }

    pub fn clear(&self, key: &str) {
        self.hits.lock().expect("rate limiter poisoned").remove(key);
    }
}

/// Rate limits from DESIGN.md §6b.
#[derive(Debug)]
pub struct AuthLimits {
    /// Login + register attempts per client IP: 10 per minute.
    pub per_ip: RateLimiter,
    /// Failed password checks per email: 5 per 15 minutes.
    pub per_email_failures: RateLimiter,
}

impl Default for AuthLimits {
    fn default() -> Self {
        Self {
            per_ip: RateLimiter::new(10, StdDuration::from_secs(60)),
            per_email_failures: RateLimiter::new(5, StdDuration::from_secs(15 * 60)),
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
    /// Parent PIN brute-force brake, per account.
    pub pin_guards: Arc<Mutex<HashMap<Uuid, PinGuard>>>,
    pub auth_limits: Arc<AuthLimits>,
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
            pin_guards: Arc::new(Mutex::new(HashMap::new())),
            auth_limits: Arc::new(AuthLimits::default()),
        })
    }

    /// Local calendar date for a UTC timestamp according to `tz_offset_minutes`.
    pub fn local_date(&self, ts: DateTime<Utc>) -> NaiveDate {
        (ts + Duration::minutes(self.config.tz_offset_minutes as i64)).date_naive()
    }

    /// Local calendar date according to `tz_offset_minutes`.
    pub fn today(&self) -> NaiveDate {
        self.local_date(Utc::now())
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
