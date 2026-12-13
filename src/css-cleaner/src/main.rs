// src/css-cleaner/src/main.rs
//
// HTTP front end for the dw-css-cleaner library. Meant for private callers on a
// trusted network: it has no authentication. Only the route in fetch.rs fetches
// anything.
//
// Authors:
//      Mark Smith <mark@dreamwidth.org>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself. For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

mod batch;
mod fetch;
mod store;

use std::path::PathBuf;
use std::sync::Arc;

use axum::body::Bytes;
use axum::extract::{DefaultBodyLimit, Query, State};
use axum::http::{header, HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::post;
use axum::Router;
use dw_css_cleaner::compare::{compare, Kind};
use dw_css_cleaner::{
    clean_declarations, clean_stylesheet, is_profile_name, CleanError, Profile, ProfileSet,
    ENGINE_REVISION,
};
use dw_fetch::Fetcher;

use fetch::Origin;
use store::Store;

const BIND_VARIABLE: &str = "DW_CSS_CLEANER_BIND";
const DEFAULT_BIND: &str = "127.0.0.1:8190";
const PROFILES_VARIABLE: &str = "DW_CSS_CLEANER_PROFILES";
/// Where the file is when running from `src/`.
const DEFAULT_PROFILES: &str = "css-cleaner/profiles.json";
const COMPARE_HEADER: &str = "x-dw-css-compare";
const COMPARISON_HEADER: &str = "x-dw-css-comparison";
const REVISION_HEADER: &str = "x-dw-css-policy-revision";
const PROFILE_HEADER: &str = "x-dw-css-profile";
const PROFILE_REVISION_HEADER: &str = "x-dw-css-profile-revision";
#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let path = std::env::var_os(PROFILES_VARIABLE)
        .map_or_else(|| PathBuf::from(DEFAULT_PROFILES), PathBuf::from);
    let (store, watcher) = store::open(path.clone())?;
    eprintln!(
        "loaded {}: {}",
        path.display(),
        store::describe(&store.snapshot())
    );
    watcher.spawn()?;
    let fetcher = Fetcher::new()?;

    let bind = std::env::var(BIND_VARIABLE).unwrap_or_else(|_| DEFAULT_BIND.to_string());
    let listener = tokio::net::TcpListener::bind(&bind).await?;
    eprintln!(
        "dw-css-cleaner {ENGINE_REVISION} listening on {}",
        listener.local_addr()?
    );
    axum::serve(listener, router(store, fetcher)).await?;
    Ok(())
}

fn router(store: Arc<Store>, origin: impl Origin) -> Router {
    let fetching = fetch::routes(store.clone(), origin);
    Router::new()
        .route("/v1/css/stylesheet", post(stylesheet))
        .route("/v1/css/declarations", post(declarations))
        .route("/v1/css/batch", post(batch::route))
        .with_state(store)
        .merge(fetching)
        // The caller decides how much CSS to accept, or to have fetched.
        .layer(DefaultBodyLimit::disable())
}

/// The profile the query asks for, or the route's configured default. A request
/// which names none, where there is no default, is incomplete.
fn select_profile(
    profiles: &ProfileSet,
    query: &[(String, String)],
    default: Option<&Arc<Profile>>,
) -> Result<Arc<Profile>, StatusCode> {
    let mut named = query.iter().filter(|(key, _)| key == "profile");
    match (named.next(), named.next()) {
        (None, _) => select_named(profiles, None, default),
        (Some((_, name)), None) => select_named(profiles, Some(name), default),
        _ => Err(StatusCode::BAD_REQUEST),
    }
}

/// [`select_profile`] once the request is down to the one name, or none.
fn select_named(
    profiles: &ProfileSet,
    name: Option<&str>,
    default: Option<&Arc<Profile>>,
) -> Result<Arc<Profile>, StatusCode> {
    match name {
        None => default.cloned().ok_or(StatusCode::BAD_REQUEST),
        Some(name) if is_profile_name(name) => {
            profiles.get(name).cloned().ok_or(StatusCode::NOT_FOUND)
        }
        Some(_) => Err(StatusCode::BAD_REQUEST),
    }
}

async fn stylesheet(
    State(store): State<Arc<Store>>,
    Query(query): Query<Vec<(String, String)>>,
    headers: HeaderMap,
    source: Bytes,
) -> Response {
    let profiles = store.snapshot();
    let default = Some(profiles.default_stylesheet());
    let profile = select_profile(&profiles, &query, default);
    let comparison = headers
        .get(COMPARE_HEADER)
        .is_some_and(|v| v == "1")
        .then_some(Kind::Stylesheet);
    respond(profile, source, clean_stylesheet, comparison).await
}

async fn declarations(
    State(store): State<Arc<Store>>,
    Query(query): Query<Vec<(String, String)>>,
    headers: HeaderMap,
    source: Bytes,
) -> Response {
    let profiles = store.snapshot();
    let default = profiles.default_declarations();
    let profile = select_profile(&profiles, &query, default);
    let comparison = headers
        .get(COMPARE_HEADER)
        .is_some_and(|v| v == "1")
        .then_some(Kind::Declarations);
    respond(profile, source, clean_declarations, comparison).await
}

/// One profile from one snapshot does the cleaning and names itself in the
/// headers, whatever is loaded meanwhile.
async fn respond(
    profile: Result<Arc<Profile>, StatusCode>,
    source: Bytes,
    clean: impl FnOnce(&[u8], &Profile) -> Result<String, CleanError> + Send + 'static,
    comparison: Option<Kind>,
) -> Response {
    let profile = match profile {
        Ok(profile) => profile,
        Err(status) => return status.into_response(),
    };

    // Parsing is CPU bound, so keep it off the threads that serve connections.
    let cleaner = profile.clone();
    let work = move || {
        let css = clean(&source, &cleaner)?;
        let comparison = comparison.map(|kind| compare(kind, &source, &css).0);
        Ok((css, comparison))
    };
    match tokio::task::spawn_blocking(work).await {
        Ok(Ok((css, comparison))) => {
            let mut response = (
                [
                    (header::CONTENT_TYPE.as_str(), "text/css; charset=utf-8"),
                    (REVISION_HEADER, profile.revision()),
                    (PROFILE_HEADER, profile.name()),
                    (PROFILE_REVISION_HEADER, profile.revision()),
                ],
                css,
            )
                .into_response();
            if let Some(result) = comparison {
                response.headers_mut().insert(
                    COMPARISON_HEADER,
                    axum::http::HeaderValue::from_static(result),
                );
            }
            response
        }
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
    use axum::http::{HeaderMap, Request};
    use tower::ServiceExt;

    /// A profiles file in a directory of its own, removed when dropped.
    pub(crate) struct ProfilesFile(pub(crate) PathBuf);

    impl ProfilesFile {
        pub(crate) fn new(test: &str, contents: &str) -> Self {
            let directory =
                std::env::temp_dir().join(format!("dw-css-cleaner-{}-{test}", std::process::id()));
            std::fs::create_dir_all(&directory).unwrap();
            let file = ProfilesFile(directory.join("profiles.json"));
            file.write(contents);
            file
        }

        pub(crate) fn write(&self, contents: &str) {
            std::fs::write(&self.0, contents).unwrap();
        }

        /// Replaces the file by rename, keeping its modification time.
        fn replace(&self, contents: &str) {
            let modified = std::fs::metadata(&self.0).unwrap().modified().unwrap();
            let next = self.0.with_extension("next");
            std::fs::write(&next, contents).unwrap();
            let file = std::fs::File::options().write(true).open(&next).unwrap();
            file.set_modified(modified).unwrap();
            std::fs::rename(next, &self.0).unwrap();
        }
    }

    impl Drop for ProfilesFile {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(self.0.parent().unwrap());
        }
    }

    pub(crate) fn two_profiles(second_schemes: &str) -> String {
        format!(
            r#"{{"schema": 1, "defaults": {{"stylesheet": "one"}}, "profiles": {{
                "one": {{"at_rules": [], "urls": {{"schemes": ["https"],
                    "allow_without_scheme": true}}}},
                "two": {{"at_rules": ["media"], "urls": {{"schemes": [{second_schemes}],
                    "allow_without_scheme": true}}}}
            }}}}"#
        )
    }

    async fn post_css(
        store: &Arc<Store>,
        query: &str,
        css: &str,
    ) -> (StatusCode, HeaderMap, Bytes) {
        post_to(store, &format!("/v1/css/stylesheet{query}"), css).await
    }

    async fn post_list(
        store: &Arc<Store>,
        query: &str,
        css: &str,
    ) -> (StatusCode, HeaderMap, Bytes) {
        post_to(store, &format!("/v1/css/declarations{query}"), css).await
    }

    pub(crate) async fn post_to(
        store: &Arc<Store>,
        uri: &str,
        css: impl AsRef<[u8]>,
    ) -> (StatusCode, HeaderMap, Bytes) {
        let request = Request::post(uri)
            .body(Body::from(css.as_ref().to_vec()))
            .unwrap();
        let origin = Fetcher::new().unwrap();
        let response = router(store.clone(), origin)
            .oneshot(request)
            .await
            .unwrap();
        let status = response.status();
        let headers = response.headers().clone();
        let body = to_bytes(response.into_body(), usize::MAX).await.unwrap();
        (status, headers, body)
    }

    #[tokio::test]
    async fn selects_the_named_profile_or_the_default() {
        let file = ProfilesFile::new("select", &two_profiles(r#""https""#));
        let (store, _) = store::open(file.0.clone()).unwrap();
        let css = "@media screen { p { color: green } }";

        let (status, headers, body) = post_css(&store, "", css).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(headers[PROFILE_HEADER], "one");
        assert_eq!(headers[REVISION_HEADER], headers[PROFILE_REVISION_HEADER]);
        assert!(body.is_empty(), "an empty result is a success");

        let (status, named, body) = post_css(&store, "?profile=two", css).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(named[PROFILE_HEADER], "two");
        assert_ne!(named[REVISION_HEADER], headers[REVISION_HEADER]);
        assert!(!body.is_empty());

        for (query, expected) in [
            ("?profile=three", StatusCode::NOT_FOUND),
            ("?profile=", StatusCode::BAD_REQUEST),
            ("?profile", StatusCode::BAD_REQUEST),
            ("?profile=Two", StatusCode::BAD_REQUEST),
            ("?profile=two&profile=one", StatusCode::BAD_REQUEST),
            ("?other=1", StatusCode::OK),
        ] {
            let (status, _, _) = post_css(&store, query, css).await;
            assert_eq!(status, expected, "{query}");
        }
    }

    #[tokio::test]
    async fn selects_a_declarations_profile_only_when_one_is_named_or_configured() {
        let without = two_profiles(r#""https""#);
        let file = ProfilesFile::new("declarations", &without);
        let (store, mut watcher) = store::open(file.0.clone()).unwrap();
        let css = "color: green";

        // the stylesheet default does not stand in for a missing one
        let (status, _, _) = post_list(&store, "", css).await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        let (status, headers, body) = post_list(&store, "?profile=one", css).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(headers[PROFILE_HEADER], "one");
        assert_eq!(body, "color: green");

        file.write(&without.replace(
            r#""stylesheet": "one""#,
            r#""stylesheet": "one", "declarations": "two""#,
        ));
        watcher.poll();
        let (status, headers, body) = post_list(&store, "", "").await;
        assert_eq!(status, StatusCode::OK);
        assert!(body.is_empty(), "an empty style is a success");
        assert_eq!(headers[header::CONTENT_TYPE], "text/css; charset=utf-8");
        assert_eq!(headers[PROFILE_HEADER], "two");
        let revision = store.snapshot().get("two").unwrap().revision().to_string();
        assert_eq!(headers[REVISION_HEADER], revision.as_str());
        assert_eq!(headers[PROFILE_REVISION_HEADER], revision.as_str());
        let (_, headers, _) = post_list(&store, "?profile=one", css).await;
        assert_eq!(headers[PROFILE_HEADER], "one");

        for (query, expected) in [
            ("?profile=three", StatusCode::NOT_FOUND),
            ("?profile=", StatusCode::BAD_REQUEST),
            ("?profile=Two", StatusCode::BAD_REQUEST),
            ("?profile=two&profile=one", StatusCode::BAD_REQUEST),
        ] {
            let (status, _, _) = post_list(&store, query, css).await;
            assert_eq!(status, expected, "{query}");
        }
    }

    #[tokio::test]
    async fn follows_the_file_and_keeps_the_last_good_profiles() {
        let good = two_profiles(r#""https""#);
        let file = ProfilesFile::new("reload", &good);
        let (store, mut watcher) = store::open(file.0.clone()).unwrap();
        let css = "p { background: url(http://example.com/a.png) }";
        let revisions = || {
            let profiles = store.snapshot();
            let of = |name| profiles.get(name).unwrap().revision().to_string();
            (of("one"), of("two"))
        };

        let before = revisions();
        assert_eq!(watcher.poll(), None);

        // same length and modification time as before
        file.replace(&two_profiles(r#""htt0s""#));
        assert!(watcher.poll().unwrap().starts_with("loaded"));
        assert_ne!(revisions().1, before.1);
        assert_eq!(revisions().0, before.0, "the other profile is unchanged");

        file.replace(&two_profiles(r#""http""#));
        watcher.poll();
        let (_, _, body) = post_css(&store, "?profile=two", css).await;
        assert!(!body.is_empty());
        let current = revisions();

        file.write("{");
        assert!(watcher.poll().unwrap().starts_with("invalid"));
        assert_eq!(watcher.poll(), None, "logged once");
        assert_eq!(revisions(), current);

        std::fs::remove_file(&file.0).unwrap();
        assert!(watcher.poll().unwrap().starts_with("cannot read"));
        assert_eq!(watcher.poll(), None, "logged once");
        assert_eq!(revisions(), current);

        file.write(&good);
        assert!(watcher.poll().unwrap().starts_with("loaded"));
        assert_eq!(revisions(), before);
    }

    #[test]
    fn refuses_to_start_without_a_valid_file() {
        let file = ProfilesFile::new("startup", "{}");
        assert!(store::open(file.0.clone()).is_err());
        std::fs::remove_file(&file.0).unwrap();
        assert!(store::open(file.0.clone()).is_err());
    }

    #[tokio::test]
    async fn accepts_bodies_over_the_framework_default_limit() {
        let file = ProfilesFile::new("limit", &two_profiles(r#""https""#));
        let (store, _) = store::open(file.0.clone()).unwrap();
        // Axum rejects bodies over 2 MB unless the limit is disabled.
        let css = "p { color: green }\n".repeat(150_000);
        let (status, _, body) = post_css(&store, "", &css).await;
        assert_eq!(status, StatusCode::OK);
        assert!(!body.is_empty());
    }
}
