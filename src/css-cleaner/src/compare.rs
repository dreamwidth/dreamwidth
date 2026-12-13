// src/css-cleaner/src/compare.rs
//
// Shadow comparisons for stylesheets and declaration lists.
//
// Authors:
//      Mark Smith <mark@dreamwidth.org>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself. For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

use cssparser::{parse_important, Delimiter, ParseError, Parser, ParserInput, Token};
use lightningcss::properties::{Property, PropertyId};
use lightningcss::stylesheet::{ParserOptions, StyleAttribute, StyleSheet};

use crate::output_options;

#[derive(Clone, Copy)]
pub enum Kind {
    Stylesheet,
    Declarations,
}

/// Only the control is reprinted. Reprinting the service's answer as well
/// could hide a difference in the bytes it actually served.
pub fn compare(kind: Kind, source: &[u8], cleaned: &str) -> (&'static str, Option<String>) {
    if source == cleaned.as_bytes() {
        return ("exact", None);
    }
    // A failure in this optional pass must not fail a successful cleaning.
    match std::panic::catch_unwind(|| normalize(kind, source)) {
        Ok(Some(css)) if css == cleaned => ("equivalent", None),
        Ok(Some(css)) => ("different", Some(css)),
        _ => ("uncomparable", None),
    }
}

fn normalize(kind: Kind, source: &[u8]) -> Option<String> {
    let text = std::str::from_utf8(source).ok()?;
    if text.starts_with('\u{feff}') || text.contains('\0') || !complete(text) {
        return None;
    }
    let options = ParserOptions {
        error_recovery: false,
        ..Default::default()
    };
    let css = match kind {
        Kind::Declarations => {
            StyleAttribute::parse(text, options)
                .ok()?
                .to_css(output_options())
                .ok()?
                .code
        }
        Kind::Stylesheet => {
            let output = StyleSheet::parse(text, options)
                .ok()?
                .to_css(output_options())
                .ok()?
                .code;
            if output.trim().is_empty() {
                String::new()
            } else {
                output
            }
        }
    };
    (structure(kind, text)? == structure(kind, &css)?).then_some(css)
}

// CSS tokenization implicitly closes strings, comments, URLs and blocks at
// EOF, even with recovery disabled. An unfinished token or block consumes
// this extra semicolon instead of leaving it at the top level.
fn complete(text: &str) -> bool {
    let marked = format!("{text};");
    let mut input = ParserInput::new(&marked);
    let mut parser = Parser::new(&mut input);
    while let Ok(token) = parser.next() {
        if matches!(token, Token::Semicolon) && parser.position().byte_index() == marked.len() {
            return true;
        }
    }
    false
}

// Even strict parsing can silently discard parts of a forgiving selector,
// descriptors or whole rules. Check the source against the unfiltered print
// independently, keeping order, duplicate declarations and priorities.
#[derive(PartialEq)]
enum Part<'a> {
    Rule(&'a str),
    Declaration(String, bool, Option<&'a str>),
    End,
}

fn structure(kind: Kind, text: &str) -> Option<Vec<Part<'_>>> {
    let mut input = ParserInput::new(text);
    let mut parser = Parser::new(&mut input);
    let mut parts = vec![];
    match kind {
        Kind::Stylesheet => rules(&mut parser, &mut parts),
        Kind::Declarations => declarations(&mut parser, &mut parts),
    }
    .ok()?;
    Some(parts)
}

fn rules<'i>(p: &mut Parser<'i, '_>, parts: &mut Vec<Part<'i>>) -> Result<(), ParseError<'i, ()>> {
    while !p.is_exhausted() {
        let start = p.position();
        let media = p.parse_until_before(Delimiter::CurlyBracketBlock, |prelude| {
            let media = match prelude.next()? {
                Token::AtKeyword(name) if name.eq_ignore_ascii_case("media") => true,
                Token::AtKeyword(_) => return Err(prelude.new_custom_error(())),
                _ => false,
            };
            prelude.expect_no_error_token()?;
            Ok(media)
        })?;
        parts.push(Part::Rule(p.slice_from(start).trim_ascii()));
        p.expect_curly_bracket_block()?;
        p.parse_nested_block(|block| {
            if media {
                rules(block, parts)
            } else {
                declarations(block, parts)
            }
        })?;
        parts.push(Part::End);
    }
    Ok(())
}

fn declarations<'i>(
    p: &mut Parser<'i, '_>,
    parts: &mut Vec<Part<'i>>,
) -> Result<(), ParseError<'i, ()>> {
    while !p.is_exhausted() {
        if p.try_parse(Parser::expect_semicolon).is_ok() {
            continue;
        }
        let name = p.expect_ident_cloned()?;
        p.expect_colon()?;
        let start = p.position();
        p.parse_until_before(Delimiter::Semicolon | Delimiter::Bang, |value| {
            value.expect_no_error_token()?;
            Ok(())
        })?;
        // A custom property's value is an arbitrary token stream, even
        // when it happens to look like a color or a dimension.
        let custom = name.starts_with("--");
        let raw = p.slice_from(start).trim_ascii();
        if !custom && raw.is_empty() {
            return Err(p.new_custom_error(()));
        }
        // Strict mode still accepts generic token streams for unknown
        // properties and values that fail a property's grammar. Reprinting
        // such a value can change its validity (e.g. z-index:1.0 to 1).
        let opaque = matches!(
            Property::parse_string(
                PropertyId::from(name.as_ref()),
                raw,
                ParserOptions::default()
            ),
            Ok(Property::Unparsed(_) | Property::Custom(_)) | Err(_)
        );
        let value = opaque.then_some(raw);
        let important = p.try_parse(parse_important).is_ok();
        if !p.is_exhausted() {
            p.expect_semicolon()?;
        }
        parts.push(Part::Declaration(
            if custom {
                name.to_string()
            } else {
                name.to_ascii_lowercase()
            },
            important,
            value,
        ));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{clean_declarations, clean_stylesheet, ProfileSet};

    #[test]
    fn recognizes_reprints_without_changing_the_cleaner() {
        let profiles = ProfileSet::parse(include_bytes!("../profiles.json")).unwrap();
        for source in [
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
            let clean =
                clean_declarations(input, profiles.default_declarations().unwrap()).unwrap();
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
            b"color:red; color:;",
            b"--X: #000000;",
            b"color:red!important;display:block",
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
}
