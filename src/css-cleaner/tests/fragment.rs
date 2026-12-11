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

use dw_css_cleaner::{check_fragment, Compat, EntityOutOfRange, ProfileSet};
use serde_json::Value;

fn input(case: &Value) -> Vec<u8> {
    if let Some(css) = case["css"].as_str() {
        assert!(css.is_ascii(), "write other bytes as css_hex: {css:?}");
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
    let cases = fixtures["cases"].as_array().unwrap();
    assert!(!cases.is_empty());

    for case in cases {
        let source = input(case);
        for compat in [Compat::Lj, Compat::Plain] {
            let name = format!("{} ({compat:?})", case["name"].as_str().unwrap());
            let result = check_fragment(&source, compat);
            if case["no_result"] == true {
                assert_eq!(result, Err(EntityOutOfRange), "{name}");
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
fn the_shipped_fragment_profiles_cover_both_perl_cleaners() {
    let profiles = ProfileSet::parse(include_bytes!("../profiles.json")).unwrap();
    let default = profiles.default_fragment().unwrap();
    assert_eq!(default.compat(), Compat::Lj);
    assert!(default.revision().starts_with("perl-compat-1+fragment+"));
    assert_eq!(
        profiles.get_fragment("fragment-plain").unwrap().compat(),
        Compat::Plain
    );
}
