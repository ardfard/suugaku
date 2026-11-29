use anyhow::Context;
use std::net::SocketAddr;
use suugaku::{
    AppState, Config, build_app,
    content::ContentSource,
    state::{DEFAULT_DATABASE_URL, connect, sanitize_database_url},
};
use tracing_subscriber::EnvFilter;

const USAGE: &str = "usage: suugaku [serve | validate-content [DIR]]";

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        None | Some("serve") => serve().await,
        Some("validate-content") => validate(args.get(1)),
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
        "content OK ({}): {} domains, {} units, {} lessons, {} challenges, {} problems",
        source.describe(),
        content.domains.len(),
        content.units.len(),
        content.lessons.len(),
        content.challenges.len(),
        content.problems.len()
    );
    Ok(())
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
        problems = content.problems.len(),
        "content loaded and validated"
    );

    let database_url =
        std::env::var("DATABASE_URL").unwrap_or_else(|_| DEFAULT_DATABASE_URL.to_string());
    let pool = connect(&database_url).await?;
    let state = AppState::new(pool, content, Config::from_env()).await?;
    tracing::info!(db = %sanitize_database_url(&database_url), "database connected and migrated");

    let host = std::env::var("HOST").unwrap_or_else(|_| "127.0.0.1".to_string());
    let port: u16 = std::env::var("PORT")
        .ok()
        .and_then(|p| p.parse().ok())
        .unwrap_or(8080);
    let addr: SocketAddr = format!("{host}:{port}").parse()?;
    let listener = tokio::net::TcpListener::bind(addr).await?;
    tracing::info!("Suugaku running at http://{addr}");
    axum::serve(listener, build_app(state))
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
