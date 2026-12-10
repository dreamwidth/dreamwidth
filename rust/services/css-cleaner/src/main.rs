// services/css-cleaner/src/main.rs
//
// HTTP front end for the dw-css-cleaner library. Meant for private callers on a
// trusted network: it has no authentication, and it never fetches anything.
//
// Authors:
//      Mark Smith <mark@dreamwidth.org>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself. For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

use axum::body::Bytes;
use axum::extract::DefaultBodyLimit;
use axum::http::{header, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::post;
use axum::Router;
use dw_css_cleaner::{clean_stylesheet, CleanError, POLICY_REVISION};

const BIND_VARIABLE: &str = "DW_CSS_CLEANER_BIND";
const DEFAULT_BIND: &str = "127.0.0.1:8190";
const REVISION_HEADER: &str = "x-dw-css-policy-revision";

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let bind = std::env::var(BIND_VARIABLE).unwrap_or_else(|_| DEFAULT_BIND.to_string());
    let listener = tokio::net::TcpListener::bind(&bind).await?;
    eprintln!(
        "dw-css-cleaner {POLICY_REVISION} listening on {}",
        listener.local_addr()?
    );
    axum::serve(listener, router()).await?;
    Ok(())
}

fn router() -> Router {
    Router::new()
        .route("/v1/css/stylesheet", post(stylesheet))
        // The caller decides how much CSS to accept; it caps what it fetches.
        .layer(DefaultBodyLimit::disable())
}

async fn stylesheet(source: Bytes) -> Response {
    // Parsing is CPU bound, so keep it off the threads that serve connections.
    match tokio::task::spawn_blocking(move || clean_stylesheet(&source)).await {
        Ok(Ok(css)) => (
            [
                (header::CONTENT_TYPE.as_str(), "text/css; charset=utf-8"),
                (REVISION_HEADER, POLICY_REVISION),
            ],
            css,
        )
            .into_response(),
        Ok(Err(error)) => {
            eprintln!("{error}");
            let status = match error {
                CleanError::Parse(_) => StatusCode::UNPROCESSABLE_ENTITY,
                CleanError::Serialize(_) => StatusCode::INTERNAL_SERVER_ERROR,
            };
            status.into_response()
        }
        Err(error) => {
            eprintln!("cleaner task failed: {error}");
            StatusCode::INTERNAL_SERVER_ERROR.into_response()
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::body::{to_bytes, Body};
    use axum::http::Request;
    use tower::ServiceExt;

    async fn post_css(css: String) -> (StatusCode, Option<String>, Bytes) {
        let request = Request::post("/v1/css/stylesheet")
            .body(Body::from(css))
            .unwrap();
        let response = router().oneshot(request).await.unwrap();
        let status = response.status();
        let revision = response
            .headers()
            .get(REVISION_HEADER)
            .map(|value| value.to_str().unwrap().to_string());
        let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
        (status, revision, body)
    }

    #[tokio::test]
    async fn empty_result_is_a_success_with_a_revision() {
        let (status, revision, body) = post_css("@import 'other.css';".to_string()).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(revision.as_deref(), Some(POLICY_REVISION));
        assert!(body.is_empty());
    }

    #[tokio::test]
    async fn accepts_bodies_over_the_framework_default_limit() {
        // Axum rejects bodies over 2 MB unless the limit is disabled.
        let css = "p { color: green }\n".repeat(150_000);
        let (status, _, body) = post_css(css).await;
        assert_eq!(status, StatusCode::OK);
        assert!(!body.is_empty());
    }
}
