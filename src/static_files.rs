//! Embedded `frontend/dist` with SPA fallback.

use axum::{
    http::{HeaderValue, Method, StatusCode, Uri, header},
    response::{Html, IntoResponse, Response},
};
use rust_embed::RustEmbed;

#[derive(RustEmbed)]
#[folder = "frontend/dist/"]
#[allow_missing = true]
struct FrontendAssets;

const PLACEHOLDER: &str = r#"<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Suugaku</title>
<style>
  body { font-family: system-ui, sans-serif; background: #fdf8f1; color: #2b2b2b;
         display: grid; place-items: center; min-height: 100vh; margin: 0; }
  main { max-width: 32rem; padding: 2rem; text-align: center; }
  h1 { font-size: 2.5rem; margin: 0 0 .5rem; }
  code { background: #f1e8da; padding: .1rem .35rem; border-radius: .25rem; }
</style>
</head>
<body>
<main>
  <h1>🔢 Suugaku</h1>
  <p>Server sudah jalan, tetapi tampilan (frontend) belum dibangun.</p>
  <p>Jalankan <code>make frontend</code> lalu <code>cargo build</code>,
     atau buka server Vite di <code>http://localhost:5173</code> saat <code>make dev</code>.</p>
  <p>API tersedia di <code>/api</code>.</p>
</main>
</body>
</html>
"#;

fn cache_control(path: &str) -> &'static str {
    if path.starts_with("assets/") {
        "public, max-age=31536000, immutable"
    } else {
        "no-cache"
    }
}

fn asset_response(path: &str, bytes: Vec<u8>) -> Response {
    let mime = mime_guess::from_path(path).first_or_octet_stream();
    let mut resp = (StatusCode::OK, bytes).into_response();
    let headers = resp.headers_mut();
    if let Ok(ct) = HeaderValue::from_str(mime.as_ref()) {
        headers.insert(header::CONTENT_TYPE, ct);
    }
    headers.insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static(cache_control(path)),
    );
    resp
}

/// Fallback for everything outside `/api` and `/healthz`.
pub async fn static_handler(method: Method, uri: Uri) -> Response {
    if method != Method::GET && method != Method::HEAD {
        return StatusCode::METHOD_NOT_ALLOWED.into_response();
    }
    let path = uri.path().trim_start_matches('/');
    if path == "api" || path.starts_with("api/") {
        return crate::error::ApiError::not_found("Endpoint tidak ditemukan.").into_response();
    }
    if !path.is_empty()
        && let Some(file) = FrontendAssets::get(path)
    {
        return asset_response(path, file.data.into_owned());
    }
    match FrontendAssets::get("index.html") {
        Some(file) => asset_response("index.html", file.data.into_owned()),
        None => Html(PLACEHOLDER).into_response(),
    }
}
