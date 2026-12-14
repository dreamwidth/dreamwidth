// src/css-cleaner/src/compare/tokens.rs
//
// The tokens of one selector, prelude or value as atoms, which leave out the
// spellings the print is allowed to change.
//
// Authors:
//      Mark Smith <mark@dreamwidth.org>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself. For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

use cssparser::{CowRcStr, ParseError, Parser, ParserInput, Token};

use super::spellings::{
    comma_rgba, family_name, number, opaque_color, opaque_rgb, plain_quoted_url, plain_target,
    quoted_url,
};

/// One piece of a selector, prelude or value, without the spellings which the
/// print is allowed to change.
#[derive(Debug, PartialEq)]
pub(super) enum Atom<'a> {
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
pub(super) enum Syntax {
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
    pub(super) fn of_property(name: &str) -> Self {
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

    /// Whether this is a custom property's value, at its top level or in a block.
    fn is_custom(self) -> bool {
        matches!(self, Self::Custom | Self::CustomBlock)
    }

    /// Whether whitespace before `next` separates it from what its block holds
    /// so far. Whitespace at the start or end of a block does not.
    fn separates(self, block: &[Atom<'_>], next: &str) -> bool {
        let Some(last) = block.last() else {
            return false;
        };
        let after_media =
            self == Self::Media && next == "(" && matches!(block, [Atom::Token("@media")]);
        !after_media
            && !self.absorbs_space(next)
            && !matches!(last, Atom::Token(last) if self.absorbs_space(last))
    }
}

/// Splits text into atoms. Strings and URLs are kept by value, so their quotes
/// and escapes may differ, and whitespace which cannot separate anything is
/// dropped. Numbers, names and comments stay as they are written. A custom
/// property's value keeps its whitespace and, but for plain ones, its URLs.
pub(super) fn atoms(text: &str, syntax: Syntax) -> Option<Vec<Atom<'_>>> {
    let mut input = ParserInput::new(text);
    let mut atoms = vec![];
    collect(&mut Parser::new(&mut input), syntax, &mut atoms).ok()?;
    Some(atoms)
}

/// Appends the atoms of the text, or of one block in it, to those before it. So
/// this block's own atoms start at `first`, which is zero only at the top level.
fn collect<'i>(
    p: &mut Parser<'i, '_>,
    syntax: Syntax,
    atoms: &mut Vec<Atom<'i>>,
) -> Result<(), ParseError<'i, ()>> {
    let first = atoms.len();
    let mut space = false;
    loop {
        let start = p.position();
        let Ok(token) = p.next_including_whitespace_and_comments().cloned() else {
            return Ok(());
        };
        let raw = p.slice_from(start);
        if matches!(token, Token::WhiteSpace(_)) {
            if syntax.is_custom() {
                atoms.push(Atom::Token(raw));
            } else {
                space = true;
            }
            continue;
        }
        if space && syntax.separates(&atoms[first..], raw) {
            atoms.push(Atom::Space);
        }
        space = false;
        match token {
            Token::Function(name) => function(p, name, raw, syntax, first, atoms)?,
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
            Token::Ident(_) if syntax == Syntax::Selector => {
                drop_optional_spellings(raw, first, atoms);
                atoms.push(Atom::Token(raw));
            }
            _ => atoms.push(single(token, raw, syntax, first == 0, atoms.last())),
        }
    }
}

/// The atom for a token which is neither a function nor the start of a block.
fn single<'i>(
    token: Token<'i>,
    raw: &'i str,
    syntax: Syntax,
    top_level: bool,
    previous: Option<&Atom<'i>>,
) -> Atom<'i> {
    match token {
        // A top-level dimension can lose a zero fraction. Preserve
        // numbers inside functions (including variable fallbacks).
        Token::Dimension { .. } | Token::Percentage { .. } | Token::Number { .. }
            if top_level
                && matches!(
                    syntax,
                    Syntax::Property | Syntax::Color | Syntax::ScrollbarColor
                ) =>
        {
            number(raw).unwrap_or(Atom::Token(raw))
        }
        // An attribute's value may be quoted or not.
        Token::Ident(word)
            if syntax == Syntax::Attribute
                && matches!(
                    previous,
                    Some(Atom::Token("=" | "*=" | "$=" | "^=" | "~=" | "|="))
                ) =>
        {
            Atom::String(word)
        }
        Token::QuotedString(string) => Atom::String(string),
        Token::UnquotedUrl(url) if syntax.is_custom() => {
            let written = raw
                .strip_prefix("url(")
                .and_then(|rest| rest.strip_suffix(')'));
            let plain = syntax == Syntax::Custom && written == Some(&url) && plain_target(&url);
            if plain {
                Atom::Url(url)
            } else {
                Atom::Token(raw)
            }
        }
        Token::UnquotedUrl(url) => Atom::Url(url),
        Token::Hash(_) | Token::IDHash(_) | Token::Ident(_) if syntax == Syntax::Color => {
            opaque_color(raw)
        }
        // Case and length only: a name or an alpha digit stays different.
        Token::Hash(digits) | Token::IDHash(digits)
            if syntax == Syntax::Custom
                && matches!(digits.len(), 3 | 6)
                && raw.strip_prefix('#') == Some(&digits) =>
        {
            opaque_color(raw)
        }
        _ => Atom::Token(raw),
    }
}

/// Appends a function and its block. A URL or a color may become one atom;
/// otherwise the result is the name, the atoms of the block and its end.
fn function<'i>(
    p: &mut Parser<'i, '_>,
    name: CowRcStr<'i>,
    raw: &'i str,
    syntax: Syntax,
    first: usize,
    atoms: &mut Vec<Atom<'i>>,
) -> Result<(), ParseError<'i, ()>> {
    if let Some(url) = url_function(p, &name, raw, syntax) {
        atoms.push(Atom::Url(url));
        return Ok(());
    }
    if matches!(syntax, Syntax::Custom | Syntax::ScrollbarColor) && raw == "rgba(" {
        let arguments = p.try_parse(|p| p.parse_nested_block(comma_rgba));
        if let Ok(arguments) = arguments {
            atoms.push(Atom::Token(raw));
            atoms.extend(arguments);
            atoms.push(Atom::BlockEnd);
            return Ok(());
        }
    }
    if syntax == Syntax::Color
        && (name.eq_ignore_ascii_case("rgb") || name.eq_ignore_ascii_case("rgba"))
    {
        let color = p.try_parse(|p| p.parse_nested_block(opaque_rgb));
        if let Ok(color) = color {
            atoms.push(color);
            return Ok(());
        }
    }
    let index = atoms.len();
    atoms.push(Atom::Token(raw));
    p.parse_nested_block(|block| collect(block, syntax.inside(Some(&name)), atoms))?;
    if syntax == Syntax::Custom && raw == "rgb(" {
        shorten_relative_alpha(&mut atoms[index + 1..]);
    }
    // `:nth-child(1)` is `:first-child`.
    if syntax == Syntax::Selector
        && raw == "nth-child("
        && index > first
        && atoms[index - 1] == Atom::Token(":")
        && atoms[index + 1..] == [Atom::Token("1")]
    {
        atoms.truncate(index);
        atoms.push(Atom::Token("first-child"));
        return Ok(());
    }
    // A local font's name may be quoted or not.
    if syntax == Syntax::FontSource && raw == "local(" {
        if let Some(name) = family_name(&atoms[index + 1..]) {
            atoms.truncate(index + 1);
            atoms.push(Atom::Family(name));
        }
    }
    atoms.push(Atom::BlockEnd);
    Ok(())
}

/// Reads the block of a `url()` whose quotes do not matter, giving its target.
/// Any other block is left unread.
fn url_function<'i>(
    p: &mut Parser<'i, '_>,
    name: &str,
    raw: &str,
    syntax: Syntax,
) -> Option<CowRcStr<'i>> {
    if !syntax.is_custom() && name.eq_ignore_ascii_case("url") {
        p.try_parse(|p| p.parse_nested_block(quoted_url)).ok()
    } else if syntax == Syntax::Custom && raw == "url(" {
        p.try_parse(|p| p.parse_nested_block(plain_quoted_url)).ok()
    } else {
        None
    }
}

/// In relative rgb(), only the final opacity may lose decimal zeros. Keep the
/// source color and channel expressions intact.
fn shorten_relative_alpha(arguments: &mut [Atom<'_>]) {
    if let [Atom::Token("from"), .., Atom::Token("/"), alpha] = arguments {
        if let Atom::Token(text) = alpha {
            if let Some(decimal @ Atom::Number("", _, _, "")) = number(text) {
                *alpha = decimal;
            }
        }
    }
}

/// Before a selector's `name` is appended, removes what may be written before a
/// pseudo-element or left out. `first` is where this block's atoms start.
fn drop_optional_spellings(name: &str, first: usize, atoms: &mut Vec<Atom<'_>>) {
    // These four may be written with one colon or two.
    let legacy = ["before", "after", "first-line", "first-letter"]
        .iter()
        .any(|legacy| name.eq_ignore_ascii_case(legacy));
    let colons = [Atom::Token(":"), Atom::Token(":")];
    if legacy && atoms[first..].ends_with(&colons) {
        atoms.pop();
    }
    // `*:before` is `:before`. Only a `*` which starts a member of the
    // selector list has no namespace or combinator before it.
    if (name.eq_ignore_ascii_case("before") || name.eq_ignore_ascii_case("after"))
        && atoms[first..].ends_with(&[Atom::Token("*"), Atom::Token(":")])
    {
        let star = atoms.len() - 2;
        if matches!(atoms[first..star].last(), None | Some(Atom::Token(","))) {
            atoms.remove(star);
        }
    }
}
