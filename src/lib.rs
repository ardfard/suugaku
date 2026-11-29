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

/// Full application router: `/healthz`, `/api/*`, and the SPA fallback.
pub fn build_app(state: AppState) -> Router {
    Router::new()
        .route("/healthz", get(routes::healthz))
        .nest("/api", routes::api_router())
        .fallback(static_files::static_handler)
        .layer(RequestBodyLimitLayer::new(64 * 1024))
        .layer(TraceLayer::new_for_http())
        .with_state(state)
}
