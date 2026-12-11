// src/css-cleaner/tests/policy.rs
//
// Tests for the cleaning done by the default profiles as shipped.
//
// Authors:
//      Mark Smith <mark@dreamwidth.org>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself. For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

use dw_css_cleaner::{clean_declarations, clean_stylesheet, ProfileSet, ENGINE_REVISION};

fn shipped() -> ProfileSet {
    ProfileSet::parse(include_bytes!("../profiles.json")).expect("shipped profiles are valid")
}

fn clean_bytes(css: &[u8]) -> String {
    clean_stylesheet(css, shipped().default_stylesheet()).expect("stylesheet cleans")
}

fn clean(css: &str) -> String {
    clean_bytes(css.as_bytes())
}

#[test]
fn keeps_conventional_css() {
    let output = clean(
        r#"
        @namespace svg url(http://www.w3.org/2000/svg);
        @layer base, theme;
        body { margin: 0 auto; font-family: "Noto Sans", serif; --accent: #336699 }
        a:hover::after { content: "Note: external"; color: var(--accent) !important }
        .box { display: -webkit-box; display: flex; & > p { padding: 1em } }
        @media (max-width: 40em) { @supports (display: grid) { main { display: grid } } }
        @keyframes fade { from { opacity: 0 } to { opacity: 1 } }
        @font-face { font-family: Example; src: local(Example), url(https://example.com/e.woff2) }
        @page { margin: 2cm }
        "#,
    );
    for expected in [
        "@namespace svg",
        "@layer base, theme",
        "--accent:",
        "Noto Sans",
        r#"content: "Note: external""#,
        "!important",
        "display: -webkit-box",
        "display: flex",
        "padding: 1em",
        "@media",
        "@supports",
        "display: grid",
        "@keyframes fade",
        "https://example.com/e.woff2",
        "@page",
    ] {
        assert!(output.contains(expected), "missing {expected}:\n{output}");
    }
}

#[test]
fn keeps_web_urls_as_the_caller_wrote_them() {
    // The shapes the Perl caller sends after URL resolution and HTTPS rewriting.
    for url in [
        "https://example.com/a.png",
        "http://example.com/a.png",
        "//example.com/a.png",
        "https://proxy.example.net/abc/def/example.com/a%20b.png?x=1&y=2",
        "https://example.com/a (1).png",
        "https://example.com/it's.png",
        "images/a:b.png",
        "#gradient",
    ] {
        let output = clean(&format!(
            r#"p {{ background-image: url("{url}"); --img: url("{url}") }}"#
        ));
        assert_eq!(
            output.matches(&format!(r#"url("{url}")"#)).count(),
            2,
            "{url}:\n{output}"
        );
    }
}

#[test]
fn removes_imports_and_unrecognized_rules_wherever_they_are() {
    let output = clean(
        r#"
        @import url("https://example.com/other.css");
        @made-up { p { color: red } }
        @-moz-document url-prefix("https://example.com/") { p { color: red } }
        @media screen { @made-up-too; p { color: green } }
        "#,
    );
    assert!(output.contains("color: green"), "{output}");
    for removed in ["@import", "made-up", "-moz-document", "color: red"] {
        assert!(!output.contains(removed), "kept {removed}:\n{output}");
    }
}

#[test]
fn removes_only_the_declarations_that_use_other_url_schemes() {
    let blocked = "data:text/plain,example";
    for css in [
        format!(r#"p {{ color: green; background: url("{blocked}") }}"#),
        format!(r#"p {{ color: green; background: url({blocked}) !important }}"#),
        format!(r#"p {{ color: green; --img: url("{blocked}") }}"#),
        format!(r#"p {{ color: green; --img: {{ nested: url("{blocked}") }} }}"#),
        format!(r#"p {{ color: green; background: var(--x, url("{blocked}")) }}"#),
        format!(r#"p {{ color: green; background-image: image-set("{blocked}" 1x) }}"#),
        format!(r#"p {{ color: green; --img: image-set("{blocked}" 1x) }}"#),
        r#"p { color: green; background: url("FILE:///example") }"#.to_string(),
        format!(
            r#"@media screen {{ p {{ color: green; & a {{ cursor: url("{blocked}"), auto }} }} }}"#
        ),
        format!(r#"@keyframes k {{ to {{ color: green; background: url("{blocked}") }} }}"#),
        format!(r#"@page {{ color: green; background: url("{blocked}") }}"#),
        format!(r#"@font-face {{ font-family: green; src: url("{blocked}") }}"#),
    ] {
        let output = clean(&css);
        assert!(output.contains("green"), "{css}\n{output}");
        let lower = output.to_ascii_lowercase();
        assert!(
            !lower.contains("data:") && !lower.contains("file:"),
            "{css}\n{output}"
        );
    }
}

#[test]
fn removes_a_descriptor_rule_whole_for_another_url_scheme() {
    let output = clean(
        r#"
        @property --img { syntax: "<url>"; inherits: false; initial-value: url("data:text/plain,x") }
        p { color: green }
        "#,
    );
    assert!(output.contains("color: green"), "{output}");
    assert!(!output.contains("@property"), "{output}");
}

#[test]
fn recovers_from_invalid_css() {
    let output = clean("p { ??? ; margin: 0 } } !!! { } div { color: green }");
    for expected in ["margin: 0", "div", "color: green"] {
        assert!(output.contains(expected), "missing {expected}:\n{output}");
    }
}

#[test]
fn recovery_keeps_the_declarations_around_an_invalid_one() {
    // Each pair is a stylesheet with invalid parts and the same one without
    // them: cleaning must give the same result for both.
    for (invalid, valid) in [
        (
            ".entry { margin: 12px; *zoom: 1; color: red }",
            ".entry { margin: 12px; color: red }",
        ),
        (
            "p { margin: 0 !important; color: green; *zoom: 1 }",
            "p { margin: 0 !important; color: green }",
        ),
        (
            "p { margin: 1px; *zoom: 1; color: green !important; width 10px;
                 border-color: red; zoom: 1 !ie; padding: 2px !important; *clear: both }",
            "p { margin: 1px; color: green !important; border-color: red;
                 padding: 2px !important }",
        ),
        // A name with no colon after it.
        (
            "p { margin: 0; color green; padding: 0 }",
            "p { margin: 0; padding: 0 }",
        ),
        (
            "@media screen { p { margin: 0; *zoom: 1; color: green } }",
            "@media screen { p { margin: 0; color: green } }",
        ),
        (
            "p { color: green; & a { margin: 0 !important; *zoom: 1; padding: 0 } }",
            "p { color: green; & a { margin: 0 !important; padding: 0 } }",
        ),
        (
            "p { color: green; @media screen { margin: 0; *zoom: 1; padding: 0 } }",
            "p { color: green; @media screen { margin: 0; padding: 0 } }",
        ),
        // An error after a nested rule keeps what came before that rule.
        (
            "p { margin: 0; & a { color: red } *zoom: 1; padding: 0 }",
            "p { margin: 0; & a { color: red } padding: 0 }",
        ),
    ] {
        let expected = clean(valid);
        assert!(expected.contains("margin"), "{valid}\n{expected}");
        assert_eq!(clean(invalid), expected, "{invalid}");
    }
}

#[test]
fn recovery_keeps_valid_declarations_in_a_keyframe() {
    let malformed =
        "@keyframes grow { from { margin-left: 10px } to { margin-left: 32px; *zoom: 1; opacity: .75 } }";
    let valid =
        "@keyframes grow { from { margin-left: 10px } to { margin-left: 32px; opacity: .75 } }";
    let expected = clean(valid);
    assert!(expected.contains("margin-left: 32px"), "{expected}");
    assert!(expected.contains("opacity:"), "{expected}");
    assert_eq!(clean(malformed), expected);
}

#[test]
fn prints_compatible_resolution_units_in_media_queries_and_image_sets() {
    let output = clean(
        "@media (min-resolution: 1dppx) { p { color: green } }\n\
         p { background-image: image-set(url(https://example.test/a.png) 2x) }",
    );
    assert!(output.contains("min-resolution: 1dppx"), "{output}");
    assert!(
        output.contains("image-set(") && output.contains(" 2x)"),
        "{output}"
    );
}

#[test]
fn does_not_rewrite_into_newer_syntax() {
    let output = clean(
        r#"
        @media (min-width: 40em) and (max-width: 60em) { p { color: rgba(255, 0, 0, 0.5) } }
        @media (-webkit-min-device-pixel-ratio: 2) { p { border-color: transparent } }
        p { color: rgba(0, 0, 0, var(--a)); background: linear-gradient(red 10%, red 20%) }
        "#,
    );
    for expected in [
        "(min-width: 40em)",
        "(max-width: 60em)",
        "(-webkit-min-device-pixel-ratio: 2)",
        "rgba(255, 0, 0, .5)",
        "rgba(0, 0, 0, var(--a))",
        "red 10%, red 20%",
    ] {
        assert!(output.contains(expected), "missing {expected}:\n{output}");
    }
}

#[test]
fn empty_and_fully_removed_stylesheets_succeed_with_no_output() {
    assert_eq!(clean(""), "");
    assert_eq!(clean("/* suspect CSS: example */"), "");
    assert_eq!(clean("@import 'other.css';"), "");
}

#[test]
fn decodes_utf8_with_bom_and_replaces_malformed_bytes() {
    let output = clean_bytes(b"\xef\xbb\xbfp::after { content: \"a\xff\xc3\xa9\" }");
    assert!(output.starts_with('p'), "{output}");
    assert!(output.contains("a\u{fffd}\u{e9}"), "{output}");
}

fn clean_list(css: &[u8]) -> String {
    let profiles = shipped();
    let profile = profiles
        .default_declarations()
        .expect("shipped declarations default");
    clean_declarations(css, profile).expect("declarations clean")
}

#[test]
fn keeps_a_conventional_declaration_list_without_a_wrapper() {
    let output = clean_list(
        br#"display: -webkit-box; display: flex; --accent: #336699;
            color: rgba(255, 0, 0, 0.5) !important; font-family: "Noto Sans", serif;
            background: url("https://example.com/a.png")"#,
    );
    for expected in [
        "display: -webkit-box",
        "display: flex",
        "--accent: #",
        "rgba(255, 0, 0, .5) !important",
        "Noto Sans",
        "https://example.com/a.png",
    ] {
        assert!(output.contains(expected), "missing {expected}:\n{output}");
    }
    assert!(!output.contains(['{', '}']), "{output}");
}

#[test]
fn removes_only_the_listed_declarations_that_use_other_url_schemes() {
    let output = clean_list(
        br#"color: green; background: url("data:text/plain,example");
            --img: url("data:text/plain,example") !important; margin: 0"#,
    );
    assert_eq!(output, "color: green; margin: 0");
}

#[test]
fn skips_rules_and_invalid_declarations_in_a_list() {
    for css in [
        "color: green; p { color: red }; margin: 0",
        "color: green; & a { color: red }; margin: 0",
        "color: green; @media screen { color: red } margin: 0",
        "color: green; @import 'red.css'; margin: 0",
        "color: green; ???; margin: 0",
        "color: green; *zoom: 1; margin: 0",
    ] {
        assert_eq!(
            clean_list(css.as_bytes()),
            "color: green; margin: 0",
            "{css}"
        );
    }
}

#[test]
fn a_declaration_list_is_decoded_like_a_stylesheet() {
    let output = clean_list(b"\xef\xbb\xbfcontent: \"a\xff\xc3\xa9\"");
    assert_eq!(output, "content: \"a\u{fffd}\u{e9}\"");
}

#[test]
fn empty_and_fully_removed_declaration_lists_succeed_with_no_output() {
    assert_eq!(clean_list(b""), "");
    assert_eq!(clean_list(b" ; /* nothing */ "), "");
    assert_eq!(clean_list(b"background: url(data:text/plain,example)"), "");
}

#[test]
fn revision_names_the_pinned_parser() {
    let (_, parser) = ENGINE_REVISION.split_once("+lightningcss-").unwrap();
    // `+dw.N` counts changes to the vendored copy of that release.
    let (version, _) = parser.split_once("+dw.").unwrap();
    let manifest = include_str!("../../Cargo.toml");
    assert!(manifest.contains(&format!(r#"lightningcss = {{ version = "={version}""#)));
}
