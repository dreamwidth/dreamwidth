// src/css-cleaner/src/batch.rs
//
// POST /v1/css/batch: any number of stylesheets, style attribute values and
// fragments cleaned or checked in one request, so that a page with many small
// ones is not that many requests. Each item is answered as its own route would
// answer it, and fails alone.
//
// Authors:
//      Mark Smith <mark@dreamwidth.org>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself. For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

use std::collections::HashSet;
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::sync::Arc;
use std::time::Instant;

use axum::body::Bytes;
use axum::extract::State;
use axum::http::{header, StatusCode};
use axum::response::{IntoResponse, Response};
use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use dw_css_cleaner::{
    check_fragment, clean_declarations, clean_stylesheet, CheckError, CleanError, ProfileSet,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::store::Store;
use crate::{select_named, FRAGMENT_INPUTS};

/// What an item asks for.
#[derive(Clone, Copy)]
enum Kind {
    Stylesheet,
    Declarations,
    Fragment,
}

#[derive(Deserialize)]
struct Envelope {
    items: Vec<Value>,
}

#[derive(Serialize)]
struct Answer {
    items: Vec<Item>,
}

/// One item's answer: what its route would have said, or why it could not.
#[derive(Serialize)]
#[serde(untagged)]
enum Item {
    Done(Done),
    Failed(Failed),
}

#[derive(Serialize)]
struct Done {
    id: String,
    status: u16,
    body_base64: String,
    profile: String,
    revision: String,
    duration_seconds: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    input: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    fragment_result: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    reject_reason: Option<&'static str>,
}

#[derive(Serialize)]
struct Failed {
    id: String,
    status: u16,
    /// A short code from a fixed set, never anything from the item.
    error: &'static str,
    duration_seconds: f64,
}

/// An item that cannot be answered, as the status its route would give.
struct Fault(StatusCode, &'static str);

pub async fn route(State(store): State<Arc<Store>>, body: Bytes) -> Response {
    let items = match parse(&body) {
        Ok(items) => items,
        Err(status) => return status.into_response(),
    };
    // One set of profiles for the whole batch, whatever is loaded meanwhile.
    let profiles = store.snapshot();
    let work = move || process(&profiles, &items);
    match tokio::task::spawn_blocking(work).await {
        Ok(items) => match serde_json::to_vec(&Answer { items }) {
            Ok(json) => ([(header::CONTENT_TYPE, "application/json")], json).into_response(),
            Err(error) => {
                eprintln!("could not answer batch: {error}");
                StatusCode::INTERNAL_SERVER_ERROR.into_response()
            }
        },
        Err(error) => {
            eprintln!("cleaner task failed: {error}");
            StatusCode::INTERNAL_SERVER_ERROR.into_response()
        }
    }
}

/// The items, once the envelope is known to be sound: an object with a list of
/// items, each with an ID of its own which is a string. Nothing else about an
/// item is looked at here, as the answer to it is for it alone.
fn parse(body: &[u8]) -> Result<Vec<(String, Value)>, StatusCode> {
    // Serde also accepts positional arrays for structs. This envelope is an object.
    if body
        .iter()
        .copied()
        .find(|byte| !byte.is_ascii_whitespace())
        != Some(b'{')
    {
        return Err(StatusCode::BAD_REQUEST);
    }
    let envelope: Envelope = serde_json::from_slice(body).map_err(|_| StatusCode::BAD_REQUEST)?;
    let mut seen = HashSet::new();
    let mut items = Vec::with_capacity(envelope.items.len());
    for item in envelope.items {
        let id = match item.get("id") {
            Some(Value::String(id)) => id.clone(),
            _ => return Err(StatusCode::BAD_REQUEST),
        };
        if !seen.insert(id.clone()) {
            return Err(StatusCode::BAD_REQUEST);
        }
        items.push((id, item));
    }
    Ok(items)
}

/// Answers each item in turn from the one set of profiles it is given.
fn process(profiles: &ProfileSet, items: &[(String, Value)]) -> Vec<Item> {
    items
        .iter()
        .map(|(id, item)| answer(id, || run(profiles, item)))
        .collect()
}

/// Times `run`, and turns what it does into the answer for `id`. A panic fails
/// the item and leaves the rest of the batch to be answered.
fn answer(id: &str, run: impl FnOnce() -> Result<Done, Fault>) -> Item {
    let start = Instant::now();
    let result = catch_unwind(AssertUnwindSafe(run))
        .unwrap_or(Err(Fault(StatusCode::INTERNAL_SERVER_ERROR, "internal")));
    let duration_seconds = start.elapsed().as_secs_f64();
    match result {
        Ok(done) => Item::Done(Done {
            id: id.to_string(),
            duration_seconds,
            ..done
        }),
        Err(Fault(status, error)) => Item::Failed(Failed {
            id: id.to_string(),
            status: status.as_u16(),
            error,
            duration_seconds,
        }),
    }
}

fn run(profiles: &ProfileSet, item: &Value) -> Result<Done, Fault> {
    let kind = match item.get("kind").and_then(Value::as_str) {
        Some("stylesheet") => Kind::Stylesheet,
        Some("declarations") => Kind::Declarations,
        Some("fragment") => Kind::Fragment,
        _ => return Err(Fault(StatusCode::BAD_REQUEST, "invalid_kind")),
    };
    let name = match item.get("profile") {
        None => None,
        Some(Value::String(name)) => Some(name.as_str()),
        Some(_) => return Err(Fault(StatusCode::BAD_REQUEST, "invalid_profile")),
    };
    let input = match (kind, item.get("input")) {
        (Kind::Fragment, None) => FRAGMENT_INPUTS[0],
        (Kind::Fragment, Some(Value::String(wanted))) => FRAGMENT_INPUTS
            .into_iter()
            .find(|(known, _)| known == wanted)
            .ok_or(Fault(StatusCode::BAD_REQUEST, "invalid_input"))?,
        (_, None) => FRAGMENT_INPUTS[0],
        _ => return Err(Fault(StatusCode::BAD_REQUEST, "invalid_input")),
    };
    // Canonical base64 only, so that there is one way to say each body.
    let source = match item.get("body_base64") {
        Some(Value::String(encoded)) => STANDARD
            .decode(encoded)
            .map_err(|_| Fault(StatusCode::BAD_REQUEST, "invalid_body"))?,
        _ => return Err(Fault(StatusCode::BAD_REQUEST, "invalid_body")),
    };

    match kind {
        Kind::Stylesheet => {
            let default = Some(profiles.default_stylesheet());
            let profile = select_named(profiles, name, default, ProfileSet::get)
                .map_err(|status| profile_fault(status, name))?;
            let css = clean_stylesheet(&source, &profile).map_err(clean_fault)?;
            Ok(cleaned(css, profile.name(), profile.revision()))
        }
        Kind::Declarations => {
            let default = profiles.default_declarations();
            let profile = select_named(profiles, name, default, ProfileSet::get)
                .map_err(|status| profile_fault(status, name))?;
            let css = clean_declarations(&source, &profile).map_err(clean_fault)?;
            Ok(cleaned(css, profile.name(), profile.revision()))
        }
        Kind::Fragment => {
            let default = profiles.default_fragment();
            let profile = select_named(profiles, name, default, ProfileSet::get_fragment)
                .map_err(|status| profile_fault(status, name))?;
            let rejection = check_fragment(&source, profile.compat(), input.1).map_err(
                |error| match error {
                    CheckError::NotUtf8 => Fault(StatusCode::BAD_REQUEST, "not_utf8"),
                    CheckError::UnusableEntity => {
                        Fault(StatusCode::UNPROCESSABLE_ENTITY, "unusable_entity")
                    }
                },
            )?;
            let (body, fragment_result, reject_reason) = match rejection {
                None => (source, "pass", None),
                Some(rejection) => {
                    let reason = rejection.reason();
                    (
                        rejection.into_diagnostic().into_bytes(),
                        "reject",
                        Some(reason),
                    )
                }
            };
            Ok(Done {
                input: Some(input.0),
                fragment_result: Some(fragment_result),
                reject_reason,
                ..finished(&body, profile.name(), profile.revision())
            })
        }
    }
}

fn cleaned(css: String, profile: &str, revision: &str) -> Done {
    finished(css.as_bytes(), profile, revision)
}

/// A success, to which the item's ID and time are added when it is answered.
fn finished(body: &[u8], profile: &str, revision: &str) -> Done {
    Done {
        id: String::new(),
        status: StatusCode::OK.as_u16(),
        body_base64: STANDARD.encode(body),
        profile: profile.to_string(),
        revision: revision.to_string(),
        duration_seconds: 0.0,
        input: None,
        fragment_result: None,
        reject_reason: None,
    }
}

fn profile_fault(status: StatusCode, name: Option<&str>) -> Fault {
    match (status, name) {
        (StatusCode::NOT_FOUND, _) => Fault(status, "unknown_profile"),
        (_, None) => Fault(status, "profile_required"),
        _ => Fault(status, "invalid_profile"),
    }
}

fn clean_fault(error: CleanError) -> Fault {
    eprintln!("{error}");
    match error {
        CleanError::Parse(_) => Fault(StatusCode::UNPROCESSABLE_ENTITY, "unparseable_css"),
        CleanError::Serialize(_) => Fault(StatusCode::INTERNAL_SERVER_ERROR, "serialize_failed"),
    }
}

#[cfg(test)]
mod tests {
    use serde_json::{json, Map};

    use super::*;
    use crate::store;
    use crate::tests::{post_to, two_profiles, ProfilesFile};
    use crate::{
        FRAGMENT_INPUT_HEADER, FRAGMENT_RESULT_HEADER, PROFILE_HEADER, REJECT_REASON_HEADER,
        REVISION_HEADER,
    };

    fn profiles_json() -> String {
        two_profiles(r#""https""#)
            .replace(
                r#""stylesheet": "one""#,
                r#""stylesheet": "one", "declarations": "two", "fragment": "old""#,
            )
            .replace(
                r#""profiles": {"#,
                r#""profiles": {"old": {"fragment": {"compat": "lj"}},
                    "strict": {"fragment": {"compat": "plain"}},"#,
            )
    }

    fn encode(body: impl AsRef<[u8]>) -> String {
        STANDARD.encode(body)
    }

    fn item(id: &str, kind: &str, body: impl AsRef<[u8]>) -> Value {
        json!({"id": id, "kind": kind, "body_base64": encode(body)})
    }

    async fn batch(store: &Arc<Store>, items: Value) -> (StatusCode, Value) {
        let request = json!({ "items": items }).to_string();
        let (status, _, body) = post_to(store, "/v1/css/batch", request).await;
        let json = serde_json::from_slice(&body).unwrap_or(Value::Null);
        (status, json)
    }

    fn by_id<'a>(answer: &'a Value, id: &str) -> &'a Value {
        let found = answer["items"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|item| item["id"] == id)
            .collect::<Vec<_>>();
        assert_eq!(found.len(), 1, "one answer for {id}");
        found[0]
    }

    fn decoded(item: &Value) -> Vec<u8> {
        STANDARD
            .decode(item["body_base64"].as_str().unwrap())
            .unwrap()
    }

    /// What the item's own route says, put as the batch puts it.
    async fn single(store: &Arc<Store>, route: &str, query: &str, source: &[u8]) -> Value {
        let (status, headers, body) =
            post_to(store, &format!("/v1/css/{route}{query}"), source).await;
        let mut answer = Map::new();
        answer.insert("status".into(), status.as_u16().into());
        if status == StatusCode::OK {
            answer.insert("body".into(), encode(&body).into());
            answer.insert(
                "profile".into(),
                headers[PROFILE_HEADER].to_str().unwrap().into(),
            );
            answer.insert(
                "revision".into(),
                headers[REVISION_HEADER].to_str().unwrap().into(),
            );
            for (key, name) in [
                ("input", FRAGMENT_INPUT_HEADER),
                ("fragment_result", FRAGMENT_RESULT_HEADER),
                ("reject_reason", REJECT_REASON_HEADER),
            ] {
                if let Some(value) = headers.get(name) {
                    answer.insert(key.into(), value.to_str().unwrap().into());
                }
            }
        }
        Value::Object(answer)
    }

    /// What the batch says about the item, in the same terms.
    fn summary(item: &Value) -> Value {
        let mut answer = Map::new();
        answer.insert("status".into(), item["status"].clone());
        if item["status"] == 200 {
            answer.insert("body".into(), item["body_base64"].clone());
            for key in [
                "profile",
                "revision",
                "input",
                "fragment_result",
                "reject_reason",
            ] {
                if let Some(value) = item.get(key) {
                    answer.insert(key.into(), value.clone());
                }
            }
        }
        Value::Object(answer)
    }

    #[tokio::test]
    async fn answers_each_kind_as_its_own_route_does() {
        let file = ProfilesFile::new("batch-equivalent", &profiles_json());
        let (store, _) = store::open(file.0.clone()).unwrap();
        let latin1: &[u8] = b"content: \"caf\xe9\"";
        let accented = ".parent\u{e9} { margin: 0 }".as_bytes();
        let sheet = "@media screen { p { color: green; background: url(http://x/a.png) } }";
        let cases: Vec<(&str, &str, &str, &[u8])> = vec![
            ("stylesheet", "stylesheet", "", sheet.as_bytes()),
            ("stylesheet", "stylesheet", "?profile=two", sheet.as_bytes()),
            ("stylesheet", "stylesheet", "", b"p { color: \xff green }"),
            ("stylesheet", "stylesheet", "", b"p {"),
            (
                "declarations",
                "declarations",
                "",
                b"color: green; behavior: url(x)",
            ),
            (
                "declarations",
                "declarations",
                "?profile=one",
                b"color: \xff",
            ),
            ("declarations", "declarations", "", b""),
            ("fragment", "fragment", "", latin1),
            (
                "fragment",
                "fragment",
                "?profile=strict",
                b"a { content: \"cookie\" }",
            ),
            ("fragment", "fragment", "?input=bytes", accented),
            ("fragment", "fragment", "?input=characters", accented),
            ("fragment", "fragment", "?input=characters", latin1),
            ("fragment", "fragment", "", b"&#99999999999999999999;"),
            ("fragment", "fragment", "", b"/* suspect CSS: low bytes */"),
        ];

        let mut items = Vec::new();
        for (n, (kind, _, query, source)) in cases.iter().enumerate() {
            let mut request = item(&n.to_string(), kind, source);
            for pair in query
                .trim_start_matches('?')
                .split('&')
                .filter(|p| !p.is_empty())
            {
                let (key, value) = pair.split_once('=').unwrap();
                request[key] = value.into();
            }
            items.push(request);
        }
        let (status, answer) = batch(&store, Value::Array(items)).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(answer["items"].as_array().unwrap().len(), cases.len());

        for (n, (_, route, query, source)) in cases.iter().enumerate() {
            let expected = single(&store, route, query, source).await;
            let got = summary(by_id(&answer, &n.to_string()));
            assert_eq!(got, expected, "{route}{query} {source:?}");
        }
        assert_eq!(
            by_id(&answer, "2")["status"],
            200,
            "raw bytes are kept as bytes"
        );
    }

    #[tokio::test]
    async fn fails_an_item_without_failing_the_others() {
        let file = ProfilesFile::new("batch-mixed", &profiles_json());
        let (store, _) = store::open(file.0.clone()).unwrap();
        let mut bad_profile_type = item("type", "stylesheet", "p {}");
        bad_profile_type["profile"] = json!(5);
        let mut unknown = item("unknown", "stylesheet", "p {}");
        unknown["profile"] = json!("nowhere");
        let mut wrong_kind = item("kind-of-profile", "stylesheet", "p {}");
        wrong_kind["profile"] = json!("old");
        let mut spelling = item("spelling", "stylesheet", "p {}");
        spelling["profile"] = json!("One");
        let mut bad_input = item("input", "fragment", "ccc");
        bad_input["input"] = json!("utf-8");
        let mut input_type = item("input-type", "fragment", "ccc");
        input_type["input"] = json!(1);
        let mut input_on_typed = item("typed-input", "stylesheet", "p {}");
        input_on_typed["input"] = json!("bytes");
        let mut characters = item("not-utf8", "fragment", b"\xff");
        characters["input"] = json!("characters");
        let mut text = item("text", "stylesheet", "p {}");
        text["body_base64"] = json!("cCB7fQ");
        let items = json!([
            item("good-before", "stylesheet", "p { color: green }"),
            bad_profile_type,
            unknown,
            wrong_kind,
            spelling,
            bad_input,
            input_type,
            input_on_typed,
            characters,
            {"id": "no-kind", "body_base64": ""},
            {"id": "other-kind", "kind": "fetch", "body_base64": ""},
            {"id": "kind-type", "kind": 1, "body_base64": ""},
            {"id": "no-body", "kind": "stylesheet"},
            {"id": "body-type", "kind": "stylesheet", "body_base64": 5},
            {"id": "bad-base64", "kind": "stylesheet", "body_base64": "!!!!"},
            {"id": "spaced", "kind": "stylesheet", "body_base64": "cCB7 fQ=="},
            text,
            {"id": "extra-bits", "kind": "stylesheet", "body_base64": "cCB7fR=="},
            item("good-after", "declarations", "color: green"),
        ]);
        let (status, answer) = batch(&store, items).await;
        assert_eq!(status, StatusCode::OK);
        let order = answer["items"]
            .as_array()
            .unwrap()
            .iter()
            .map(|item| item["id"].as_str().unwrap())
            .collect::<Vec<_>>();
        assert_eq!(order[0], "good-before");
        assert_eq!(order[order.len() - 1], "good-after");

        for (id, status, error) in [
            ("type", 400, "invalid_profile"),
            ("unknown", 404, "unknown_profile"),
            ("kind-of-profile", 400, "invalid_profile"),
            ("spelling", 400, "invalid_profile"),
            ("input", 400, "invalid_input"),
            ("input-type", 400, "invalid_input"),
            ("typed-input", 400, "invalid_input"),
            ("not-utf8", 400, "not_utf8"),
            ("no-kind", 400, "invalid_kind"),
            ("other-kind", 400, "invalid_kind"),
            ("kind-type", 400, "invalid_kind"),
            ("no-body", 400, "invalid_body"),
            ("body-type", 400, "invalid_body"),
            ("bad-base64", 400, "invalid_body"),
            ("spaced", 400, "invalid_body"),
            ("text", 400, "invalid_body"),
            ("extra-bits", 400, "invalid_body"),
        ] {
            let failed = by_id(&answer, id);
            assert_eq!(failed["status"], status, "{id}");
            assert_eq!(failed["error"], error, "{id}");
            assert!(failed["duration_seconds"].as_f64().unwrap() >= 0.0);
            assert!(failed.get("body_base64").is_none(), "{id}");
        }

        let good = by_id(&answer, "good-before");
        assert_eq!(good["status"], 200);
        assert_eq!(good["profile"], "one");
        assert!(good["duration_seconds"].as_f64().unwrap() >= 0.0);
        assert!(good.get("error").is_none() && good.get("input").is_none());
        assert!(String::from_utf8(decoded(good)).unwrap().contains("green"));
        let after = by_id(&answer, "good-after");
        assert_eq!(after["status"], 200);
        assert_eq!(after["profile"], "two");
        assert!(String::from_utf8(decoded(after)).unwrap().contains("green"));
    }

    #[tokio::test]
    async fn needs_a_default_where_no_profile_is_named() {
        let bare = two_profiles(r#""https""#);
        let file = ProfilesFile::new("batch-defaults", &bare);
        let (store, _) = store::open(file.0.clone()).unwrap();
        let (_, answer) = batch(
            &store,
            json!([
                item("d", "declarations", "color: green"),
                item("f", "fragment", "ccc")
            ]),
        )
        .await;
        for id in ["d", "f"] {
            assert_eq!(by_id(&answer, id)["status"], 400, "{id}");
            assert_eq!(by_id(&answer, id)["error"], "profile_required", "{id}");
        }
    }

    #[tokio::test]
    async fn refuses_an_envelope_it_cannot_pair_answers_with() {
        let file = ProfilesFile::new("batch-envelope", &profiles_json());
        let (store, _) = store::open(file.0.clone()).unwrap();
        let ok = item("a", "stylesheet", "p {}");
        let wrong = |body: &str| post_to(&store, "/v1/css/batch", body.to_string());
        for body in [
            "",
            "{",
            "[]",
            "[[]]",
            "null",
            "{}",
            r#"{"items": null}"#,
            r#"{"items": {}}"#,
            r#"{"items": ["a"]}"#,
            r#"{"items": [null]}"#,
            r#"{"items": [{"kind": "stylesheet", "body_base64": ""}]}"#,
            r#"{"items": [{"id": 1, "kind": "stylesheet", "body_base64": ""}]}"#,
            r#"{"items": [{"id": null, "kind": "stylesheet", "body_base64": ""}]}"#,
        ] {
            let (status, _, _) = wrong(body).await;
            assert_eq!(status, StatusCode::BAD_REQUEST, "{body:?}");
        }
        // one bad ID refuses the batch however good the rest are
        let bad_id = json!({"items": [ok.clone(), {"kind": "stylesheet", "body_base64": ""}]});
        let (status, _, _) = wrong(&bad_id.to_string()).await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        let twice = json!({"items": [ok.clone(), ok.clone()]});
        let (status, _, _) = wrong(&twice.to_string()).await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        let (status, _, _) = post_to(&store, "/v1/css/batch", [0xff, 0xfe]).await;
        assert_eq!(status, StatusCode::BAD_REQUEST);

        // an empty ID is still an ID
        let (status, answer) = batch(&store, json!([item("", "stylesheet", "p {}")])).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(by_id(&answer, "")["status"], 200);
        let (status, answer) = batch(&store, json!([])).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(answer, json!({"items": []}));
    }

    #[test]
    fn answers_from_the_profiles_the_batch_began_with() {
        let file = ProfilesFile::new("batch-snapshot", &two_profiles(r#""https""#));
        let (store, mut watcher) = store::open(file.0.clone()).unwrap();
        let before = store.snapshot();
        let old = before.get("two").unwrap().revision().to_string();

        file.write(
            &two_profiles(r#""https""#).replace(r#""at_rules": ["media"]"#, r#""at_rules": []"#),
        );
        assert!(watcher.poll().unwrap().starts_with("loaded"));
        let after = store.snapshot();
        assert_ne!(after.get("two").unwrap().revision(), old);

        let css = "@media screen { p { color: green } }";
        let items = ["a", "b"]
            .map(|id| {
                let mut request = item(id, "stylesheet", css);
                request["profile"] = json!("two");
                (id.to_string(), request)
            })
            .to_vec();
        let kept = serde_json::to_value(process(&before, &items)).unwrap();
        for n in 0..2 {
            assert_eq!(kept[n]["revision"], old.as_str());
            assert!(!decoded(&kept[n]).is_empty(), "kept the media rule");
        }
        let now = serde_json::to_value(process(&after, &items)).unwrap();
        assert_ne!(now[0]["revision"], old.as_str());
        assert!(decoded(&now[0]).is_empty(), "media is no longer allowed");
    }

    #[test]
    fn fails_a_panicking_item_alone() {
        let panicked = serde_json::to_value(answer("p", || panic!("boom"))).unwrap();
        assert_eq!(panicked["status"], 500);
        assert_eq!(panicked["error"], "internal");
        assert_eq!(panicked["id"], "p");
        let fine = serde_json::to_value(answer("q", || Ok(finished(b"x", "one", "r")))).unwrap();
        assert_eq!(fine["status"], 200);
        assert_eq!(fine["id"], "q");
    }

    #[tokio::test]
    async fn takes_batches_of_any_size() {
        let file = ProfilesFile::new("batch-large", &profiles_json());
        let (store, _) = store::open(file.0.clone()).unwrap();
        let items = (0..2000)
            .map(|n| item(&n.to_string(), "declarations", format!("width: {n}px")))
            .collect::<Vec<_>>();
        let (status, answer) = batch(&store, Value::Array(items)).await;
        assert_eq!(status, StatusCode::OK);
        let answers = answer["items"].as_array().unwrap();
        assert_eq!(answers.len(), 2000);
        assert!(answers.iter().all(|item| item["status"] == 200));
        // a body of several megabytes, past the framework's default limit
        let sheet = "p { color: green }\n".repeat(150_000);
        let (status, answer) = batch(&store, json!([item("big", "stylesheet", sheet)])).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(by_id(&answer, "big")["status"], 200);
    }
}
