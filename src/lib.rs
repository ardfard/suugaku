pub mod accounts;
pub mod auth;
pub mod content;
pub mod error;
pub mod progress;
pub mod routes;
pub mod state;
pub mod static_files;

use axum::{Router, routing::get};
use tower_http::{limit::RequestBodyLimitLayer, trace::TraceLayer};

pub use state::{AppState, Config};

/// Full application router: `/healthz`, `/readyz`, `/api/*`, and the SPA fallback.
/// Serve it with `into_make_service_with_connect_info::<SocketAddr>()` so the
/// auth rate limits can see the peer address.
pub fn build_app(state: AppState) -> Router {
    Router::new()
        .route("/healthz", get(routes::healthz))
        .route("/readyz", get(routes::readyz))
        .nest("/api", routes::api_router(state.clone()))
        .fallback(static_files::static_handler)
        .layer(RequestBodyLimitLayer::new(64 * 1024))
        .layer(axum::middleware::from_fn(auth::security_headers))
        .layer(TraceLayer::new_for_http())
        .with_state(state)
}
