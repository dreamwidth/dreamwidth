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
use axum::http::{header, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::post;
use axum::Router;
use dw_css_cleaner::{
    check_fragment, clean_declarations, clean_stylesheet, is_profile_name, CheckError, CleanError,
    Input, Profile, ProfileSet, ENGINE_REVISION,
};
use dw_fetch::Fetcher;

use fetch::Origin;
use store::Store;

const BIND_VARIABLE: &str = "DW_CSS_CLEANER_BIND";
const DEFAULT_BIND: &str = "127.0.0.1:8190";
const PROFILES_VARIABLE: &str = "DW_CSS_CLEANER_PROFILES";
/// Where the file is when running from `src/`.
const DEFAULT_PROFILES: &str = "css-cleaner/profiles.json";
const REVISION_HEADER: &str = "x-dw-css-policy-revision";
const PROFILE_HEADER: &str = "x-dw-css-profile";
const PROFILE_REVISION_HEADER: &str = "x-dw-css-profile-revision";
const FRAGMENT_RESULT_HEADER: &str = "x-dw-css-fragment-result";
const REJECT_REASON_HEADER: &str = "x-dw-css-reject-reason";
const FRAGMENT_INPUT_HEADER: &str = "x-dw-css-fragment-input";
/// What a fragment request's `input` may say, first the one meant if it says nothing.
const FRAGMENT_INPUTS: [(&str, Input); 2] =
    [("bytes", Input::Bytes), ("characters", Input::Characters)];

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
        .route("/v1/css/fragment", post(fragment))
        .route("/v1/css/batch", post(batch::route))
        .with_state(store)
        .merge(fetching)
        // The caller decides how much CSS to accept, or to have fetched.
        .layer(DefaultBodyLimit::disable())
}

/// The profile the query asks for, or the route's configured default. A request
/// which names none, where there is no default, is incomplete, and one which
/// names a profile of the other kind (not among those `find` looks in) is wrong.
fn select_profile<T>(
    profiles: &ProfileSet,
    query: &[(String, String)],
    default: Option<&Arc<T>>,
    find: for<'a> fn(&'a ProfileSet, &str) -> Option<&'a Arc<T>>,
) -> Result<Arc<T>, StatusCode> {
    let mut named = query.iter().filter(|(key, _)| key == "profile");
    match (named.next(), named.next()) {
        (None, _) => select_named(profiles, None, default, find),
        (Some((_, name)), None) => select_named(profiles, Some(name), default, find),
        _ => Err(StatusCode::BAD_REQUEST),
    }
}

/// [`select_profile`] once the request is down to the one name, or none.
fn select_named<T>(
    profiles: &ProfileSet,
    name: Option<&str>,
    default: Option<&Arc<T>>,
    find: for<'a> fn(&'a ProfileSet, &str) -> Option<&'a Arc<T>>,
) -> Result<Arc<T>, StatusCode> {
    match name {
        None => default.cloned().ok_or(StatusCode::BAD_REQUEST),
        Some(name) if is_profile_name(name) => find(profiles, name).cloned().ok_or_else(|| {
            if profiles.contains(name) {
                StatusCode::BAD_REQUEST
            } else {
                StatusCode::NOT_FOUND
            }
        }),
        Some(_) => Err(StatusCode::BAD_REQUEST),
    }
}

/// How the query says to read a fragment, with the name to answer with.
fn select_input(query: &[(String, String)]) -> Result<(&'static str, Input), StatusCode> {
    let mut named = query.iter().filter(|(key, _)| key == "input");
    match (named.next(), named.next()) {
        (None, _) => Ok(FRAGMENT_INPUTS[0]),
        (Some((_, wanted)), None) => FRAGMENT_INPUTS
            .into_iter()
            .find(|(name, _)| name == wanted)
            .ok_or(StatusCode::BAD_REQUEST),
        _ => Err(StatusCode::BAD_REQUEST),
    }
}

async fn stylesheet(
    State(store): State<Arc<Store>>,
    Query(query): Query<Vec<(String, String)>>,
    source: Bytes,
) -> Response {
    let profiles = store.snapshot();
    let default = Some(profiles.default_stylesheet());
    let profile = select_profile(&profiles, &query, default, ProfileSet::get);
    respond(profile, source, clean_stylesheet).await
}

async fn declarations(
    State(store): State<Arc<Store>>,
    Query(query): Query<Vec<(String, String)>>,
    source: Bytes,
) -> Response {
    let profiles = store.snapshot();
    let default = profiles.default_declarations();
    let profile = select_profile(&profiles, &query, default, ProfileSet::get);
    respond(profile, source, clean_declarations).await
}

/// Answers with the fragment as it was sent, or with why it is refused. Both are
/// successes, told apart by a header and never by the body.
async fn fragment(
    State(store): State<Arc<Store>>,
    Query(query): Query<Vec<(String, String)>>,
    source: Bytes,
) -> Response {
    let profiles = store.snapshot();
    let default = profiles.default_fragment();
    let profile = match select_profile(&profiles, &query, default, ProfileSet::get_fragment) {
        Ok(profile) => profile,
        Err(status) => return status.into_response(),
    };

    let (input_name, input) = match select_input(&query) {
        Ok(selected) => selected,
        Err(status) => return status.into_response(),
    };

    let compat = profile.compat();
    let checked = source.clone();
    let check = move || check_fragment(&checked, compat, input);
    let rejection = match tokio::task::spawn_blocking(check).await {
        Ok(Ok(rejection)) => rejection,
        Ok(Err(error)) => {
            eprintln!("could not check CSS: {error}");
            let status = match error {
                CheckError::NotUtf8 => StatusCode::BAD_REQUEST,
                CheckError::UnusableEntity => StatusCode::UNPROCESSABLE_ENTITY,
            };
            return status.into_response();
        }
        Err(error) => {
            eprintln!("cleaner task failed: {error}");
            return StatusCode::INTERNAL_SERVER_ERROR.into_response();
        }
    };

    let headers = [
        (header::CONTENT_TYPE.as_str(), "application/octet-stream"),
        (REVISION_HEADER, profile.revision()),
        (PROFILE_HEADER, profile.name()),
        (PROFILE_REVISION_HEADER, profile.revision()),
        (FRAGMENT_INPUT_HEADER, input_name),
    ];
    match rejection {
        None => (headers, [(FRAGMENT_RESULT_HEADER, "pass")], source).into_response(),
        Some(rejection) => (
            headers,
            [
                (FRAGMENT_RESULT_HEADER, "reject"),
                (REJECT_REASON_HEADER, rejection.reason()),
            ],
            rejection.into_diagnostic(),
        )
            .into_response(),
    }
}

/// One profile from one snapshot does the cleaning and names itself in the
/// headers, whatever is loaded meanwhile.
async fn respond(
    profile: Result<Arc<Profile>, StatusCode>,
    source: Bytes,
    clean: impl FnOnce(&[u8], &Profile) -> Result<String, CleanError> + Send + 'static,
) -> Response {
    let profile = match profile {
        Ok(profile) => profile,
        Err(status) => return status.into_response(),
    };

    // Parsing is CPU bound, so keep it off the threads that serve connections.
    let cleaner = profile.clone();
    match tokio::task::spawn_blocking(move || clean(&source, &cleaner)).await {
        Ok(Ok(css)) => (
            [
                (header::CONTENT_TYPE.as_str(), "text/css; charset=utf-8"),
                (REVISION_HEADER, profile.revision()),
                (PROFILE_HEADER, profile.name()),
                (PROFILE_REVISION_HEADER, profile.revision()),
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
    async fn answers_a_fragment_with_its_bytes_or_why_not() {
        let without = two_profiles(r#""https""#).replace(
            r#""profiles": {"#,
            r#""profiles": {"old": {"fragment": {"compat": "lj"}},
                "strict": {"fragment": {"compat": "plain"}},"#,
        );
        let file = ProfilesFile::new("fragment", &without);
        let (store, mut watcher) = store::open(file.0.clone()).unwrap();
        let fragment = |query: &str| format!("/v1/css/fragment{query}");

        // no default: the profile has to be named
        let (status, _, _) = post_to(&store, &fragment(""), "ccc").await;
        assert_eq!(status, StatusCode::BAD_REQUEST);

        file.write(&without.replace(
            r#""stylesheet": "one""#,
            r#""stylesheet": "one", "fragment": "old""#,
        ));
        watcher.poll();
        let source = b"\xef\xbb\xbf%%new%% .comment-bake-cookie { content: \"\xff";
        let (status, headers, body) = post_to(&store, &fragment(""), source).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body, source.as_slice());
        assert_eq!(headers[header::CONTENT_TYPE], "application/octet-stream");
        assert_eq!(headers[FRAGMENT_RESULT_HEADER], "pass");
        assert!(!headers.contains_key(REJECT_REASON_HEADER));
        assert_eq!(headers[PROFILE_HEADER], "old");
        let revision = store
            .snapshot()
            .get_fragment("old")
            .unwrap()
            .revision()
            .to_string();
        assert_eq!(headers[REVISION_HEADER], revision.as_str());
        assert_eq!(headers[PROFILE_REVISION_HEADER], revision.as_str());

        let (status, headers, body) = post_to(&store, &fragment("?profile=strict"), source).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(headers[header::CONTENT_TYPE], "application/octet-stream");
        assert_eq!(headers[PROFILE_HEADER], "strict");
        assert_ne!(headers[REVISION_HEADER], revision.as_str());
        assert_eq!(headers[FRAGMENT_RESULT_HEADER], "reject");
        assert_eq!(headers[REJECT_REASON_HEADER], "scripting");
        assert_eq!(body, "/* suspect CSS: potential scripting: cookie */");

        // an accepted fragment can read like a rejection: only the header says
        let comment = "/* suspect CSS: low bytes */";
        let (_, headers, body) = post_to(&store, &fragment(""), comment).await;
        assert_eq!(headers[FRAGMENT_RESULT_HEADER], "pass");
        assert_eq!(body, comment);

        // the Perl cleaner has no result for this either
        let (status, headers, _) = post_to(&store, &fragment(""), "&#99999999999999999999;").await;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
        assert!(!headers.contains_key(FRAGMENT_RESULT_HEADER));

        for (query, expected) in [
            ("?profile=three", StatusCode::NOT_FOUND),
            ("?profile=one", StatusCode::BAD_REQUEST),
            ("?profile=", StatusCode::BAD_REQUEST),
            ("?profile=Old", StatusCode::BAD_REQUEST),
            ("?profile=old&profile=strict", StatusCode::BAD_REQUEST),
            ("?other=1", StatusCode::OK),
        ] {
            let (status, _, _) = post_to(&store, &fragment(query), "ccc").await;
            assert_eq!(status, expected, "{query}");
        }

        // the other routes cannot use a fragment profile
        let (status, _, _) = post_css(&store, "?profile=old", "p {}").await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        let (status, _, _) = post_list(&store, "?profile=old", "color: green").await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
    }

    #[tokio::test]
    async fn reads_a_fragment_as_bytes_or_as_characters() {
        let profiles = two_profiles(r#""https""#)
            .replace(
                r#""stylesheet": "one""#,
                r#""stylesheet": "one", "fragment": "old""#,
            )
            .replace(
                r#""profiles": {"#,
                r#""profiles": {"old": {"fragment": {"compat": "lj"}},"#,
            );
        let file = ProfilesFile::new("fragment-input", &profiles);
        let (store, _) = store::open(file.0.clone()).unwrap();
        let fragment = |query: &str| format!("/v1/css/fragment{query}");
        // an accented letter ends a word of bytes, and is part of a word of characters
        let accented = ".parent\u{e9} { margin: 0 }";

        for query in ["", "?input=bytes", "?other=1"] {
            let (status, headers, body) = post_to(&store, &fragment(query), accented).await;
            assert_eq!(status, StatusCode::OK, "{query}");
            assert_eq!(headers[FRAGMENT_INPUT_HEADER], "bytes", "{query}");
            assert_eq!(headers[FRAGMENT_RESULT_HEADER], "reject", "{query}");
            assert_eq!(body, "/* suspect CSS: potential scripting: parent */");
        }

        let characters = fragment("?input=characters");
        let (status, headers, body) = post_to(&store, &characters, accented).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(headers[FRAGMENT_INPUT_HEADER], "characters");
        assert_eq!(headers[FRAGMENT_RESULT_HEADER], "pass");
        assert_eq!(body, accented.as_bytes());

        let (_, headers, _) = post_to(&store, &characters, ".window {}").await;
        assert_eq!(headers[FRAGMENT_INPUT_HEADER], "characters");
        assert_eq!(headers[FRAGMENT_RESULT_HEADER], "reject");

        // only characters have to be UTF-8
        let latin1 = b"content: \"caf\xe9\"";
        let (status, headers, _) = post_to(&store, &characters, latin1).await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert!(!headers.contains_key(FRAGMENT_RESULT_HEADER));
        let (status, _, body) = post_to(&store, &fragment("?input=bytes"), latin1).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body, latin1.as_slice());

        for query in [
            "?input=",
            "?input",
            "?input=Bytes",
            "?input=utf-8",
            "?input=bytes&input=bytes",
            "?input=characters&input=bytes",
        ] {
            let (status, headers, _) = post_to(&store, &fragment(query), "ccc").await;
            assert_eq!(status, StatusCode::BAD_REQUEST, "{query}");
            assert!(!headers.contains_key(FRAGMENT_INPUT_HEADER), "{query}");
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
