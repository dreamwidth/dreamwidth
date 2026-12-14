// src/css-cleaner/src/compare/tests.rs
//
// Tests of the shadow comparisons.
//
// Authors:
//      Mark Smith <mark@dreamwidth.org>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself. For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

use super::structure::structure;
use super::tokens::{atoms, Syntax};
use super::{compare, Kind};
use crate::{clean_declarations, clean_stylesheet, ProfileSet};

#[test]
fn recognizes_reprints_without_changing_the_cleaner() {
    let profiles = ProfileSet::parse(include_bytes!("../../profiles.json")).unwrap();
    for source in [
        "rule:3px rgb(31,31,31)",
        "rule:2.82353px rgb(31,31,31)",
        "padding:5px 10px 5px 3%;",
        "white-space: nowrap;",
        "border: 1px solid transparent",
        "padding:1em; border:3px solid blue;",
        "color: rgb(128, 0, 0);",
        "color:#000000;",
        "height:3px;background:rgb(200,200,200,.5);",
        "MARGIN: 6px 0px",
        "text-align:center;margin:0 0 22px 0;",
        "border-top:1px solid rgba(0,0,0,0.1);display:flex;",
        "font-family:'Courier New',Courier,monospace;font-size:15px;",
        "border-top:1px solid currentColor;padding-top:12px;",
        "list-style-type:'🛟 '",
        "color:red;color:blue!important;",
    ] {
        let input = source.as_bytes();
        let clean = clean_declarations(input, profiles.default_declarations().unwrap()).unwrap();
        assert_eq!(
            compare(Kind::Declarations, input, &clean).0,
            "equivalent",
            "{source} -> {clean}"
        );
    }
    for source in [
        "p{color:#000000}",
        "@media screen { p { margin:0px; } }",
        "p{color:red}p{color:blue}",
    ] {
        let input = source.as_bytes();
        let clean = clean_stylesheet(input, profiles.default_stylesheet()).unwrap();
        assert_eq!(
            compare(Kind::Stylesheet, input, &clean).0,
            "equivalent",
            "{source} -> {clean}"
        );
    }
}

#[test]
fn keeps_value_priority_and_policy_differences() {
    for (source, actual) in [
        ("color: red", "color: blue"),
        ("color:red;color:blue", "color: blue"),
        ("color:red!important", "color: red"),
        ("background:url(a)", "background: url(\"b\")"),
        ("--Color: red", "--Color: blue"),
        ("--Color: red", "--color: red"),
    ] {
        assert_eq!(
            compare(Kind::Declarations, source.as_bytes(), actual).0,
            "different",
            "{source}"
        );
    }
    assert_eq!(
        compare(
            Kind::Stylesheet,
            b"p {color:red}",
            "q {\n  color: red;\n}\n"
        )
        .0,
        "different"
    );
}

#[test]
fn refuses_recovery_and_loss() {
    assert_eq!(
        compare(
            Kind::Declarations,
            b"rule:3px rgb(31,31,31)",
            "rule: 3px #202020"
        )
        .0,
        "different"
    );
    assert_eq!(
        compare(Kind::Declarations, b"z-index:1.0", "z-index: 1").0,
        "uncomparable"
    );
    for source in [
        &b"color:\xff"[..],
        b"color:\0red",
        b"\xef\xbb\xbfcolor:red",
        b"bad; color:red",
        b"color: rgb(0,0,0",
        b"background: url(a",
        b"content: \"abc",
        b"color:red; /*",
    ] {
        assert_eq!(
            compare(Kind::Declarations, source, "color: red").0,
            "uncomparable",
            "{source:?}"
        );
    }
    for source in [
        "@charset \"utf-8\"; p{color:red}",
        "@font-face { font-family: Test; broken descriptor; }",
        ":is(.ok, >) {color:red}",
        "p {color:red",
        "p{bad;color:red}",
    ] {
        assert_eq!(
            compare(Kind::Stylesheet, source.as_bytes(), "").0,
            "uncomparable",
            "{source}"
        );
    }
}

/// The comparison of a source with what the default profiles make of it.
fn compared(kind: Kind, source: &str) -> &'static str {
    let profiles = ProfileSet::parse(include_bytes!("../../profiles.json")).unwrap();
    let input = source.as_bytes();
    let clean = match kind {
        Kind::Stylesheet => clean_stylesheet(input, profiles.default_stylesheet()),
        Kind::Declarations => clean_declarations(input, profiles.default_declarations().unwrap()),
    }
    .unwrap();
    compare(kind, input, &clean).0
}

fn assert_compared(kind: Kind, expected: &str, sources: &[&str]) {
    for source in sources {
        assert_eq!(compared(kind, source), expected, "{source}");
    }
}

#[test]
fn forgives_reprints_which_cannot_change_the_meaning() {
    assert_compared(
        Kind::Declarations,
        "equivalent",
        &[
            "background:url(foo) var(--x)",
            "font-family:'A',var(--x)",
            "width:calc( 100% - var(--x) )",
            "width:var( --a , 2px )",
            "width:var(--a,)",
            "color:var(--x) #FF0000",
            "box-shadow:0 0 var(--x) #000000",
            "box-shadow:0 0 var(--x) black, 0 0 1px #FFFFFF",
            "border:1px solid var(--c, rgb(0, 0, 0))",
            "color:var(--x) rgb(255 0 0)",
            "background:linear-gradient(#000000, var(--x))",
        ],
    );
    assert_compared(
        Kind::Stylesheet,
        "equivalent",
        &[
            "a[title='x']{color:red}",
            "p[ data-x='y' i ]{color:red}",
            "ul>li{color:red}",
            "a~b+c , d{color:red}",
            "@media screen and (max-width:100px), print{p{color:red}}",
            "@media only screen and ( max-width : 100px ){p{color:red}}",
            "@font-face{font-family:x;src:url(a.woff) format('woff'), url(b)}",
            "@font-face { font-family: x; font-weight: bold; }",
            "@media screen{@font-face{font-family:x;src:url(a)}}",
            "<!--\np{color:red}\n-->",
            "<!--p{color:red}-->q{color:red}<!---->",
            "<!--\n@media screen{p{color:red}}\n-->",
        ],
    );
}

#[test]
fn leaves_empty_declarations_out_of_the_control() {
    assert_compared(
        Kind::Declarations,
        "equivalent",
        &[
            "color:red; color:;",
            "background:;color:red",
            "background: /* none */ ;color:red",
            "background:/**/",
            "color:/**/!important",
        ],
    );
    assert_compared(
        Kind::Stylesheet,
        "equivalent",
        &[
            "p{background:/**/}",
            "a{color:;}b{color:red}",
            "@media screen{p{margin:}}",
        ],
    );
}

#[test]
fn keeps_losses_around_empty_declarations() {
    // Custom properties may be empty, and descriptors are not dropped.
    assert_eq!(
        compare(Kind::Declarations, b"--x:;color:red", "color: red").0,
        "different"
    );
    assert_compared(
        Kind::Stylesheet,
        "uncomparable",
        &["@font-face{font-family:x;src:/**/}"],
    );
    // What the cleaner took out, or made of an empty declaration.
    for (source, actual) in [
        ("background:;color:red", "color: blue"),
        ("color:;background:url(ftp://a)", "background: url(\"b\")"),
        ("background:;", "background: none"),
    ] {
        assert_eq!(
            compare(Kind::Declarations, source.as_bytes(), actual).0,
            "different",
            "{source}"
        );
    }
    // The guards see the source before anything is taken out of it.
    for source in [
        &b"\xef\xbb\xbfcolor:;"[..],
        b"color:;content:\"\0\"",
        b"color:; /*",
    ] {
        assert_eq!(
            compare(Kind::Declarations, source, "").0,
            "uncomparable",
            "{source:?}"
        );
    }
}

#[test]
fn refuses_rewrites_which_are_not_proven_equivalent() {
    assert_compared(
        Kind::Declarations,
        "uncomparable",
        &[
            // Not color contexts, though the print rewrites them.
            "font-family:var(--x) #000000",
            "content:var(--x) rgb(0,0,0)",
            "background:foo(#000000) var(--x)",
            "background:--theme-linear-gradient(#ff0000)",
            "unknown:#000000",
            // Colors which lose precision or are spelled with other numbers.
            "color:var(--x) #1234",
            "color:var(--x) rgb(0 0 0 / 50%)",
            "color:var(--x) rgba(0,0,0,0.5)",
            "color:var(--x) hsl(0,100%,50%)",
            // A custom property's color may not become a name.
            "--x:#ff0000",
        ],
    );
    assert_compared(
        Kind::Stylesheet,
        "uncomparable",
        &[
            "@font-face{font-family:x;broken descriptor;src:url(a)}",
            "@font-face{font-family:x;src:url(a)!important}",
            "@font-face{font-family:x;font-weight:400 400}",
            "@font-face name{font-family:x}",
            "@supports (display:grid){@font-face{font-family:x}}",
            "p{@font-face{font-family:x}}",
            "p <!-- q{color:red}",
            "p{<!--color:red}",
            "p{color:red;-->}",
            "@media screen{<!-- p{color:red} -->}",
        ],
    );
}

#[test]
fn forgives_priority_grouping_rule_comments_and_legacy_colons() {
    assert_compared(
        Kind::Declarations,
        "equivalent",
        &[
            "color:red!important;display:block",
            "color:red!important;margin:0;color:blue!important;color:green;color:black",
        ],
    );
    assert_compared(
        Kind::Stylesheet,
        "equivalent",
        &[
            "p{color:red!important;display:block}",
            "@media screen{p{color:red!important;display:block}q{margin:0}}",
            "/* one */ p{color:red}",
            "p{color:red}\n/* two */\n/* three */ q{color:red}",
            "/* one */ @media screen{/* two */ p{color:red}}",
            "/* one */ <!-- /* two */ p{color:red} -->",
            "a::after{color:red}",
            "a::before, p::first-line, p::first-letter{color:red}",
            "a:after{color:red}",
            "/* header */\na::after{color:#ff0000!important;display:block}\n\
             /* body */\n@media screen{p::first-line{margin:0px}}",
        ],
    );
}

#[test]
fn keeps_losses_and_order_within_a_priority() {
    let profiles = ProfileSet::parse(include_bytes!("../../profiles.json")).unwrap();
    for source in [
        "margin:1px!important;display:block;margin:2px!important",
        "margin:1px;display:block!important;margin:2px",
    ] {
        let input = source.as_bytes();
        let clean = clean_declarations(input, profiles.default_declarations().unwrap()).unwrap();
        let reversed = clean
            .replace("1px", "3px")
            .replace("2px", "1px")
            .replace("3px", "2px");
        assert_ne!(clean, reversed);
        assert_eq!(
            compare(Kind::Declarations, input, &reversed).0,
            "different",
            "{source} -> {reversed}"
        );
    }
    for actual in ["color: red", "display: block; color: red"] {
        assert_eq!(
            compare(
                Kind::Declarations,
                b"color:red!important;display:block",
                actual
            )
            .0,
            "different",
            "{actual}"
        );
    }
    assert_compared(
        Kind::Stylesheet,
        "different",
        &[
            "/* one */ p{background:url(ftp://a)}",
            "a::after{background:url(ftp://a)}",
        ],
    );
}

#[test]
fn keeps_comments_and_colons_elsewhere() {
    assert_compared(
        Kind::Stylesheet,
        "uncomparable",
        &[
            "p /* x */{color:red}",
            "p /* x */ q{color:red}",
            "p,/* x */q{color:red}",
            "a:/**/:after{color:red}",
        ],
    );
    for (syntax, one, other) in [
        (Syntax::Selector, "a::selection", "a:selection"),
        (Syntax::Selector, "a[x=\"::after\"]", "a[x=\":after\"]"),
        (Syntax::Selector, "a[::after]", "a[:after]"),
        (Syntax::Selector, ":not(::after)", ":not(:after)"),
        (Syntax::Selector, "a::after(x)", "a:after(x)"),
        (Syntax::Selector, "a ::after", "a:after"),
        (Syntax::Selector, "a:::after", "a::after"),
        (Syntax::Media, "::after", ":after"),
        (Syntax::Value, "::after", ":after"),
        (Syntax::Color, "::before", ":before"),
    ] {
        assert_ne!(atoms(one, syntax), atoms(other, syntax), "{one} {other}");
    }
    for name in ["before", "AFTER", "first-line", "First-Letter"] {
        assert_eq!(
            atoms(&format!("a::{name}"), Syntax::Selector),
            atoms(&format!("a:{name}"), Syntax::Selector),
            "{name}"
        );
    }
}

#[test]
fn keeps_whitespace_which_separates_things() {
    for (syntax, one, other) in [
        (Syntax::Selector, "a :hover", "a:hover"),
        (Syntax::Selector, "a .b", "a.b"),
        (Syntax::Selector, ":not(a .b)", ":not(a.b)"),
        (Syntax::Selector, "a[x] [y]", "a[x][y]"),
        (Syntax::Media, "screen and (color)", "screen and(color)"),
        (Syntax::Value, "a b", "a/**/b"),
        (Syntax::Value, "f (a)", "f(a)"),
        (Syntax::Value, "var(--a) + 1px", "var(--a)+ 1px"),
        (Syntax::Value, "a > b", "a>b"),
        (Syntax::Value, "a : b", "a:b"),
    ] {
        assert_ne!(atoms(one, syntax), atoms(other, syntax), "{one} {other}");
    }
}

#[test]
fn forgives_redundant_zeros_quotes_and_stroke_colors() {
    assert_compared(
        Kind::Declarations,
        "equivalent",
        &[
            "-o-transition: all .5s; -o-transition: all 0.5s",
            "-o-transition: all 00.50s",
            "-khtml-border-radius: 0.5em",
            "tab-stops: list 0.5in left 007pt",
            "unknown: -0.50% 1.50",
            "-webkit-text-stroke-color: #000000",
            "-webkit-text-stroke-color: rgb(0,0,0)",
        ],
    );
    assert_compared(
        Kind::Stylesheet,
        "equivalent",
        &[
            "p{-o-transition: opacity 0.50s}",
            "@font-face{font-family:'Foo';src:url(a) format(woff)}",
            "@font-face{font-family:\"PT Serif\";src:url(a) format('woff2')}",
            "@font-face{font-family:x;src:url(a) format(embedded-opentype), url(b) format(svg)}",
        ],
    );
}

#[test]
fn compares_font_ranges_selector_spelling_and_dimensions() {
    assert_compared(
        Kind::Stylesheet,
        "equivalent",
        &[
            "@font-face{font-family:x;unicode-range:U+0000-00FF,U+0400-045F}",
            "@font-face{font-family:x;src:local('Open Sans'),url(a) format(woff)}",
            "@media(max-width:1100px){a[href*=reply]:nth-child(1){color:red}}",
        ],
    );
    assert_compared(
        Kind::Declarations,
        "equivalent",
        &[
            "mso-bidi-font-size: 12.0pt",
            "tab-stops:list 36.0pt",
            "padding:0.5em calc(2 * var(--size))",
        ],
    );
    for (a, b) in [
        ("a[href*=reply]{}", "a[href*=other]{}"),
        ("a:nth-child(2){}", "a:first-child{}"),
    ] {
        assert!(structure(Kind::Stylesheet, a) != structure(Kind::Stylesheet, b));
    }
}

#[test]
fn keeps_numbers_and_quotes_which_may_matter() {
    assert_compared(
        Kind::Declarations,
        "uncomparable",
        &[
            // The print makes integers of these.
            "z-index:01.0",
            "unknown: 1.0e3",
            "unknown: +.5",
            "unknown: var(--a, 0.5s)",
            "unicode-range: U+0025-00FF",
        ],
    );
    let differ = |kind, one: &str, other: &str| {
        assert!(
            structure(kind, one).unwrap() != structure(kind, other).unwrap(),
            "{one} {other}"
        );
    };
    for (one, other) in [
        ("1.0", "1"),
        ("10", "1"),
        ("+.5", ".5"),
        ("-0", "0"),
        (".5s", ".5S"),
        (".5em", ".5ex"),
        (".5%", ".5"),
    ] {
        differ(
            Kind::Declarations,
            &format!("unknown: {one}"),
            &format!("unknown: {other}"),
        );
    }
    differ(Kind::Declarations, "--x: 0.5s", "--x: .5s");
    differ(Kind::Stylesheet, "a:nth-child(01){}", "a:nth-child(1){}");
    for (one, other) in [
        ("font-family:'serif'", "font-family:serif"),
        ("font-family:'Inherit'", "font-family:Inherit"),
        ("font-family:'Foo default'", "font-family:Foo default"),
        ("font-family:'Foo  Bar'", "font-family:Foo Bar"),
        ("font-family:'Foo Bar'", "font-family:Foo/**/Bar"),
        ("font-family:'1a'", "font-family:1a"),
        ("font-family:'a,b'", "font-family:a,b"),
        ("src:local('serif')", "src:local(serif)"),
        ("unicode-range:U+00-FF", "unicode-range:U+00-FE"),
        ("src:url(a) format(WOFF)", "src:url(a) format('woff')"),
        ("src:url(a) format(other)", "src:url(a) format('other')"),
        ("font-weight:0.5", "font-weight:.5"),
    ] {
        differ(
            Kind::Stylesheet,
            &format!("@font-face{{{one}}}"),
            &format!("@font-face{{{other}}}"),
        );
    }
}

#[test]
fn still_shows_what_the_policy_removed() {
    for (kind, source) in [
        (Kind::Declarations, "background:url(ftp://a) var(--x)"),
        (
            Kind::Stylesheet,
            "@font-face{font-family:x;src:url(data:,x)}",
        ),
        (Kind::Stylesheet, "<!-- p{background:url(ftp://a)} -->"),
    ] {
        assert_eq!(compared(kind, source), "different", "{source}");
    }
}

#[test]
fn forgives_narrow_respellings_in_custom_properties_and_selectors() {
    assert_compared(
        Kind::Declarations,
        "equivalent",
        &[
            "--x:'a'",
            "--x:\"a\" 'b' f('c')",
            "--x:url(a)",
            "--x:url()center",
            "--x:rgb(from var(--base) r g b/0.2)",
            "--x:url(a.png?b=1&c=2#d)  /* kept */ 0",
            "--X: #000000;",
            "--x:#FfF",
            "--x:#AABBCC solid",
            "--x:rgba(0,0,0,0.1)",
            "--x:0 0 rgba(0 , 0,  0 , 0.50)",
            "scrollbar-color:rgba(0,0,0,0.1) rgba(255,255,255,0.50)",
            "-webkit-text-fill-color:#000000",
            "-webkit-text-fill-color:rgb(0,0,0)",
        ],
    );
    assert_compared(
        Kind::Stylesheet,
        "equivalent",
        &[
            "*:before{color:red}",
            "*::after{color:red}",
            "a, *::before:hover, *:after{color:red}",
            "@media screen{*::before,*::after{margin:0}}",
        ],
    );
}

#[test]
fn keeps_other_custom_property_and_selector_differences() {
    for (one, other) in [
        ("a  b", "a b"),
        ("a/**/b", "a b"),
        ("a/* x */b", "a/* y */b"),
        ("a,b", "a, b"),
        ("f( 'a' )", "f(\"a\")"),
        ("'a'", "a"),
        ("'a'", "'b'"),
        (
            "rgb(from var(--c) r g b/0.2)",
            "rgb(from var(--c) r g b/.3)",
        ),
        (
            "rgb(from var(--c) r g b/0.2)",
            "rgb(from var(--d) r g b/.2)",
        ),
        // URLs
        ("url()", "url(a)"),
        ("url(a)", "url(\"b\")"),
        ("url( a )", "url(\"a\")"),
        ("url(a)", "url( \"a\" )"),
        ("url(a)", "url(\"a\" mod)"),
        ("url(a\\62)", "url(\"ab\")"),
        ("url(a\\ b)", "url(\"a b\")"),
        ("url(a)", "url(\"\\61\")"),
        ("URL(a)", "url(\"a\")"),
        ("f(url(a))", "f(url(\"a\"))"),
        // Hex colors
        ("#abc", "#abd"),
        ("#abc", "#aabbcd"),
        ("#000", "black"),
        ("#f00", "red"),
        ("#000", "#0000"),
        ("#000000", "#000000ff"),
        ("#fff", "rgb(255,255,255)"),
        ("element(#abc)", "element(#aabbcc)"),
        ("var(--a, #FFF)", "var(--a, #fff)"),
        ("(#FFF)", "(#fff)"),
        // Translucent colors
        ("rgba(0,0,0,0.1)", "rgba(0,0,0,.2)"),
        ("rgba(0,0,0,0.1)", "rgba(1,0,0,.1)"),
        ("rgba(00,0,0,.1)", "rgba(0,0,0,.1)"),
        ("rgba(0,0,0,.1)", "rgb(0,0,0,.1)"),
        ("RGBA(0,0,0,0.1)", "rgba(0,0,0,.1)"),
        ("rgba(0 0 0 / 0.1)", "rgba(0,0,0,.1)"),
        ("rgba( 0,0,0,0.1)", "rgba(0,0,0,.1)"),
        ("rgba(0,0,0,0.1 )", "rgba(0,0,0,.1)"),
        ("rgba(0,0,0,10%)", "rgba(0,0,0,.1)"),
        ("rgba(0,0,0,1.0)", "rgba(0,0,0,1)"),
        ("rgba(0,0,0,0.1)", "#0000001a"),
        ("var(--a, rgba(0,0,0,0.1))", "var(--a, rgba(0,0,0,.1))"),
        // Numbers
        ("0.5", ".5"),
        ("1.0em", "1em"),
    ] {
        assert!(
            structure(Kind::Declarations, &format!("--x: {one}")).unwrap()
                != structure(Kind::Declarations, &format!("--x: {other}")).unwrap(),
            "{one} {other}"
        );
    }
    for (one, other) in [
        ("scrollbar-color:#FFF red", "scrollbar-color:#fff red"),
        (
            "scrollbar-color:f(rgba(0,0,0,0.1))",
            "scrollbar-color:f(rgba(0,0,0,.1))",
        ),
        ("unknown:rgba(0,0,0,0.1)", "unknown:rgba(0,0,0,.1)"),
        ("unknown:#000000", "unknown:#000"),
    ] {
        assert!(
            structure(Kind::Declarations, one).unwrap()
                != structure(Kind::Declarations, other).unwrap(),
            "{one} {other}"
        );
    }
    for (one, other) in [
        ("* :before", ":before"),
        ("a *:before", "a :before"),
        ("a>*:before", "a>:before"),
        ("a~*::after", "a~::after"),
        ("ns|*:before", "ns|:before"),
        ("*|*:before", "*|:before"),
        (":not(*:before)", ":not(:before)"),
        ("a,/**/*:before", "a,/**/:before"),
        ("*:hover", ":hover"),
        ("*::selection", "::selection"),
        ("*::first-line", "::first-line"),
        ("*.before", ".before"),
        ("*:before", ":after"),
    ] {
        assert!(
            structure(Kind::Stylesheet, &format!("{one}{{}}")).unwrap()
                != structure(Kind::Stylesheet, &format!("{other}{{}}")).unwrap(),
            "{one} {other}"
        );
    }
    // What the cleaner took out still shows.
    assert_eq!(
        compare(Kind::Declarations, b"--x:'a';color:red", "--x: \"a\"").0,
        "different"
    );
}
