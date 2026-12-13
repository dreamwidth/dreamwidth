// src/css-cleaner/tests/resolve.rs
//
// Which URLs of a fetched stylesheet are resolved, and what is left as written.
//
// Authors:
//      Mark Smith <mark@dreamwidth.org>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself. For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

use dw_css_cleaner::resolve_urls;
use url::Url;

fn resolve(css: &str) -> String {
    let base = Url::parse("https://example.com/styles/site.css?v=1").unwrap();
    resolve_urls(css.as_bytes(), &base)
}

#[test]
fn resolves_relative_urls_however_they_are_written() {
    for (written, resolved) in [
        ("url(a.png)", "url(https://example.com/styles/a.png)"),
        ("URL(  ../a.png  )", "url(https://example.com/a.png)"),
        ("u\\72l(/a.png)", "url(https://example.com/a.png)"),
        (
            "url(//img.example.org/a.png)",
            "url(https://img.example.org/a.png)",
        ),
        ("url(?v=2)", "url(https://example.com/styles/site.css?v=2)"),
        (
            "url(\\61 .png#top)",
            "url(https://example.com/styles/a.png#top)",
        ),
        (
            "url( 'a b.png' )",
            "url( \"https://example.com/styles/a%20b.png\" )",
        ),
        (
            "url(a\\(1\\).png)",
            "url(https://example.com/styles/a\\(1\\).png)",
        ),
        (
            "src(\"a.woff\")",
            "src(\"https://example.com/styles/a.woff\")",
        ),
        (
            "image(ltr \"a.png\", red)",
            "image(ltr \"https://example.com/styles/a.png\", red)",
        ),
        (
            "image-set(\"a.png\" 1x type(\"image/png\"), url(b.png) 2x)",
            "image-set(\"https://example.com/styles/a.png\" 1x type(\"image/png\"), \
             url(https://example.com/styles/b.png) 2x)",
        ),
        (
            "-webkit-image-set(\"a.png\" 1x)",
            "-webkit-image-set(\"https://example.com/styles/a.png\" 1x)",
        ),
        (
            "image-set(paint(swatch, \"accent\") 1x, \"a.png\" 2x)",
            "image-set(paint(swatch, \"accent\") 1x, \"https://example.com/styles/a.png\" 2x)",
        ),
        (
            "image-set(var(--asset, \"tile.png\") 1x, paint(swatch, var(--tone, \"accent\")) 2x)",
            "image-set(var(--asset, \"https://example.com/styles/tile.png\") 1x, \
             paint(swatch, var(--tone, \"accent\")) 2x)",
        ),
        (
            "url(\"a.svg\" integrity(\"sha256-abc\"))",
            "url(\"https://example.com/styles/a.svg\" integrity(\"sha256-abc\"))",
        ),
    ] {
        let css = format!("a {{ b: {written} }}");
        assert_eq!(resolve(&css), format!("a {{ b: {resolved} }}"), "{written}");
    }
}

#[test]
fn leaves_everything_else_as_written() {
    for css in [
        "a { filter: url(#blur); mask: url( \"#m\" ) }",
        "a { b: url(); c: url(\"\") }",
        "a { b: url(HTTPS://Example.COM/a/../b.png) url('data:image/png;base64,AA==') }",
        "a[href=\"a.png\"]::after { content: \"url(a.png)\"; font-family: 'b.png' }",
        "/* url(a.png) */ @font-face { src: url(https://example.com/a) format(\"woff\") }",
        "@namespace svg url(ns/svg); @namespace \"ns\";",
        "a { b: url(a b.png) } c { d: \"unfinished\n }",
        "\u{feff}@charset \"utf-8\";\r\n\ta\u{e9} { margin : 0 }  ",
    ] {
        assert_eq!(resolve(css), css);
    }
}

#[test]
fn carries_on_after_what_it_leaves_alone() {
    assert_eq!(
        resolve("\u{feff}@namespace url(ns); a { b: url(a.png) } /* é */"),
        "\u{feff}@namespace url(ns); a { b: url(https://example.com/styles/a.png) } /* é */"
    );
}

#[test]
fn resolves_a_url_inside_nested_component_values() {
    let open = "([".repeat(512);
    let close = "])".repeat(512);
    let input = format!("p {{ --resource: {open}url(a.png){close}; color: red }}");
    let expected = format!(
        "p {{ --resource: {open}url(https://example.com/styles/a.png){close}; color: red }}"
    );
    assert_eq!(resolve(&input), expected);
}
