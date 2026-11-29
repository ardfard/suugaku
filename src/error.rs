use axum::{
    Json,
    extract::rejection::{JsonRejection, PathRejection},
    http::StatusCode,
    response::{IntoResponse, Response},
};
use serde_json::json;

/// JSON API error: `{"error": "<message>", "code": "<machine code>"}`.
#[derive(Debug)]
pub struct ApiError {
    pub status: StatusCode,
    pub code: &'static str,
    pub message: String,
}

pub type ApiResult<T> = Result<T, ApiError>;

impl ApiError {
    pub fn new(status: StatusCode, code: &'static str, message: impl Into<String>) -> Self {
        Self {
            status,
            code,
            message: message.into(),
        }
    }

    pub fn bad_request(message: impl Into<String>) -> Self {
        Self::new(StatusCode::BAD_REQUEST, "bad_request", message)
    }

    pub fn not_found(message: impl Into<String>) -> Self {
        Self::new(StatusCode::NOT_FOUND, "not_found", message)
    }

    pub fn no_profile() -> Self {
        Self::new(
            StatusCode::UNAUTHORIZED,
            "no_profile",
            "Pilih profil terlebih dahulu.",
        )
    }

    pub fn parent_locked() -> Self {
        Self::new(
            StatusCode::FORBIDDEN,
            "parent_locked",
            "Area orang tua terkunci. Masukkan PIN.",
        )
    }

    pub fn wrong_pin() -> Self {
        Self::new(StatusCode::FORBIDDEN, "wrong_pin", "PIN salah.")
    }

    pub fn unauthenticated() -> Self {
        Self::new(
            StatusCode::UNAUTHORIZED,
            "unauthenticated",
            "Silakan masuk terlebih dahulu.",
        )
    }

    pub fn invalid_credentials(status: StatusCode) -> Self {
        Self::new(
            status,
            "invalid_credentials",
            "Email atau kata sandi salah.",
        )
    }

    pub fn email_taken() -> Self {
        Self::new(
            StatusCode::CONFLICT,
            "email_taken",
            "Email ini sudah terdaftar.",
        )
    }

    pub fn registration_closed() -> Self {
        Self::new(
            StatusCode::FORBIDDEN,
            "registration_closed",
            "Pendaftaran akun sedang ditutup.",
        )
    }

    pub fn weak_password() -> Self {
        Self::new(
            StatusCode::BAD_REQUEST,
            "weak_password",
            "Kata sandi harus 8–128 karakter.",
        )
    }

    pub fn invalid_email() -> Self {
        Self::new(
            StatusCode::BAD_REQUEST,
            "invalid_email",
            "Alamat email tidak valid.",
        )
    }

    pub fn rate_limited(message: impl Into<String>) -> Self {
        Self::new(StatusCode::TOO_MANY_REQUESTS, "rate_limited", message)
    }

    pub fn bad_origin() -> Self {
        Self::new(
            StatusCode::FORBIDDEN,
            "bad_origin",
            "Permintaan dari asal (origin) yang tidak diizinkan.",
        )
    }

    pub fn internal() -> Self {
        Self::new(
            StatusCode::INTERNAL_SERVER_ERROR,
            "internal",
            "Terjadi kesalahan di server.",
        )
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        (
            self.status,
            Json(json!({ "error": self.message, "code": self.code })),
        )
            .into_response()
    }
}

impl From<sqlx::Error> for ApiError {
    fn from(e: sqlx::Error) -> Self {
        tracing::error!(error = %e, "database error");
        Self::internal()
    }
}

impl From<anyhow::Error> for ApiError {
    fn from(e: anyhow::Error) -> Self {
        tracing::error!(error = %e, "internal error");
        Self::internal()
    }
}

impl From<JsonRejection> for ApiError {
    fn from(e: JsonRejection) -> Self {
        Self::new(e.status(), "bad_request", e.body_text())
    }
}

impl From<PathRejection> for ApiError {
    fn from(e: PathRejection) -> Self {
        Self::new(e.status(), "bad_request", e.body_text())
    }
}

/// `Json` extractor whose rejection is a JSON `ApiError`.
#[derive(axum::extract::FromRequest)]
#[from_request(via(axum::Json), rejection(ApiError))]
pub struct ApiJson<T>(pub T);
