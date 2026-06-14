use axum::{http::StatusCode, response::{IntoResponse, Json, Response}};
use serde_json::json;

#[derive(thiserror::Error, Debug)]
pub enum AppError {
    #[error("not found")]
    NotFound,
    #[error(transparent)]
    Sqlx(#[from] sqlx::Error),
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        let (status, msg) = match &self {
            AppError::NotFound => (StatusCode::NOT_FOUND, "not found"),
            AppError::Sqlx(_) => (StatusCode::INTERNAL_SERVER_ERROR, "database error"),
        };
        (status, Json(json!({ "error": msg }))).into_response()
    }
}
