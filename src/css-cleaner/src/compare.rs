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

use cssparser::{parse_important, CowRcStr, Delimiter, ParseError, Parser, ParserInput, Token};
use lightningcss::properties::{Property, PropertyId};
use lightningcss::stylesheet::{ParserOptions, StyleAttribute, StyleSheet};
use lightningcss::traits::Parse;
use lightningcss::values::color::CssColor;

use crate::{empty, output_options};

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
    // The cleaner removes an ordinary declaration with no value, as a browser
    // ignores it, so the control does too. The checks above need the source as
    // it was written.
    let text = match kind {
        Kind::Declarations => empty::drop_from_declarations(text),
        Kind::Stylesheet => empty::drop_from_stylesheet(text),
    };
    let text = text.as_ref();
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
    let same = structure(kind, text)? == structure(kind, &css)?;
    same.then_some(css)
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
// independently, keeping duplicate declarations, priorities and order. The
// print moves a block's `!important` declarations after its normal ones, so
// order is only compared between declarations of the same priority.
#[derive(PartialEq)]
enum Part<'a> {
    Rule(Vec<Atom<'a>>),
    Declaration(String, bool, Option<Vec<Atom<'a>>>),
    End,
}

/// One piece of a selector, prelude or value, without the spellings which the
/// print is allowed to change.
#[derive(Debug, PartialEq)]
enum Atom<'a> {
    Token(&'a str),
    Space,
    String(CowRcStr<'a>),
    Url(CowRcStr<'a>),
    Color(u8, u8, u8),
    /// A number's sign, its digits without leading zeros, its fraction, if it
    /// has one, without trailing zeros, and its unit or `%`.
    Number(&'a str, &'a str, Option<&'a str>, &'a str),
    /// An `@font-face` family name which may be quoted or not.
    Family(String),
    Range(u32, u32),
    BlockEnd,
}

/// What a piece of CSS is, which decides what may change in it.
#[derive(Clone, Copy, PartialEq)]
enum Syntax {
    Value,
    Property,
    /// A value in which a hex color, color name or `rgb()` is a color.
    Color,
    /// `scrollbar-color`, whose translucent colors may be respelled.
    ScrollbarColor,
    /// The top level of a custom property's value, where whitespace and
    /// comments are kept as written.
    Custom,
    /// Inside a block of such a value, where only a string's quotes may change.
    CustomBlock,
    Selector,
    Attribute,
    FontSource,
    Media,
}

impl Syntax {
    /// The syntax of a declaration's value. The print shortens colors in any
    /// token stream, but only these properties are known to read them as colors.
    fn of_property(name: &str) -> Self {
        match name {
            "color"
            | "background"
            | "background-color"
            | "background-image"
            | "border"
            | "border-color"
            | "border-top"
            | "border-right"
            | "border-bottom"
            | "border-left"
            | "border-top-color"
            | "border-right-color"
            | "border-bottom-color"
            | "border-left-color"
            | "outline"
            | "outline-color"
            | "box-shadow"
            | "-moz-box-shadow"
            | "-webkit-box-shadow"
            | "text-shadow"
            | "text-decoration"
            | "text-decoration-color"
            | "-webkit-text-fill-color"
            | "-webkit-text-stroke-color"
            | "rule"
            | "column-rule"
            | "column-rule-color"
            | "caret-color"
            | "fill"
            | "stroke" => Self::Color,
            "scrollbar-color" => Self::ScrollbarColor,
            "unicode-range" => Self::Value,
            _ => Self::Property,
        }
    }

    /// The syntax inside a block, which a function's name may open.
    fn inside(self, function: Option<&str>) -> Self {
        match (self, function) {
            (Self::Color, Some(name)) => {
                let name = name.to_ascii_lowercase();
                let colors = matches!(
                    name.as_str(),
                    "var"
                        | "linear-gradient"
                        | "radial-gradient"
                        | "conic-gradient"
                        | "repeating-linear-gradient"
                        | "repeating-radial-gradient"
                        | "repeating-conic-gradient"
                );
                if colors {
                    Self::Color
                } else {
                    Self::Value
                }
            }
            (Self::Media, None) => Self::Media,
            (Self::Custom | Self::CustomBlock, _) => Self::CustomBlock,
            _ => Self::Value,
        }
    }

    /// Whether whitespace on either side of this token means nothing.
    fn absorbs_space(self, token: &str) -> bool {
        match token {
            "," => true,
            ">" | "+" | "~" => self == Self::Selector,
            ":" => self == Self::Media,
            _ => false,
        }
    }
}

/// Splits text into atoms. Strings and URLs are kept by value, so their quotes
/// and escapes may differ, and whitespace which cannot separate anything is
/// dropped. Numbers, names and comments stay as they are written. A custom
/// property's value keeps its whitespace and, but for plain ones, its URLs.
fn atoms(text: &str, syntax: Syntax) -> Option<Vec<Atom<'_>>> {
    let mut input = ParserInput::new(text);
    let mut atoms = vec![];
    collect(&mut Parser::new(&mut input), syntax, &mut atoms).ok()?;
    Some(atoms)
}

fn collect<'i>(
    p: &mut Parser<'i, '_>,
    syntax: Syntax,
    atoms: &mut Vec<Atom<'i>>,
) -> Result<(), ParseError<'i, ()>> {
    let first = atoms.len();
    let mut space = false;
    let custom = matches!(syntax, Syntax::Custom | Syntax::CustomBlock);
    loop {
        let start = p.position();
        let Ok(token) = p.next_including_whitespace_and_comments().cloned() else {
            return Ok(());
        };
        let raw = p.slice_from(start);
        if matches!(token, Token::WhiteSpace(_)) {
            if custom {
                atoms.push(Atom::Token(raw));
            } else {
                space = true;
            }
            continue;
        }
        // Whitespace at the start or end of a block is never pushed.
        if space
            && atoms.len() > first
            && !(syntax == Syntax::Media
                && raw == "("
                && matches!(&atoms[first..], [Atom::Token("@media")]))
            && !syntax.absorbs_space(raw)
            && !matches!(atoms.last(), Some(Atom::Token(last)) if syntax.absorbs_space(last))
        {
            atoms.push(Atom::Space);
        }
        space = false;
        match token {
            // A top-level dimension can lose a zero fraction. Preserve
            // numbers inside functions (including variable fallbacks).
            Token::Dimension { .. } | Token::Percentage { .. } | Token::Number { .. }
                if first == 0
                    && matches!(
                        syntax,
                        Syntax::Property | Syntax::Color | Syntax::ScrollbarColor
                    ) =>
            {
                atoms.push(number(raw).unwrap_or(Atom::Token(raw)))
            }
            Token::Ident(word)
                if syntax == Syntax::Attribute
                    && matches!(
                        atoms.last(),
                        Some(Atom::Token("=" | "*=" | "$=" | "^=" | "~=" | "|="))
                    ) =>
            {
                atoms.push(Atom::String(word))
            }
            Token::QuotedString(string) => atoms.push(Atom::String(string)),
            Token::UnquotedUrl(url) if custom => {
                let written = raw
                    .strip_prefix("url(")
                    .and_then(|rest| rest.strip_suffix(')'));
                let plain = syntax == Syntax::Custom && written == Some(&url) && plain_target(&url);
                atoms.push(if plain {
                    Atom::Url(url)
                } else {
                    Atom::Token(raw)
                });
            }
            Token::UnquotedUrl(url) => atoms.push(Atom::Url(url)),
            Token::Function(name) => {
                let url = if !custom && name.eq_ignore_ascii_case("url") {
                    p.try_parse(|p| p.parse_nested_block(quoted_url)).ok()
                } else if syntax == Syntax::Custom && raw == "url(" {
                    p.try_parse(|p| p.parse_nested_block(plain_quoted_url)).ok()
                } else {
                    None
                };
                if let Some(url) = url {
                    atoms.push(Atom::Url(url));
                    continue;
                }
                if matches!(syntax, Syntax::Custom | Syntax::ScrollbarColor) && raw == "rgba(" {
                    let arguments = p.try_parse(|p| p.parse_nested_block(comma_rgba));
                    if let Ok(arguments) = arguments {
                        atoms.push(Atom::Token(raw));
                        atoms.extend(arguments);
                        atoms.push(Atom::BlockEnd);
                        continue;
                    }
                }
                if syntax == Syntax::Color
                    && (name.eq_ignore_ascii_case("rgb") || name.eq_ignore_ascii_case("rgba"))
                {
                    let color = p.try_parse(|p| p.parse_nested_block(opaque_rgb));
                    if let Ok(color) = color {
                        atoms.push(color);
                        continue;
                    }
                }
                let index = atoms.len();
                atoms.push(Atom::Token(raw));
                p.parse_nested_block(|block| collect(block, syntax.inside(Some(&name)), atoms))?;
                // In relative rgb(), only the final opacity may lose decimal
                // zeros. Keep the source color and channel expressions intact.
                if syntax == Syntax::Custom && raw == "rgb(" {
                    if let [Atom::Token("from"), .., Atom::Token("/"), alpha] =
                        &mut atoms[index + 1..]
                    {
                        if let Atom::Token(text) = alpha {
                            if let Some(decimal @ Atom::Number("", _, _, "")) = number(text) {
                                *alpha = decimal;
                            }
                        }
                    }
                }
                if syntax == Syntax::Selector
                    && raw == "nth-child("
                    && index > first
                    && atoms[index - 1] == Atom::Token(":")
                    && atoms[index + 1..] == [Atom::Token("1")]
                {
                    atoms.truncate(index);
                    atoms.push(Atom::Token("first-child"));
                    continue;
                }
                if syntax == Syntax::FontSource && raw == "local(" {
                    if let Some(name) = family_name(&atoms[index + 1..]) {
                        atoms.truncate(index + 1);
                        atoms.push(Atom::Family(name));
                    }
                }
                atoms.push(Atom::BlockEnd);
            }
            Token::ParenthesisBlock | Token::SquareBracketBlock | Token::CurlyBracketBlock => {
                atoms.push(Atom::Token(raw));
                let inner = if syntax == Syntax::Selector && raw == "[" {
                    Syntax::Attribute
                } else {
                    syntax.inside(None)
                };
                p.parse_nested_block(|block| collect(block, inner, atoms))?;
                atoms.push(Atom::BlockEnd);
            }
            Token::Hash(_) | Token::IDHash(_) | Token::Ident(_) if syntax == Syntax::Color => {
                atoms.push(opaque_color(raw));
            }
            // Case and length only: a name or an alpha digit stays different.
            Token::Hash(digits) | Token::IDHash(digits)
                if syntax == Syntax::Custom
                    && matches!(digits.len(), 3 | 6)
                    && raw.strip_prefix('#') == Some(&digits) =>
            {
                atoms.push(opaque_color(raw));
            }
            Token::Ident(_) if syntax == Syntax::Selector => {
                // These four may be written with one colon or two.
                let legacy = ["before", "after", "first-line", "first-letter"]
                    .iter()
                    .any(|name| raw.eq_ignore_ascii_case(name));
                let colons = [Atom::Token(":"), Atom::Token(":")];
                if legacy && atoms[first..].ends_with(&colons) {
                    atoms.pop();
                }
                // `*:before` is `:before`. Only a `*` which starts a member of
                // the selector list has no namespace or combinator before it.
                if (raw.eq_ignore_ascii_case("before") || raw.eq_ignore_ascii_case("after"))
                    && atoms[first..].ends_with(&[Atom::Token("*"), Atom::Token(":")])
                {
                    let star = atoms.len() - 2;
                    if matches!(atoms[first..star].last(), None | Some(Atom::Token(","))) {
                        atoms.remove(star);
                    }
                }
                atoms.push(Atom::Token(raw));
            }
            _ => atoms.push(Atom::Token(raw)),
        }
    }
}

/// The whole of a `url()` block which holds only a string.
fn quoted_url<'i>(p: &mut Parser<'i, '_>) -> Result<CowRcStr<'i>, ParseError<'i, ()>> {
    Ok(p.expect_string()?.clone())
}

/// The whole of a `url()` block which holds only a plain target in quotes, with
/// no spaces, escapes or modifiers.
fn plain_quoted_url<'i>(p: &mut Parser<'i, '_>) -> Result<CowRcStr<'i>, ParseError<'i, ()>> {
    let start = p.position();
    let Token::QuotedString(url) = p.next_including_whitespace_and_comments()?.clone() else {
        return Err(p.new_custom_error(()));
    };
    let written = p
        .slice_from(start)
        .strip_prefix(['"', '\''])
        .and_then(|rest| rest.strip_suffix(['"', '\'']));
    let alone = p.next_including_whitespace_and_comments().is_err();
    if alone && written == Some(&url) && plain_target(&url) {
        Ok(url)
    } else {
        Err(p.new_custom_error(()))
    }
}

/// Whether a URL reads the same with or without quotes.
fn plain_target(url: &str) -> bool {
    !url.contains(|c: char| {
        c.is_whitespace() || c.is_control() || matches!(c, '(' | ')' | '"' | '\'' | '\\')
    })
}

/// The arguments of an `rgba()` block written as three integers and a decimal
/// alpha with commas between them. Only the spaces around the commas and the
/// zeros of the alpha are left out; the channels are kept as written.
fn comma_rgba<'i>(p: &mut Parser<'i, '_>) -> Result<[Atom<'i>; 4], ParseError<'i, ()>> {
    fn arguments(text: &str) -> Option<[Atom<'_>; 4]> {
        let space = [' ', '\t', '\n', '\r', '\x0c'];
        if text.starts_with(space) || text.ends_with(space) {
            return None;
        }
        let mut parts = text.split(',').map(|part| part.trim_matches(space));
        let mut channel = || {
            parts
                .next()
                .filter(|part| !part.is_empty() && part.bytes().all(|b| b.is_ascii_digit()))
                .map(Atom::Token)
        };
        let (red, green, blue) = (channel()?, channel()?, channel()?);
        let alpha = number(parts.next()?)?;
        let decimal = matches!(alpha, Atom::Number("", _, _, ""));
        (decimal && parts.next().is_none()).then_some([red, green, blue, alpha])
    }
    let start = p.position();
    while p.next_including_whitespace_and_comments().is_ok() {}
    arguments(p.slice_from(start)).ok_or_else(|| p.new_custom_error(()))
}

/// A color name or hex color without alpha, by its channels.
fn opaque_color(token: &str) -> Atom<'_> {
    match CssColor::parse_string(token) {
        Ok(CssColor::RGBA(c)) if c.alpha == 255 => Atom::Color(c.red, c.green, c.blue),
        _ => Atom::Token(token),
    }
}

/// An `rgb()` block which converts to hex without rounding: three integers and
/// no alpha.
fn opaque_rgb<'i>(p: &mut Parser<'i, '_>) -> Result<Atom<'i>, ParseError<'i, ()>> {
    fn channel<'i>(p: &mut Parser<'i, '_>) -> Result<u8, ParseError<'i, ()>> {
        let value = p.expect_integer()?;
        u8::try_from(value).map_err(|_| p.new_custom_error(()))
    }
    let red = channel(p)?;
    let commas = p.try_parse(Parser::expect_comma).is_ok();
    let green = channel(p)?;
    if commas {
        p.expect_comma()?;
    }
    let blue = channel(p)?;
    Ok(Atom::Color(red, green, blue))
}

/// The parts of a number, percentage or dimension which the print's zeros
/// cannot change. A unitless `1.0` is not an integer where `1` is. A number
/// with an exponent is left as written.
fn number(token: &str) -> Option<Atom<'_>> {
    fn digits(text: &str) -> (&str, &str) {
        let end = text.find(|c: char| !c.is_ascii_digit());
        text.split_at(end.unwrap_or(text.len()))
    }
    let (sign, unsigned) = token.split_at(usize::from(token.starts_with(['+', '-'])));
    let (whole, rest) = digits(unsigned);
    let (fraction, unit) = match rest.strip_prefix('.').map(digits) {
        Some((fraction, unit)) if !fraction.is_empty() => (Some(fraction), unit),
        _ => (None, rest),
    };
    let exponent = unit.strip_prefix(['e', 'E']).is_some_and(|power| {
        let power = power.strip_prefix(['+', '-']).unwrap_or(power);
        power.starts_with(|c: char| c.is_ascii_digit())
    });
    if (whole.is_empty() && fraction.is_none()) || exponent {
        return None;
    }
    Some(Atom::Number(
        sign,
        whole.trim_start_matches('0'),
        fraction
            .map(|digits| digits.trim_end_matches('0'))
            .filter(|digits| !digits.is_empty() || unit.is_empty()),
        unit,
    ))
}

/// The `format()` keywords, which may also be written as strings.
const FONT_FORMATS: [&str; 7] = [
    "collection",
    "embedded-opentype",
    "opentype",
    "svg",
    "truetype",
    "woff",
    "woff2",
];

/// Allows the quotes which the print adds to or removes from `@font-face`
/// descriptors. Their numbers are kept as written.
fn fold_descriptor(descriptor: &str, value: &mut Vec<Atom<'_>>) {
    match descriptor {
        "font-family" => {
            if let Some(name) = family_name(value) {
                *value = vec![Atom::Family(name)];
            }
        }
        "src" => {
            for end in 2..value.len() {
                let [Atom::Token(function), hint, Atom::BlockEnd] = &value[end - 2..=end] else {
                    continue;
                };
                if !function.eq_ignore_ascii_case("format(") {
                    continue;
                }
                let hint = match hint {
                    Atom::Token(word) => word,
                    Atom::String(string) => string.as_ref(),
                    _ => continue,
                };
                if let Some(format) = FONT_FORMATS.iter().find(|format| **format == hint) {
                    value[end - 1] = Atom::Token(format);
                }
            }
        }
        _ => {}
    }
}

/// A family name which means the same quoted or not: plain identifiers, one
/// space apart, which are neither a CSS-wide keyword nor a generic family.
fn family_name(value: &[Atom<'_>]) -> Option<String> {
    let name = match value {
        [Atom::String(name)] => name.to_string(),
        _ => value
            .iter()
            .map(|atom| match atom {
                Atom::Token(word) => Some(*word),
                Atom::Space => Some(" "),
                _ => None,
            })
            .collect::<Option<String>>()?,
    };
    let is_one_of =
        |word: &str, keywords: &[&str]| keywords.iter().any(|k| word.eq_ignore_ascii_case(k));
    let plain = name.split(' ').all(|word| {
        word.starts_with(|c: char| c.is_ascii_alphabetic())
            && word
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
            && !is_one_of(
                word,
                &[
                    "default",
                    "inherit",
                    "initial",
                    "revert",
                    "revert-layer",
                    "unset",
                ],
            )
    });
    let generic = is_one_of(
        &name,
        &[
            "cursive",
            "emoji",
            "fangsong",
            "fantasy",
            "math",
            "monospace",
            "sans-serif",
            "serif",
            "system-ui",
            "ui-monospace",
            "ui-rounded",
            "ui-sans-serif",
            "ui-serif",
        ],
    );
    (plain && !generic).then_some(name)
}

fn structure(kind: Kind, text: &str) -> Option<Vec<Part<'_>>> {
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{clean_declarations, clean_stylesheet, ProfileSet};

    #[test]
    fn recognizes_reprints_without_changing_the_cleaner() {
        let profiles = ProfileSet::parse(include_bytes!("../profiles.json")).unwrap();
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
        let profiles = ProfileSet::parse(include_bytes!("../profiles.json")).unwrap();
        let input = source.as_bytes();
        let clean = match kind {
            Kind::Stylesheet => clean_stylesheet(input, profiles.default_stylesheet()),
            Kind::Declarations => {
                clean_declarations(input, profiles.default_declarations().unwrap())
            }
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
        let profiles = ProfileSet::parse(include_bytes!("../profiles.json")).unwrap();
        for source in [
            "margin:1px!important;display:block;margin:2px!important",
            "margin:1px;display:block!important;margin:2px",
        ] {
            let input = source.as_bytes();
            let clean =
                clean_declarations(input, profiles.default_declarations().unwrap()).unwrap();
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
}
