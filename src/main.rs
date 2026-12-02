use anyhow::Context;
use std::net::SocketAddr;
use suugaku::{
    AppState, Config, accounts, auth, build_app,
    content::ContentSource,
    state::{DEFAULT_DATABASE_URL, connect, run_migrations, sanitize_database_url},
};
use tracing_subscriber::EnvFilter;

const USAGE: &str =
    "usage: suugaku [serve | validate-content [DIR] | user list | user reset-password <EMAIL>]

  user reset-password reads the new password from SUUGAKU_NEW_PASSWORD,
  or prompts for it (without echo). It signs the account out everywhere.";

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        None | Some("serve") => serve().await,
        Some("validate-content") => validate(args.get(1)),
        Some("user") => user_command(&args[1..]).await,
        Some("-h" | "--help" | "help") => {
            println!("{USAGE}");
            Ok(())
        }
        Some(other) => anyhow::bail!("unknown command `{other}`\n{USAGE}"),
    }
}

fn validate(dir: Option<&String>) -> anyhow::Result<()> {
    let source = match dir {
        Some(d) => ContentSource::Dir(d.into()),
        None => ContentSource::from_env(),
    };
    let content = source.load()?;
    for w in &content.warnings {
        println!("warning: {w}");
    }
    println!(
        "content OK ({}): {} domains, {} units, {} lessons, {} challenges, {} simulasi, {} problems",
        source.describe(),
        content.domains.len(),
        content.units.len(),
        content.lessons.len(),
        content.challenges.len(),
        content.simulasi.len(),
        content.problems.len()
    );
    Ok(())
}

fn database_url() -> String {
    std::env::var("DATABASE_URL").unwrap_or_else(|_| DEFAULT_DATABASE_URL.to_string())
}

async fn user_command(args: &[String]) -> anyhow::Result<()> {
    let pool = connect(&database_url()).await?;
    run_migrations(&pool).await?;
    match (args.first().map(String::as_str), args.get(1)) {
        (Some("list"), None) => {
            let users = accounts::list_users(&pool).await?;
            if users.is_empty() {
                println!("no accounts");
            }
            for u in users {
                let last = u
                    .last_login_at
                    .map(|t| t.format("%Y-%m-%d %H:%M").to_string())
                    .unwrap_or_else(|| "never".into());
                println!(
                    "{}  created {}  last login {}  profiles {}  sessions {}  id {}",
                    u.email,
                    u.created_at.format("%Y-%m-%d"),
                    last,
                    u.profiles,
                    u.sessions,
                    u.id
                );
            }
            Ok(())
        }
        (Some("reset-password"), Some(email)) => {
            let email = auth::normalize_email(email).context("invalid email")?;
            let id = accounts::find_user_id(&pool, &email)
                .await?
                .with_context(|| format!("no account with email {email}"))?;
            let password = match std::env::var("SUUGAKU_NEW_PASSWORD") {
                Ok(p) => p,
                Err(_) => {
                    let p = rpassword::prompt_password("New password: ")?;
                    let again = rpassword::prompt_password("Repeat password: ")?;
                    anyhow::ensure!(p == again, "passwords do not match");
                    p
                }
            };
            anyhow::ensure!(
                auth::valid_password(&password),
                "password must be {}–{} characters",
                auth::PASSWORD_MIN,
                auth::PASSWORD_MAX
            );
            let hash = auth::hash_secret(&password)?;
            let revoked = accounts::set_password(&pool, id, &hash, None).await?;
            println!("password updated for {email}; {revoked} session(s) revoked");
            Ok(())
        }
        _ => anyhow::bail!("{USAGE}"),
    }
}

async fn serve() -> anyhow::Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "suugaku=info,tower_http=info".into()),
        )
        .init();

    let source = ContentSource::from_env();
    let content = source.load().context("failed to load content")?;
    for w in &content.warnings {
        tracing::warn!("content: {w}");
    }
    tracing::info!(
        source = %source.describe(),
        units = content.units.len(),
        lessons = content.lessons.len(),
        challenges = content.challenges.len(),
        simulasi = content.simulasi.len(),
        problems = content.problems.len(),
        "content loaded and validated"
    );

    let database_url = database_url();
    let pool = connect(&database_url).await?;
    let config = Config::from_env();
    if config.production && config.allowed_origins.is_empty() {
        tracing::warn!(
            "APP_ENV=production without ALLOWED_ORIGINS: browser writes will be rejected"
        );
    }
    tracing::info!(
        production = config.production,
        registration_open = config.registration_open,
        cookie_secure = config.cookie_secure,
        trust_proxy = config.trust_proxy,
        "config"
    );
    let state = AppState::new(pool, content, config).await?;
    tracing::info!(db = %sanitize_database_url(&database_url), "database connected and migrated");

    let host = std::env::var("HOST").unwrap_or_else(|_| "127.0.0.1".to_string());
    let port: u16 = std::env::var("PORT")
        .ok()
        .and_then(|p| p.parse().ok())
        .unwrap_or(8080);
    let addr: SocketAddr = format!("{host}:{port}").parse()?;
    let listener = tokio::net::TcpListener::bind(addr).await?;
    tracing::info!("Suugaku running at http://{addr}");
    axum::serve(
        listener,
        build_app(state).into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(shutdown_signal())
    .await?;
    Ok(())
}

async fn shutdown_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };
    #[cfg(unix)]
    let terminate = async {
        match tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()) {
            Ok(mut s) => {
                s.recv().await;
            }
            Err(_) => std::future::pending::<()>().await,
        }
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();
    tokio::select! {
        _ = ctrl_c => {},
        _ = terminate => {},
    }
}
