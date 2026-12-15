// src/css-cleaner/src/service.rs
//
// Shared profile selection, cleaning, shadow comparison and HTTP responses.
//
// Authors:
//      Mark Smith <mark@dreamwidth.org>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself. For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

use std::sync::Arc;

use axum::http::{header, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use dw_css_cleaner::compare::compare;
use dw_css_cleaner::{is_profile_name, CleanError, Kind, Profile, ProfileSet};

pub const REVISION_HEADER: &str = "x-dw-css-policy-revision";
pub const PROFILE_HEADER: &str = "x-dw-css-profile";
pub const PROFILE_REVISION_HEADER: &str = "x-dw-css-profile-revision";
const COMPARISON_HEADER: &str = "x-dw-css-comparison";

/// Accept at most one profile in the query string.
pub fn select_profile(
    profiles: &ProfileSet,
    query: &[(String, String)],
    kind: Kind,
) -> Result<Arc<Profile>, StatusCode> {
    let mut named = query.iter().filter(|(key, _)| key == "profile");
    match (named.next(), named.next()) {
        (None, _) => select_named(profiles, None, kind),
        (Some((_, name)), None) => select_named(profiles, Some(name), kind),
        _ => Err(StatusCode::BAD_REQUEST),
    }
}

/// Both HTTP queries and batch items fall back to the default for this kind.
pub fn select_named(
    profiles: &ProfileSet,
    name: Option<&str>,
    kind: Kind,
) -> Result<Arc<Profile>, StatusCode> {
    match name {
        None => kind
            .default_profile(profiles)
            .cloned()
            .ok_or(StatusCode::BAD_REQUEST),
        Some(name) if is_profile_name(name) => {
            profiles.get(name).cloned().ok_or(StatusCode::NOT_FOUND)
        }
        Some(_) => Err(StatusCode::BAD_REQUEST),
    }
}

pub struct Cleaned {
    pub css: String,
    /// Comparison verdict and optional normalized input for discrepancy records.
    pub comparison: Option<(&'static str, Option<String>)>,
}

/// Cleans `source`, and compares the result with it if `compare_result` is set.
pub fn clean(
    kind: Kind,
    source: &[u8],
    profile: &Profile,
    compare_result: bool,
) -> Result<Cleaned, CleanError> {
    let css = kind.clean(source, profile)?;
    let comparison = compare_result.then(|| compare(kind, source, &css));
    Ok(Cleaned { css, comparison })
}

/// Both protocols report the same status. Batch items also include a short code.
pub fn clean_failure(error: &CleanError) -> (StatusCode, &'static str) {
    eprintln!("{error}");
    match error {
        CleanError::Parse(_) => (StatusCode::UNPROCESSABLE_ENTITY, "unparseable_css"),
        CleanError::Serialize(_) => (StatusCode::INTERNAL_SERVER_ERROR, "serialize_failed"),
    }
}

/// Use the same profile for cleaning and response headers, even across reloads.
pub async fn respond(
    profile: Arc<Profile>,
    work: impl FnOnce(&Profile) -> Result<Cleaned, CleanError> + Send + 'static,
) -> Response {
    // Parsing is CPU bound, so keep it off the threads that serve connections.
    let worker_profile = profile.clone();
    match tokio::task::spawn_blocking(move || work(&worker_profile)).await {
        Ok(Ok(cleaned)) => success(&profile, cleaned),
        Ok(Err(error)) => clean_failure(&error).0.into_response(),
        Err(error) => {
            eprintln!("cleaner task failed: {error}");
            StatusCode::INTERNAL_SERVER_ERROR.into_response()
        }
    }
}

fn success(profile: &Profile, cleaned: Cleaned) -> Response {
    let mut response = (
        [
            (header::CONTENT_TYPE.as_str(), "text/css; charset=utf-8"),
            (REVISION_HEADER, profile.revision()),
            (PROFILE_HEADER, profile.name()),
            (PROFILE_REVISION_HEADER, profile.revision()),
        ],
        cleaned.css,
    )
        .into_response();
    // The body is the CSS, so only the result of a comparison is passed on.
    if let Some((result, _)) = cleaned.comparison {
        response
            .headers_mut()
            .insert(COMPARISON_HEADER, HeaderValue::from_static(result));
    }
    response
}
