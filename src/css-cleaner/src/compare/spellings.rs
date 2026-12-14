// src/css-cleaner/src/compare/spellings.rs
//
// Single URLs, colors, numbers and font names, reduced to what they mean where
// the print may spell them another way.
//
// Authors:
//      Mark Smith <mark@dreamwidth.org>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself. For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

use cssparser::{CowRcStr, ParseError, Parser, Token};
use lightningcss::traits::Parse;
use lightningcss::values::color::CssColor;

use super::tokens::Atom;

/// The whole of a `url()` block which holds only a string.
pub(super) fn quoted_url<'i>(p: &mut Parser<'i, '_>) -> Result<CowRcStr<'i>, ParseError<'i, ()>> {
    Ok(p.expect_string()?.clone())
}

/// The whole of a `url()` block which holds only a plain target in quotes, with
/// no spaces, escapes or modifiers.
pub(super) fn plain_quoted_url<'i>(
    p: &mut Parser<'i, '_>,
) -> Result<CowRcStr<'i>, ParseError<'i, ()>> {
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
pub(super) fn plain_target(url: &str) -> bool {
    !url.contains(|c: char| {
        c.is_whitespace() || c.is_control() || matches!(c, '(' | ')' | '"' | '\'' | '\\')
    })
}

/// The arguments of an `rgba()` block written as three integers and a decimal
/// alpha with commas between them. Only the spaces around the commas and the
/// zeros of the alpha are left out; the channels are kept as written.
pub(super) fn comma_rgba<'i>(p: &mut Parser<'i, '_>) -> Result<[Atom<'i>; 4], ParseError<'i, ()>> {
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
pub(super) fn opaque_color(token: &str) -> Atom<'_> {
    match CssColor::parse_string(token) {
        Ok(CssColor::RGBA(c)) if c.alpha == 255 => Atom::Color(c.red, c.green, c.blue),
        _ => Atom::Token(token),
    }
}

/// An `rgb()` block which converts to hex without rounding: three integers and
/// no alpha.
pub(super) fn opaque_rgb<'i>(p: &mut Parser<'i, '_>) -> Result<Atom<'i>, ParseError<'i, ()>> {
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
pub(super) fn number(token: &str) -> Option<Atom<'_>> {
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
pub(super) fn fold_descriptor(descriptor: &str, value: &mut Vec<Atom<'_>>) {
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
pub(super) fn family_name(value: &[Atom<'_>]) -> Option<String> {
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
