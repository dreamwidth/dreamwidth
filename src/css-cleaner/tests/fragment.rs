// src/css-cleaner/tests/fragment.rs
//
// The fragment check against the cases it shares with the Perl cleaners.
//
// Authors:
//      Mark Smith <mark@dreamwidth.org>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself. For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

use dw_css_cleaner::{check_fragment, CheckError, Compat, Input, ProfileSet};
use serde_json::Value;

fn read_as(case: &Value) -> Input {
    match case["input"].as_str() {
        None => Input::Bytes,
        Some("characters") => Input::Characters,
        Some(other) => panic!("unknown input {other:?}"),
    }
}

fn source_of(case: &Value) -> Vec<u8> {
    if let Some(css) = case["css"].as_str() {
        assert!(
            css.is_ascii() || read_as(case) == Input::Characters,
            "write other bytes as css_hex: {css:?}"
        );
        return css.as_bytes().to_vec();
    }
    let hex = case["css_hex"].as_str().expect("css or css_hex");
    (0..hex.len())
        .step_by(2)
        .map(|at| u8::from_str_radix(&hex[at..at + 2], 16).expect("hex"))
        .collect()
}

#[test]
fn matches_the_perl_cleaners() {
    let fixtures: Value = serde_json::from_slice(include_bytes!("fixtures/fragment.json")).unwrap();
    let cases = ["cases", "unicode_cases"].map(|key| fixtures[key].as_array().unwrap());
    assert!(cases.iter().all(|list| !list.is_empty()));

    for case in cases.into_iter().flatten() {
        let source = source_of(case);
        for compat in [Compat::Lj, Compat::Plain] {
            let name = format!("{} ({compat:?})", case["name"].as_str().unwrap());
            let result = check_fragment(&source, compat, read_as(case));
            if case["no_result"] == true {
                assert_eq!(result, Err(CheckError::UnusableEntity), "{name}");
                continue;
            }

            let expected = match (compat, case.get("plain")) {
                (Compat::Plain, Some(plain)) => plain,
                _ => case,
            };
            let rejection = result.unwrap().map(|rejection| {
                let reason = rejection.reason().to_string();
                (reason, rejection.into_diagnostic())
            });
            let wanted = expected["reason"].as_str().map(|reason| {
                let diagnostic = expected["diagnostic"].as_str().unwrap();
                (reason.to_string(), diagnostic.to_string())
            });
            assert_eq!(rejection, wanted, "{name}");
        }
    }
}

#[test]
fn each_entity_substitution_reads_by_the_rules_it_starts_with() {
    // hex() takes bytes, so Perl dies if the word after `&#x` runs on into a wider
    // character. In a string of bytes the word stops before those bytes.
    let source = "content: \"&#x2192\u{672c}\"".as_bytes();
    let check = |input| check_fragment(source, Compat::Lj, input);
    assert_eq!(check(Input::Characters), Err(CheckError::UnusableEntity));
    assert_eq!(check(Input::Bytes), Ok(None));

    // once an entity has put in a wide character, an accented byte makes a word
    let promoted = b"&#8594; <\xe9";
    let rejection = check_fragment(promoted, Compat::Lj, Input::Bytes).unwrap();
    assert_eq!(rejection.unwrap().reason(), "html_open_tag");
}

#[test]
fn the_shipped_fragment_profiles_cover_both_perl_cleaners() {
    let profiles = ProfileSet::parse(include_bytes!("../profiles.json")).unwrap();
    let default = profiles.default_fragment().unwrap();
    assert_eq!(default.compat(), Compat::Lj);
    assert!(default
        .revision()
        .starts_with("perl-compat-2+unicode-13.0.0+fragment+"));
    assert_eq!(
        profiles.get_fragment("fragment-plain").unwrap().compat(),
        Compat::Plain
    );
}
