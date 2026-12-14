// src/css-cleaner/tests/profiles.rs
//
// Tests for the profiles file: what is accepted, what the rules do and when a
// profile's revision changes.
//
// Authors:
//      Mark Smith <mark@dreamwidth.org>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself. For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

use dw_css_cleaner::{clean_declarations, clean_stylesheet, ProfileSet};

// The Perl client expects this revision; t/css-cleaner-service.t reads it here.
const SHIPPED_DEFAULT_REVISION: &str =
    "css-7+lightningcss-git-5cbe4bb66d2112ce9265995d6ec14af11aa294e2+extcss+ba99c1a6d62df94f66c44ddb0659c0bfe07a72b4cf852e2c33c5acc2ea6eb14a";

const URLS: &str = r#""urls": {"schemes": ["http", "https"], "allow_without_scheme": true}"#;

fn file(profile: &str) -> String {
    format!(r#"{{"schema": 1, "defaults": {{"stylesheet": "p"}}, "profiles": {{"p": {profile}}}}}"#)
}

fn parse(profile: &str) -> ProfileSet {
    ProfileSet::parse(file(profile).as_bytes()).expect("valid profile")
}

/// Cleans with a profile which keeps no at-rules but those given.
fn clean(at_rules: &str, properties: &str, css: &str) -> String {
    let profiles = parse(&format!(
        r#"{{"at_rules": [{at_rules}], {URLS}, "properties": {{{properties}}}}}"#
    ));
    clean_stylesheet(css.as_bytes(), profiles.default_stylesheet()).expect("stylesheet cleans")
}

fn assert_kept_and_removed(output: &str, kept: &[&str], removed: &[&str]) {
    for expected in kept {
        assert!(output.contains(expected), "missing {expected}:\n{output}");
    }
    for unexpected in removed {
        assert!(!output.contains(unexpected), "kept {unexpected}:\n{output}");
    }
}

#[test]
fn the_shipped_default_has_the_expected_revision() {
    let profiles = ProfileSet::parse(include_bytes!("../profiles.json")).unwrap();
    assert_eq!(
        profiles.default_stylesheet().revision(),
        SHIPPED_DEFAULT_REVISION
    );
}

#[test]
fn keeps_only_the_listed_at_rules() {
    let css = "@media screen { a { color: green } } @supports (display: grid) { b { color: red } }
        @layer base; @layer theme { i { color: blue } } p { margin: 0 }";

    assert_kept_and_removed(
        &clean(r#""media""#, "", css),
        &["@media", "margin"],
        &["@supports", "@layer"],
    );
    assert_kept_and_removed(
        &clean(r#""layer""#, "", css),
        &["@layer base", "@layer theme", "margin"],
        &["@media", "@supports"],
    );
}

#[test]
fn filters_apply_on_both_sides_of_a_malformed_item() {
    for invalid in ["*zoom: 1", "???"] {
        let css = format!(
            "p {{ color: green; padding: 3px !important;
                  margin: 1px; margin-top: 2px !important;
                  background-image: url(data:text/plain,example);
                  cursor: url(ftp://example.com/b.cur), auto !important;
                  {invalid}; width: 4px; height: 5px !important }}"
        );
        assert_kept_and_removed(
            &clean("", r#""exclude": ["margin"]"#, &css),
            &[
                "color: green",
                "padding: 3px !important",
                "width: 4px",
                "height: 5px !important",
            ],
            &["margin", "data:", "ftp:", "zoom", "???"],
        );
    }
}

#[test]
fn filters_apply_to_declarations_kept_after_a_parse_error() {
    let output = clean(
        "",
        r#""exclude": ["margin"]"#,
        r#"p { *zoom: 1; margin: 1px; margin-top: 2px !important; padding: 3px !important;
                background-image: url("https://example.com/a.png");
                list-style-image: url("data:text/plain,example");
                cursor: url("ftp://example.com/b.cur"), auto !important;
                color: green }"#,
    );
    assert_kept_and_removed(
        &output,
        &[
            "padding: 3px !important",
            "https://example.com/a.png",
            "color: green",
        ],
        &["margin", "data:", "ftp:", "zoom"],
    );
}

#[test]
fn applies_the_url_rules() {
    let profiles = parse(
        r#"{"at_rules": ["font-face"],
            "urls": {"schemes": ["HTTPS"], "allow_without_scheme": false}}"#,
    );
    let output = clean_stylesheet(
        b"a { background: url(https://example.com/a.png) }
          b { background: url(http://example.com/b.png) }
          i { background: url(c.png) }
          @font-face { font-family: x; src: url(http://example.com/d.woff) }",
        profiles.default_stylesheet(),
    )
    .unwrap();
    assert_kept_and_removed(
        &output,
        &["a.png", "@font-face"],
        &["b.png", "c.png", "d.woff"],
    );
}

#[test]
fn image_set_format_hints_are_not_urls() {
    let profiles =
        parse(r#"{"at_rules": [], "urls": {"schemes": ["https"], "allow_without_scheme": false}}"#);
    let output = clean_stylesheet(
        br#"a { background-image: image-set("https://example.test/hero.avif" 1x type("image/avif")) }
            b { background-image: image-set("relative.avif" 1x type("image/avif")) }"#,
        profiles.default_stylesheet(),
    )
    .unwrap();
    assert_kept_and_removed(
        &output,
        &["https://example.test/hero.avif", "image/avif"],
        &["relative.avif"],
    );
}

#[test]
fn include_keeps_what_it_covers_whatever_the_prefix() {
    let output = clean(
        "",
        r#""include": ["margin", "transform", "box-flex"]"#,
        "p { margin: 1px; margin-left: 2px; -webkit-transform: none; transform: none;
             -moz-box-flex: 1; padding: 3px; zoom: 1; --accent: red; color: red !important }",
    );
    assert_kept_and_removed(
        &output,
        &[
            "margin: 1px",
            "margin-left",
            "-webkit-transform",
            "-moz-box-flex",
        ],
        &["padding", "zoom", "--accent", "color"],
    );
}

#[test]
fn a_shorthand_is_included_only_when_everything_it_sets_is() {
    let css = "p { margin: 1px; margin-top: 2px; overflow: hidden }";
    let partial = clean("", r#""include": ["margin-top", "overflow-x"]"#, css);
    assert_kept_and_removed(&partial, &["margin-top"], &["margin: 1px", "overflow"]);

    let whole = clean(
        "",
        r#""include": ["margin-top", "margin-right", "margin-bottom", "margin-left",
            "overflow-x", "overflow-y"]"#,
        css,
    );
    assert_kept_and_removed(&whole, &["margin: 1px", "overflow: hidden"], &[]);
}

#[test]
fn exclude_removes_anything_which_sets_a_listed_property() {
    // var() leaves a shorthand unparsed; it is still that shorthand.
    let css = "p { margin: 1px; margin-left: 2px; padding: var(--space); color: green;
                 zoom: 1; --space: 1em; all: unset }";

    let output = clean("", r#""exclude": ["margin-top", "padding"]"#, css);
    assert_kept_and_removed(
        &output,
        &["margin-left", "color", "zoom", "--space: 1em"],
        &["margin: 1px", "padding", "all:"],
    );

    // exclude wins over include
    let output = clean(
        "",
        r#""include": ["margin"], "exclude": ["margin-left"]"#,
        css,
    );
    assert_kept_and_removed(&output, &[], &["margin"]);
}

#[test]
fn custom_properties_are_selected_together() {
    let css = "p { color: green; --accent: red }";
    assert_kept_and_removed(
        &clean("", r#""include": ["--*"]"#, css),
        &["--accent"],
        &["color"],
    );
    assert_kept_and_removed(
        &clean("", r#""exclude": ["--*"]"#, css),
        &["color"],
        &["--accent"],
    );
}

#[test]
fn an_empty_include_list_is_not_an_absent_one() {
    let css = "p { color: green }";
    assert_kept_and_removed(&clean("", "", css), &["color"], &[]);
    assert_kept_and_removed(&clean("", r#""include": []"#, css), &[], &["color"]);
}

#[test]
fn property_lists_leave_descriptors_alone() {
    let output = clean(
        r#""font-face", "counter-style", "page""#,
        r#""include": ["color"]"#,
        "@font-face { font-family: Example; src: local(Example) }
         @counter-style thumbs { system: cyclic; symbols: \"*\" }
         @page { size: a4; margin: 2cm }",
    );
    assert_kept_and_removed(
        &output,
        &["font-family", "src", "system", "symbols", "size"],
        &["margin"],
    );
}

#[test]
fn rejects_files_which_are_not_valid_in_every_part() {
    let profile = format!(r#"{{"at_rules": [], {URLS}}}"#);
    let good = file(&profile);
    assert!(ProfileSet::parse(good.as_bytes()).is_ok());

    for (from, to) in [
        (r#""schema": 1"#, r#""schema": 2"#),
        (r#""schema": 1,"#, r#""schema": 1, "extra": 1,"#),
        (r#""stylesheet": "p""#, r#""stylesheet": "q""#),
        (
            r#""stylesheet": "p""#,
            r#""stylesheet": "p", "inline": "p""#,
        ),
        (r#""at_rules": []"#, r#""at_rules": ["import"]"#),
        (r#""at_rules": [],"#, ""),
        (r#""at_rules": [],"#, r#""at_rules": [], "at_rule": [],"#),
        (r#""https""#, r#""https:""#),
        (
            r#""allow_without_scheme": true"#,
            r#""allow_without_scheme": true, "extra": 1"#,
        ),
    ] {
        let bad = good.replace(from, to);
        assert_ne!(bad, good);
        assert!(ProfileSet::parse(bad.as_bytes()).is_err(), "{bad}");
    }

    for properties in [
        r#"{"include": ["colour"]}"#,
        r#"{"include": ["-webkit-transform"]}"#,
        r#"{"exclude": ["Color"]}"#,
        r#"{"exclude": ["--accent"]}"#,
        r#"{"include": null}"#,
        r#"{"exclude": null}"#,
        r#"{"only": []}"#,
    ] {
        let bad = file(&format!(
            r#"{{"at_rules": [], {URLS}, "properties": {properties}}}"#
        ));
        assert!(ProfileSet::parse(bad.as_bytes()).is_err(), "{bad}");
    }

    // every profile is checked, not only the default
    for name in ["", "-a", "A", "a_b", "a b"] {
        let bad = good.replace(r#""p": {"#, &format!(r#""{name}": {profile}, "p": {{"#));
        assert!(ProfileSet::parse(bad.as_bytes()).is_err(), "{name:?}");
    }
}

#[test]
fn the_declarations_default_is_optional_but_must_name_a_profile() {
    let profile = format!(r#"{{"at_rules": [], {URLS}}}"#);
    assert!(parse(&profile).default_declarations().is_none());

    let with = |value: &str| {
        let defaults = format!(r#""stylesheet": "p", "declarations": {value}"#);
        let json = file(&profile).replace(r#""stylesheet": "p""#, &defaults);
        ProfileSet::parse(json.as_bytes())
    };
    let profiles = with(r#""p""#).unwrap();
    assert_eq!(profiles.default_declarations().unwrap().name(), "p");
    for bad in [r#""q""#, r#""""#, "null"] {
        assert!(with(bad).is_err(), "{bad}");
    }
}

#[test]
fn property_lists_apply_to_declaration_lists() {
    let profiles = parse(&format!(
        r#"{{"at_rules": [], {URLS}, "properties": {{"exclude": ["position"]}}}}"#
    ));
    let output = clean_declarations(
        b"color: green; position: fixed; margin: 0; position: static !important",
        profiles.default_stylesheet(),
    )
    .unwrap();
    assert_kept_and_removed(&output, &["color: green", "margin: 0"], &["position"]);
}

#[test]
fn rejects_duplicate_profile_names() {
    let profile = format!(r#"{{"at_rules": [], {URLS}}}"#);
    let duplicated = file(&profile).replace(r#""p": {"#, &format!(r#""p": {profile}, "p": {{"#));
    assert!(ProfileSet::parse(duplicated.as_bytes()).is_err());
}

#[test]
fn a_revision_follows_the_rules_and_not_how_they_are_written() {
    let revision = |rules: &str| parse(rules).default_stylesheet().revision().to_string();

    let base = revision(&format!(r#"{{"at_rules": ["media", "page"], {URLS}}}"#));
    assert_eq!(
        base,
        revision(
            r#"{"urls": {"allow_without_scheme": true, "schemes": ["HTTPS", "http", "https"]},
                "properties": {}, "at_rules": ["page", "media", "page"]}"#
        )
    );

    let with = |properties: &str| {
        revision(&format!(
            r#"{{"at_rules": ["media", "page"], {URLS}, "properties": {properties}}}"#
        ))
    };
    let all = [
        base,
        revision(&format!(r#"{{"at_rules": ["media"], {URLS}}}"#)),
        with(r#"{"include": []}"#),
        with(r#"{"exclude": []}"#),
        with(r#"{"include": ["color"]}"#),
        with(r#"{"exclude": ["color"]}"#),
    ];
    for (i, a) in all.iter().enumerate() {
        for b in &all[i + 1..] {
            assert_ne!(a, b);
        }
    }
}

#[test]
fn script_properties_are_removed_whatever_a_profile_lists() {
    let css = r"color: green; behavior: example; -ms-Behavior: example !important;
                -moz-bind\69ng: example; --behavior: a";
    for properties in [
        "",
        r#""exclude": []"#,
        r#""exclude": ["margin"]"#,
        r#""include": ["color", "--*"]"#,
    ] {
        let profiles = parse(&format!(
            r#"{{"at_rules": ["page", "keyframes"], {URLS}, "properties": {{{properties}}}}}"#
        ));
        let profile = profiles.default_stylesheet();
        let sheet = format!(
            "p {{ {css} }} @keyframes k {{ to {{ {css} }} }}
             @page {{ {css}; @top-left {{ {css} }} }}"
        );
        for output in [
            clean_stylesheet(sheet.as_bytes(), profile).unwrap(),
            clean_declarations(css.as_bytes(), profile).unwrap(),
        ] {
            assert_kept_and_removed(
                &output.to_ascii_lowercase(),
                &["color: green", "--behavior: a"],
                &[" behavior:", "-ms-behavior", "binding"],
            );
        }
    }
}
