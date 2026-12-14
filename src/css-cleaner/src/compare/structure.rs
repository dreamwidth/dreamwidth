// src/css-cleaner/src/compare/structure.rs
//
// The rules and declarations of a stylesheet or declaration list, in a form
// which a source and its print can be compared in.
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
use lightningcss::stylesheet::ParserOptions;

use super::spellings::fold_descriptor;
use super::tokens::{atoms, Atom, Syntax};
use super::Kind;

// Even strict parsing can silently discard parts of a forgiving selector,
// descriptors or whole rules. Check the source against the unfiltered print
// independently, keeping duplicate declarations, priorities and order. The
// print moves a block's `!important` declarations after its normal ones, so
// order is only compared between declarations of the same priority.
#[derive(PartialEq)]
pub(super) enum Part<'a> {
    Rule(Vec<Atom<'a>>),
    Declaration(String, bool, Option<Vec<Atom<'a>>>),
    End,
}

pub(super) fn structure(kind: Kind, text: &str) -> Option<Vec<Part<'_>>> {
    let mut input = ParserInput::new(text);
    let mut parser = Parser::new(&mut input);
    let mut parts = vec![];
    match kind {
        Kind::Stylesheet => rules(&mut parser, true, &mut parts),
        Kind::Declarations => declarations(&mut parser, false, &mut parts),
    }
    .ok()?;
    Some(parts)
}

#[derive(Clone, Copy)]
enum Block {
    Style,
    Media,
    FontFace,
}

fn rules<'i>(
    p: &mut Parser<'i, '_>,
    top_level: bool,
    parts: &mut Vec<Part<'i>>,
) -> Result<(), ParseError<'i, ()>> {
    while !p.is_exhausted() {
        // HTML comment delimiters mean nothing between a stylesheet's own rules.
        let delimiter = |p: &mut Parser<'i, '_>| match p.next() {
            Ok(Token::CDO | Token::CDC) => Ok(()),
            _ => Err(()),
        };
        if top_level && p.try_parse(delimiter).is_ok() {
            continue;
        }
        // Comments before a rule are not part of its prelude.
        p.skip_whitespace();
        let start = p.position();
        let block = p.parse_until_before(Delimiter::CurlyBracketBlock, |prelude| {
            let block = match prelude.next()? {
                Token::AtKeyword(name) if name.eq_ignore_ascii_case("media") => Block::Media,
                Token::AtKeyword(name) if name.eq_ignore_ascii_case("font-face") => {
                    // Its prelude is empty.
                    prelude.expect_exhausted()?;
                    Block::FontFace
                }
                Token::AtKeyword(_) => return Err(prelude.new_custom_error(())),
                _ => Block::Style,
            };
            prelude.expect_no_error_token()?;
            Ok(block)
        })?;
        let syntax = match block {
            Block::Style => Syntax::Selector,
            Block::Media => Syntax::Media,
            Block::FontFace => Syntax::Value,
        };
        let prelude = atoms(p.slice_from(start), syntax).ok_or_else(|| p.new_custom_error(()))?;
        parts.push(Part::Rule(prelude));
        p.expect_curly_bracket_block()?;
        p.parse_nested_block(|body| match block {
            Block::Style => declarations(body, false, parts),
            Block::Media => rules(body, false, parts),
            Block::FontFace => declarations(body, true, parts),
        })?;
        parts.push(Part::End);
    }
    Ok(())
}

fn declarations<'i>(
    p: &mut Parser<'i, '_>,
    descriptors: bool,
    parts: &mut Vec<Part<'i>>,
) -> Result<(), ParseError<'i, ()>> {
    let first = parts.len();
    while !p.is_exhausted() {
        if p.try_parse(Parser::expect_semicolon).is_ok() {
            continue;
        }
        let name = p.expect_ident_cloned()?;
        p.expect_colon()?;
        // A custom property's value is an arbitrary token stream, even
        // when it happens to look like a color or a dimension, so little of
        // it may be respelled.
        let custom = name.starts_with("--");
        let start = p.position();
        p.parse_until_before(Delimiter::Semicolon | Delimiter::Bang, |value| {
            // Comments are not a value.
            if !custom && value.is_exhausted() {
                return Err(value.new_custom_error(()));
            }
            value.expect_no_error_token()?;
            Ok(())
        })?;
        let raw = p.slice_from(start);
        let name = if custom {
            name.to_string()
        } else {
            name.to_ascii_lowercase()
        };
        // Strict mode still accepts generic token streams for unknown
        // properties and values that fail a property's grammar. Reprinting
        // such a value can change its validity (e.g. z-index:1.0 to 1).
        // Descriptors are not properties, so their types do not apply.
        let opaque = descriptors
            || matches!(
                Property::parse_string(
                    PropertyId::from(name.as_str()),
                    raw.trim_ascii(),
                    ParserOptions::default()
                ),
                Ok(Property::Unparsed(_) | Property::Custom(_)) | Err(_)
            );
        let value = if custom {
            let value = atoms(raw.trim_ascii(), Syntax::Custom);
            Some(value.ok_or_else(|| p.new_custom_error(()))?)
        } else if descriptors && name == "unicode-range" {
            // Compare each interval in order, including wildcard spellings.
            let mut input = ParserInput::new(raw);
            Some(Parser::new(&mut input).parse_comma_separated(|value| {
                let range = cssparser::UnicodeRange::parse(value)?;
                Ok(Atom::Range(range.start, range.end))
            })?)
        } else if opaque {
            let syntax = if descriptors && name == "src" {
                Syntax::FontSource
            } else if descriptors {
                Syntax::Value
            } else {
                Syntax::of_property(&name)
            };
            let mut value = atoms(raw, syntax).ok_or_else(|| p.new_custom_error(()))?;
            if descriptors {
                fold_descriptor(&name, &mut value);
            }
            Some(value)
        } else {
            None
        };
        let important = p.try_parse(parse_important).is_ok();
        // A descriptor cannot have a priority.
        if important && descriptors {
            return Err(p.new_custom_error(()));
        }
        if !p.is_exhausted() {
            p.expect_semicolon()?;
        }
        parts.push(Part::Declaration(name, important, value));
    }
    // A stable sort, so each priority keeps its own order and duplicates.
    parts[first..].sort_by_key(|part| matches!(part, Part::Declaration(_, true, _)));
    Ok(())
}
