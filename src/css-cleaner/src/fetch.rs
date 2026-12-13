// src/css-cleaner/src/fetch.rs
//
// POST /v1/css/stylesheet/fetch: gets a stylesheet from its origin with dw-fetch,
// resolves its relative URLs and cleans it as the stylesheet route would.
//
// Authors:
//      Mark Smith <mark@dreamwidth.org>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself. For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

use std::future::Future;
use std::sync::Arc;
use std::time::Duration;

use axum::body::Bytes;
use axum::extract::{Query, State};
use axum::http::{HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::post;
use axum::Router;
use dw_css_cleaner::{clean_stylesheet, resolve_urls, Profile};
use dw_fetch::{FetchError, Fetched, Fetcher, Limits, Url};
use serde::Deserialize;

use crate::store::Store;
use crate::{respond, select_profile};

// What the Perl proxy's fetch allows (DW::Controller::CSSProxy and LWP).
const DEFAULT_TIMEOUT_MS: u64 = 2000;
const DEFAULT_MAX_BYTES: usize = 300 * 1024;
const MAX_REDIRECTS: usize = 7;

const ERROR_HEADER: &str = "x-dw-css-fetch-error";
const ORIGIN_URL_HEADER: &str = "x-dw-css-origin-url";
const ORIGIN_STATUS_HEADER: &str = "x-dw-css-origin-status";
const ORIGIN_PRAGMA_HEADER: &str = "x-dw-css-origin-pragma";

/// Where stylesheets come from. The service only ever uses [`Fetcher`]; tests
/// put their own in its place.
pub trait Origin: Clone + Send + Sync + 'static {
    fn get(
        &self,
        url: &str,
        limits: &Limits,
    ) -> impl Future<Output = Result<Fetched, FetchError>> + Send;
}

impl Origin for Fetcher {
    async fn get(&self, url: &str, limits: &Limits) -> Result<Fetched, FetchError> {
        Fetcher::get(self, url, limits).await
    }
}

#[derive(Clone)]
struct Fetching<O> {
    store: Arc<Store>,
    origin: O,
}

#[derive(Deserialize)]
struct FetchRequest {
    url: String,
    timeout_ms: Option<u64>,
    max_bytes: Option<usize>,
}

pub fn routes<O: Origin>(store: Arc<Store>, origin: O) -> Router {
    Router::new()
        .route("/v1/css/stylesheet/fetch", post(stylesheet::<O>))
        .with_state(Fetching { store, origin })
}

async fn stylesheet<O: Origin>(
    State(fetching): State<Fetching<O>>,
    Query(query): Query<Vec<(String, String)>>,
    request: Bytes,
) -> Response {
    // Chosen before waiting on the origin, so a reload meanwhile changes nothing.
    let profiles = fetching.store.snapshot();
    let default = Some(profiles.default_stylesheet());
    let profile = match select_profile(&profiles, &query, default) {
        Ok(profile) => profile,
        Err(status) => return status.into_response(),
    };

    let Ok(request) = serde_json::from_slice::<FetchRequest>(&request) else {
        return failure(StatusCode::BAD_REQUEST, "invalid_request");
    };
    if let Err(error) = check_requested(&request.url) {
        return failure(StatusCode::BAD_REQUEST, reason(&error));
    }
    let limits = Limits {
        timeout: Duration::from_millis(request.timeout_ms.unwrap_or(DEFAULT_TIMEOUT_MS)),
        max_body_bytes: request.max_bytes.unwrap_or(DEFAULT_MAX_BYTES),
        max_redirects: MAX_REDIRECTS,
    };
    let fetched = match fetching.origin.get(&request.url, &limits).await {
        Ok(fetched) => fetched,
        Err(error) => return origin_failure(&error),
    };

    let base = fetched.url.clone();
    let clean = move |source: &[u8], profile: &Profile| {
        clean_stylesheet(resolve_urls(source, &base).as_bytes(), profile)
    };
    let mut response = respond(Ok(profile), Bytes::from(fetched.body), clean, None).await;

    if response.status() == StatusCode::OK {
        let headers = response.headers_mut();
        headers.insert(ORIGIN_STATUS_HEADER, HeaderValue::from(fetched.status));
        // A parsed URL is ASCII, and a header the origin sent can be sent on.
        if let Ok(url) = HeaderValue::from_str(fetched.url.as_str()) {
            headers.insert(ORIGIN_URL_HEADER, url);
        }
        if let Some(Ok(pragma)) = fetched
            .pragma
            .map(|pragma| HeaderValue::from_bytes(pragma.as_bytes()))
        {
            headers.insert(ORIGIN_PRAGMA_HEADER, pragma);
        }
    }
    response
}

/// What is wrong with the URL asked for. The fetcher refuses the same things in
/// a redirect, where they are the origin's failure and not the caller's.
fn check_requested(url: &str) -> Result<(), FetchError> {
    let url = Url::parse(url).map_err(|_| FetchError::InvalidUrl)?;
    if !matches!(url.scheme(), "http" | "https") {
        Err(FetchError::UnsupportedScheme)
    } else if !url.username().is_empty() || url.password().is_some() {
        Err(FetchError::CredentialsInUrl)
    } else {
        Ok(())
    }
}

fn reason(error: &FetchError) -> &'static str {
    match error {
        FetchError::InvalidUrl => "invalid_url",
        FetchError::UnsupportedScheme => "unsupported_scheme",
        FetchError::CredentialsInUrl => "credentials_in_url",
        FetchError::AddressNotAllowed => "address_not_allowed",
        FetchError::Resolve(_) => "resolve",
        FetchError::Transport(_) => "transport",
        FetchError::Status { .. } => "status",
        FetchError::InvalidRedirect => "invalid_redirect",
        FetchError::TooManyRedirects => "too_many_redirects",
        FetchError::UnsupportedEncoding => "unsupported_encoding",
        FetchError::BodyTooLarge => "body_too_large",
        FetchError::Timeout => "timeout",
    }
}

fn failure(status: StatusCode, reason: &'static str) -> Response {
    (status, [(ERROR_HEADER, reason)]).into_response()
}

fn origin_failure(error: &FetchError) -> Response {
    // The error's text has neither the URL nor anything the origin sent.
    eprintln!("could not fetch CSS: {error}");
    let status = match error {
        FetchError::Timeout => StatusCode::GATEWAY_TIMEOUT,
        _ => StatusCode::BAD_GATEWAY,
    };
    let mut response = failure(status, reason(error));
    if let FetchError::Status { status, .. } = error {
        response
            .headers_mut()
            .insert(ORIGIN_STATUS_HEADER, HeaderValue::from(*status));
    }
    response
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::Mutex;

    use axum::body::{to_bytes, Body};
    use axum::http::{header, HeaderMap, Request};
    use tower::ServiceExt;

    use super::*;
    use crate::store;
    use crate::tests::{post_to, two_profiles, ProfilesFile};
    use crate::{PROFILE_HEADER, PROFILE_REVISION_HEADER, REVISION_HEADER};

    type Reply = dyn Fn(&str, &Limits) -> Result<Fetched, FetchError> + Send + Sync;

    /// An origin inside the test: no names are looked up and nothing is sent.
    #[derive(Clone)]
    struct Fixture(Arc<Reply>);

    impl Origin for Fixture {
        async fn get(&self, url: &str, limits: &Limits) -> Result<Fetched, FetchError> {
            (self.0)(url, limits)
        }
    }

    fn origin(
        reply: impl Fn(&str, &Limits) -> Result<Fetched, FetchError> + Send + Sync + 'static,
    ) -> Fixture {
        Fixture(Arc::new(reply))
    }

    fn found(url: &str, body: &str) -> Fetched {
        Fetched {
            url: Url::parse(url).unwrap(),
            status: 200,
            content_type: Some("text/css".to_string()),
            pragma: None,
            body: body.as_bytes().to_vec(),
            redirects: 0,
        }
    }

    async fn fetch(
        store: &Arc<Store>,
        origin: &Fixture,
        query: &str,
        request: &str,
    ) -> (StatusCode, HeaderMap, Bytes) {
        let request = Request::post(format!("/v1/css/stylesheet/fetch{query}"))
            .body(Body::from(request.to_string()))
            .unwrap();
        let router = crate::router(store.clone(), origin.clone());
        let response = router.oneshot(request).await.unwrap();
        let status = response.status();
        let headers = response.headers().clone();
        let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
        (status, headers, body)
    }

    type Failure = fn() -> FetchError;

    const REQUEST: &str = r#"{"url": "http://example.com/site.css"}"#;

    #[tokio::test]
    async fn cleans_a_fetched_stylesheet_as_if_its_resolved_text_had_been_posted() {
        let (store, _) =
            store::open(concat!(env!("CARGO_MANIFEST_DIR"), "/profiles.json").into()).unwrap();
        let origin = origin(|url, limits| {
            assert_eq!(url, "http://example.com/site.css");
            assert_eq!(limits.timeout, Duration::from_secs(2));
            assert_eq!(limits.max_body_bytes, 300 * 1024);
            assert_eq!(limits.max_redirects, 7);
            let mut fetched = found(
                "https://cdn.example.net/styles/v2/site.css?v=3",
                r##"@import url(more.css);
                a { background: url(a.png), url("/b.png"), url('//img.example.org/c.png') }
                b { background-image: image-set("d.png" 1x, url(../e.png) 2x) }
                c { filter: url(#blur); cursor: url(https://example.com/f.cur), auto }
                @media (min-resolution: 2dppx) { d { background: url(g.png) } }
                d { background: url(javascript:void) ; color: green }"##,
            );
            // A redirect: the base is where it ended, not what was asked for.
            fetched.redirects = 1;
            fetched.pragma = Some("no-cache".to_string());
            Ok(fetched)
        });
        let resolved = r##"@import url(https://cdn.example.net/styles/v2/more.css);
            a { background: url(https://cdn.example.net/styles/v2/a.png),
                url("https://cdn.example.net/b.png"), url('https://img.example.org/c.png') }
            b { background-image: image-set("https://cdn.example.net/styles/v2/d.png" 1x,
                url(https://cdn.example.net/styles/e.png) 2x) }
            c { filter: url(#blur); cursor: url(https://example.com/f.cur), auto }
            @media (min-resolution: 2dppx) {
                d { background: url(https://cdn.example.net/styles/v2/g.png) }
            }
            d { background: url(javascript:void) ; color: green }"##;

        let (status, headers, body) = fetch(&store, &origin, "", REQUEST).await;
        assert_eq!(status, StatusCode::OK);
        let (_, posted_headers, posted) = post_to(&store, "/v1/css/stylesheet", resolved).await;
        assert_eq!(body, posted);
        let text = std::str::from_utf8(&body).unwrap();
        assert!(
            text.contains("https://cdn.example.net/styles/v2/g.png"),
            "{text}"
        );
        assert!(text.contains("#blur"), "{text}");
        assert!(!text.contains("javascript"), "{text}");
        for name in [
            header::CONTENT_TYPE.as_str(),
            PROFILE_HEADER,
            PROFILE_REVISION_HEADER,
            REVISION_HEADER,
        ] {
            assert_eq!(headers[name], posted_headers[name], "{name}");
        }
        assert_eq!(headers[ORIGIN_STATUS_HEADER], "200");
        assert_eq!(
            headers[ORIGIN_URL_HEADER],
            "https://cdn.example.net/styles/v2/site.css?v=3"
        );
        assert_eq!(headers[ORIGIN_PRAGMA_HEADER], "no-cache");
        assert!(!headers.contains_key(ERROR_HEADER));
    }

    #[tokio::test]
    async fn keeps_the_profile_chosen_before_the_fetch() {
        let before = two_profiles(r#""https""#);
        let file = ProfilesFile::new("fetch-profile", &before);
        let (store, watcher) = store::open(file.0.clone()).unwrap();
        let revision = |name| store.snapshot().get(name).unwrap().revision().to_string();
        let old = (revision("one"), revision("two"));

        // The file changes while the origin is being waited on.
        let watcher = Mutex::new(watcher);
        let calls = Arc::new(AtomicUsize::new(0));
        let counted = calls.clone();
        let reloads = origin(move |url, _| {
            counted.fetch_add(1, Ordering::SeqCst);
            file.write(
                &two_profiles(r#""http""#)
                    .replace(r#""stylesheet": "one""#, r#""stylesheet": "two""#)
                    .replace(r#""at_rules": [],"#, r#""at_rules": ["supports"],"#),
            );
            watcher.lock().unwrap().poll();
            Ok(found(url, "@media screen { p { color: green } }"))
        });

        let (status, headers, body) = fetch(&store, &reloads, "", REQUEST).await;
        assert_eq!(status, StatusCode::OK);
        assert_ne!(revision("one"), old.0, "the reload happened");
        assert_eq!(headers[PROFILE_HEADER], "one");
        assert_eq!(headers[PROFILE_REVISION_HEADER], old.0.as_str());
        assert_eq!(headers[REVISION_HEADER], old.0.as_str());
        assert!(body.is_empty(), "the old default removes @media");
        assert!(!headers.contains_key(ORIGIN_PRAGMA_HEADER));

        let (_, headers, body) = fetch(&store, &reloads, "?profile=two", REQUEST).await;
        assert_eq!(headers[PROFILE_HEADER], "two");
        assert!(!body.is_empty());

        let asked = calls.load(Ordering::SeqCst);
        for (query, expected) in [
            ("?profile=three", StatusCode::NOT_FOUND),
            ("?profile=", StatusCode::BAD_REQUEST),
            ("?profile=two&profile=one", StatusCode::BAD_REQUEST),
        ] {
            let (status, headers, _) = fetch(&store, &reloads, query, REQUEST).await;
            assert_eq!(status, expected, "{query}");
            assert!(!headers.contains_key(ORIGIN_STATUS_HEADER), "{query}");
        }
        assert_eq!(calls.load(Ordering::SeqCst), asked, "nothing was fetched");
    }

    #[tokio::test]
    async fn passes_on_the_budgets_a_caller_names() {
        let file = ProfilesFile::new("fetch-budgets", &two_profiles(r#""https""#));
        let (store, _) = store::open(file.0.clone()).unwrap();
        let origin = origin(|url, limits| {
            assert_eq!(limits.timeout, Duration::from_millis(45_000));
            assert_eq!(limits.max_body_bytes, 5_000_000);
            Ok(found(url, ""))
        });
        let request = r#"{"url": "https://example.com/a.css",
            "timeout_ms": 45000, "max_bytes": 5000000}"#;
        let (status, headers, body) = fetch(&store, &origin, "", request).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(headers[PROFILE_HEADER], "one");
        assert!(body.is_empty());
    }

    #[tokio::test]
    async fn tells_a_bad_request_from_a_failing_origin() {
        let file = ProfilesFile::new("fetch-errors", &two_profiles(r#""https""#));
        let (store, _) = store::open(file.0.clone()).unwrap();

        let unused = origin(|_, _| panic!("a bad request fetches nothing"));
        for (request, expected) in [
            ("", "invalid_request"),
            ("p {}", "invalid_request"),
            ("{}", "invalid_request"),
            (r#"{"url": 1}"#, "invalid_request"),
            (
                r#"{"url": "https://example.com/", "timeout_ms": -1}"#,
                "invalid_request",
            ),
            (
                r#"{"url": "https://example.com/", "max_bytes": "1"}"#,
                "invalid_request",
            ),
            (r#"{"url": "site.css"}"#, "invalid_url"),
            (
                r#"{"url": "ftp://example.com/a.css"}"#,
                "unsupported_scheme",
            ),
            (
                r#"{"url": "https://name:word@example.com/a.css"}"#,
                "credentials_in_url",
            ),
        ] {
            let (status, headers, body) = fetch(&store, &unused, "", request).await;
            assert_eq!(status, StatusCode::BAD_REQUEST, "{request}");
            assert_eq!(headers[ERROR_HEADER], expected, "{request}");
            assert!(body.is_empty(), "{request}");
        }

        let gateway = StatusCode::BAD_GATEWAY;
        let failures: [(Failure, StatusCode, &str); 5] = [
            (|| FetchError::BodyTooLarge, gateway, "body_too_large"),
            (
                || FetchError::TooManyRedirects,
                gateway,
                "too_many_redirects",
            ),
            // a redirect to something the request itself could not have named
            (
                || FetchError::UnsupportedScheme,
                gateway,
                "unsupported_scheme",
            ),
            (
                || FetchError::AddressNotAllowed,
                gateway,
                "address_not_allowed",
            ),
            (
                || FetchError::Timeout,
                StatusCode::GATEWAY_TIMEOUT,
                "timeout",
            ),
        ];
        for (error, expected_status, expected) in failures {
            let failing = origin(move |_, _| Err(error()));
            let (status, headers, body) = fetch(&store, &failing, "", REQUEST).await;
            assert_eq!(status, expected_status, "{expected}");
            assert_eq!(headers[ERROR_HEADER], expected);
            assert!(body.is_empty(), "{expected}");
            assert!(!headers.contains_key(PROFILE_HEADER), "{expected}");
        }

        let missing = origin(|url, _| {
            Err(FetchError::Status {
                status: 404,
                url: Url::parse(url).unwrap(),
                redirects: 0,
            })
        });
        let (status, headers, body) = fetch(&store, &missing, "", REQUEST).await;
        assert_eq!(status, StatusCode::BAD_GATEWAY);
        assert_eq!(headers[ERROR_HEADER], "status");
        assert_eq!(headers[ORIGIN_STATUS_HEADER], "404");
        assert!(!headers.contains_key(ORIGIN_URL_HEADER));
        assert!(body.is_empty());
    }
}
