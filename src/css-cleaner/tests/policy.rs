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
fn prints_image_set_resolution_units() {
    let output = clean("p { background-image: image-set(url(https://example.test/a.png) 2x) }");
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
    let (_, rev) = ENGINE_REVISION.split_once("+lightningcss-git-").unwrap();
    assert_eq!(rev.len(), 40);
    assert!(rev.bytes().all(|b| b.is_ascii_hexdigit()));
    let manifest = include_str!("../../Cargo.toml");
    assert!(manifest.contains(&format!(
        r#"lightningcss = {{ git = "https://github.com/parcel-bundler/lightningcss", rev = "{rev}""#
    )));
}

#[test]
fn removes_empty_declarations_from_a_list() {
    for (css, kept) in [
        ("background: ;", ""),
        (
            "color: red; background:; margin: 0",
            "color: red; margin: 0",
        ),
        ("background: none; BACKGROUND :", "background: none"),
        ("background: /* none */; top: 0", "top: 0"),
        ("background: ! /* */ important; top: 0", "top: 0"),
        ("zoom:; color:;", ""),
        // An empty custom property is a value.
        ("--x:; color: red", "--x: ; color: red"),
    ] {
        assert_eq!(clean_list(css.as_bytes()), kept, "{css}");
    }
}

#[test]
fn removes_empty_declarations_wherever_a_stylesheet_has_declarations() {
    for (with, without) in [
        ("p { color: red; background: }", "p { color: red }"),
        (
            "p { a { background:; top: 0 } background:; }",
            "p { a { top: 0 } }",
        ),
        (
            "p { @media screen { background:; color: red } }",
            "p { @media screen { color: red } }",
        ),
        (
            "@media screen { @supports (display: grid) { p { background:; top: 0 } } }",
            "@media screen { @supports (display: grid) { p { top: 0 } } }",
        ),
        (
            "@keyframes k { from { background:; opacity: 0 } to { color:; top: 0 } }",
            "@keyframes k { from { opacity: 0 } to { top: 0 } }",
        ),
        (
            "@page { margin:; @top-left { color:; top: 0 } }",
            "@page { @top-left { top: 0 } }",
        ),
    ] {
        assert_eq!(clean(with), clean(without), "{with}");
    }
}

#[test]
fn removing_empty_declarations_does_not_revive_a_rule() {
    // In each, `name:;` is part of an invalid rule's prelude, not a declaration.
    for css in [
        "a:;b { color: red }",
        "background:; b { color: red }",
        "@media screen { a:;b { color: red } }",
        "@keyframes k { from:; to { color: red } }",
    ] {
        let output = clean(css);
        assert!(!output.contains("red"), "{css}:\n{output}");
    }
}

#[test]
fn reads_past_braces_nested_to_any_depth_in_an_invalid_rule() {
    let css = format!("!{{{}", "a{".repeat(100_000));
    assert_eq!(clean(&css), "");
}

/// Puts one declaration wherever a stylesheet holds declarations, each time beside
/// one which must survive.
fn in_every_declaration_context(declaration: &str) -> [String; 7] {
    let both = format!("{declaration}; color: green");
    [
        format!("p {{ {both} }}"),
        format!("p {{ & a {{ {both} }} }}"),
        format!("p {{ @media screen {{ {both} }} }}"),
        format!("@layer a {{ @supports (display: grid) {{ p {{ {both} }} }} }}"),
        format!("@keyframes k {{ to {{ {both} }} }}"),
        format!("@page {{ {both} }}"),
        format!("@page {{ @top-left {{ {both} }} }}"),
    ]
}

/// The declaration goes from stylesheets and declaration lists, and its neighbor
/// stays.
fn assert_removed_everywhere(declaration: &str, gone: &str) {
    for css in in_every_declaration_context(declaration) {
        let output = clean(&css);
        assert!(output.contains("color: green"), "{css}\n{output}");
        assert!(
            !output.to_ascii_lowercase().contains(gone),
            "{css}\n{output}"
        );
    }
    let list = format!("{declaration}; color: green");
    assert_eq!(clean_list(list.as_bytes()), "color: green", "{list}");
}

#[test]
fn removes_properties_which_attach_script() {
    for (declaration, gone) in [
        ("behavior: example", "behavior"),
        ("BeHaViOr: example !important", "behavior"),
        (r"beh\61 vior: example", "behavior"),
        (r"\42 EHAVIOR: example", "behavior"),
        ("-ms-behavior: example", "behavior"),
        ("-MS-Behavior: var(--x)", "behavior"),
        ("-moz-binding: example", "binding"),
        (r"-MOZ-bind\69ng: none !important", "binding"),
    ] {
        assert_removed_everywhere(declaration, gone);
    }
}

#[test]
fn keeps_properties_which_only_resemble_them() {
    let css = "scroll-behavior: smooth; overscroll-behavior: contain; \
               transition-behavior: allow-discrete; --behavior: a; --ms-behavior: b; \
               --moz-binding: c";
    let in_rule = clean(&format!("p {{ {css} }}"));
    let in_list = clean_list(css.as_bytes());
    for expected in css.split(';').map(str::trim) {
        assert!(in_rule.contains(expected), "missing {expected}:\n{in_rule}");
        assert!(in_list.contains(expected), "missing {expected}:\n{in_list}");
    }
}

#[test]
fn removes_declarations_which_call_expression() {
    for declaration in [
        "width: expression(1)",
        "width: ExPrEsSiOn(1) !important",
        r"width: e\78 pression(1)",
        r"width: \45 XPRESSION(1)",
        "width: calc(1px + expression(1))",
        "width: var(--x, expression(1))",
        "width: var(--x, var(--y, [expression(1)]))",
        "--x: expression(1)",
        "--x: { nested: expression(1) }",
    ] {
        assert_removed_everywhere(declaration, "pression");
    }
}

#[test]
fn removes_descriptors_and_descriptor_rules_which_call_expression() {
    for css in [
        "@font-face { font-family: green; src: expression(1) }",
        "@counter-style green { system: cyclic; symbols: expression(1) }",
        "@property --x { syntax: \"*\"; inherits: false; initial-value: expression(1) }
         p { color: green }",
    ] {
        let output = clean(css);
        assert!(output.contains("green"), "{css}\n{output}");
        assert!(!output.contains("expression"), "{css}\n{output}");
    }
}

#[test]
fn keeps_text_which_only_mentions_script() {
    let css = r#"content: "expression(1) behavior: x"; --note: "-moz-binding: expression(1)";
                 --expression: 1; font-family: Expression;
                 background: url("https://example.com/expression(1).png")"#;
    let in_rule = clean(&format!(
        r#".expression[title="expression(1)"] {{ {css} }}"#
    ));
    let in_list = clean_list(css.as_bytes());
    for output in [&in_rule, &in_list] {
        for expected in [
            r#""expression(1) behavior: x""#,
            r#""-moz-binding: expression(1)""#,
            "--expression: 1",
            "font-family: Expression",
            "https://example.com/expression(1).png",
        ] {
            assert!(output.contains(expected), "missing {expected}:\n{output}");
        }
    }
    assert!(
        in_rule.contains(r#".expression[title="expression(1)"]"#),
        "{in_rule}"
    );
}

#[test]
fn applies_the_url_rules_to_variable_fallbacks() {
    let output = clean(
        r#"p { background: var(--a, url("https://example.com/a.png"));
               list-style-image: var(--b, var(--c, url("data:text/plain,example")));
               cursor: var(--d, image-set("data:text/plain,example" 1x)) !important }"#,
    );
    assert!(
        output.contains(r#"var(--a, url("https://example.com/a.png"))"#),
        "{output}"
    );
    assert!(!output.contains("data:"), "{output}");
}

/// Whether HTML would end a `<style>` element somewhere in this.
fn ends_a_style_element(css: &str) -> bool {
    let lower = css.to_ascii_lowercase();
    lower.match_indices("</style").any(|(at, tag)| {
        lower[at + tag.len()..]
            .chars()
            .next()
            .is_none_or(|next| "\t\n\x0c\r />".contains(next))
    })
}

#[test]
fn a_stylesheet_cannot_end_the_style_element_holding_it() {
    for (css, expected) in [
        ("/*! </style> */ p { color: green }", r"<\/style> "),
        ("/*! </StYlE\n*/ p { color: green }", "<\\/StYlE\n"),
        (r#"p { content: "</STYLE>" }"#, r#""<\/STYLE>""#),
        (
            r#"p { content: "</style </style/" }"#,
            r#""<\/style <\/style/""#,
        ),
        (r#"p { content: "\3c /style>" }"#, r#""<\/style>""#),
        // Every character which ends the tag name.
        (
            "/*! </style\t</style\x0c</style\r</style </style/ */ p { color: green }",
            "<\\/style\t<\\/style\x0c<\\/style\r<\\/style <\\/style/",
        ),
        (r#"a[title="</style>"] { color: green }"#, r"<\/style>"),
        (r#"p { --x: "</style>" }"#, r#""<\/style>""#),
        (
            r#"p { background: url("https://example.com/</style>.png") }"#,
            r#"url("https://example.com/<\/style>.png")"#,
        ),
        (
            r#"@media screen { p { content: "</style>" } }"#,
            r"<\/style>",
        ),
    ] {
        let output = clean(css);
        assert!(!ends_a_style_element(&output), "{css:?}\n{output}");
        assert!(output.contains(expected), "{css:?}\n{output}");
        // The escape means the same to CSS, so cleaning again changes nothing.
        assert_eq!(clean(&output), output, "{css:?}");
    }
}

#[test]
fn leaves_other_closing_tags_alone() {
    let output = clean(r#"p { content: "</styles> </style-x> </p> < /style> </ style>" }"#);
    assert!(
        output.contains(r#""</styles> </style-x> </p> < /style> </ style>""#),
        "{output}"
    );
}

#[test]
fn keeps_ordinary_unicode_and_escapes() {
    let output =
        clean(r#".caf\e9 { \63olor: green; content: "é ☃ \2603 \a next"; font-family: "ノート" }"#);
    for expected in [".café", "color: green", "é ☃ ☃", "next", "ノート"] {
        assert!(output.contains(expected), "missing {expected}:\n{output}");
    }
}
