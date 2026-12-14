// src/css-cleaner/src/lib.rs
//
// Stylesheet and declaration list parsing and cleaning for dw-css-cleaner. The
// resolving of a fetched stylesheet's URLs is in resolve.rs. No I/O.
//
// Authors:
//      Mark Smith <mark@dreamwidth.org>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself. For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

pub mod compare;
mod empty;
mod filter;
mod profile;
mod resolve;
mod urls;

use std::borrow::Cow;
use std::fmt;
use std::sync::Arc;

use lightningcss::printer::PrinterOptions;
use lightningcss::stylesheet::{ParserOptions, StyleAttribute, StyleSheet};
use lightningcss::targets::{Features, Targets};

pub use profile::{is_profile_name, AtRule, Profile, ProfileError, ProfileSet, ENGINE_REVISION};
pub use resolve::resolve_urls;

/// The input grammar determines the parser and default profile.
#[derive(Clone, Copy)]
pub enum Kind {
    Stylesheet,
    Declarations,
}

impl Kind {
    /// Cleans `source` with [`clean_stylesheet`] or [`clean_declarations`].
    pub fn clean(self, source: &[u8], profile: &Profile) -> Result<String, CleanError> {
        match self {
            Kind::Stylesheet => clean_stylesheet(source, profile),
            Kind::Declarations => clean_declarations(source, profile),
        }
    }

    /// The profile used where a request names none. A set always has one for
    /// stylesheets, but need not have one for declaration lists.
    pub fn default_profile(self, profiles: &ProfileSet) -> Option<&Arc<Profile>> {
        match self {
            Kind::Stylesheet => Some(profiles.default_stylesheet()),
            Kind::Declarations => profiles.default_declarations(),
        }
    }
}

#[derive(Debug)]
pub enum CleanError {
    Parse(String),
    Serialize(String),
}

impl fmt::Display for CleanError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            CleanError::Parse(why) => write!(f, "could not parse CSS: {why}"),
            CleanError::Serialize(why) => write!(f, "could not serialize CSS: {why}"),
        }
    }
}

impl std::error::Error for CleanError {}

/// Cleans a whole stylesheet by one profile's rules. Malformed UTF-8 is replaced
/// and a leading BOM is dropped. Invalid rules and declarations are skipped by
/// parser recovery, and ordinary declarations with no value are removed. An
/// empty string is a successful result: nothing in the input was kept. The
/// result cannot end an HTML `<style>` element which holds it.
pub fn clean_stylesheet(source: &[u8], profile: &Profile) -> Result<String, CleanError> {
    let decoded = decode(source);
    let text = empty::drop_from_stylesheet(&decoded);
    let mut sheet =
        StyleSheet::parse(&text, parser_options()).map_err(|e| CleanError::Parse(e.to_string()))?;

    filter::rules(&mut sheet.rules.0, profile);

    let output = sheet
        .to_css(output_options())
        .map_err(|e| CleanError::Serialize(e.to_string()))?;

    // The printer ends even an empty stylesheet with a newline.
    if output.code.trim().is_empty() {
        return Ok(String::new());
    }
    Ok(escape_style_end_tags(output.code))
}

/// HTML ends a `<style>` element at `</style`, in any case, before whitespace,
/// `/` or `>`, even inside a CSS string or comment. `<\/style` does not, and CSS
/// reads `\/` as `/` in strings and URLs.
fn escape_style_end_tags(css: String) -> String {
    let mut output = String::new();
    let mut copied = 0;
    for (at, _) in css.match_indices("</") {
        let name = &css.as_bytes()[at + 2..];
        let ends_style = name
            .get(..5)
            .is_some_and(|name| name.eq_ignore_ascii_case(b"style"))
            && matches!(
                name.get(5),
                None | Some(b'\t' | b'\n' | b'\x0c' | b'\r' | b' ' | b'/' | b'>')
            );
        if ends_style {
            output.push_str(&css[copied..=at]);
            output.push('\\');
            copied = at + 1;
        }
    }
    if copied == 0 {
        return css;
    }
    output.push_str(&css[copied..]);
    output
}

/// Cleans a declaration list, such as the value of a `style` attribute, by one
/// profile's property and URL rules. Decoding, recovery and an empty result are
/// as for a stylesheet. Rules and at-rules do not belong in the list and are
/// skipped.
pub fn clean_declarations(source: &[u8], profile: &Profile) -> Result<String, CleanError> {
    let decoded = decode(source);
    let text = empty::drop_from_declarations(&decoded);
    let mut attribute = StyleAttribute::parse(&text, parser_options())
        .map_err(|e| CleanError::Parse(e.to_string()))?;

    filter::declarations(&mut attribute.declarations, profile);

    let output = attribute
        .to_css(output_options())
        .map_err(|e| CleanError::Serialize(e.to_string()))?;
    Ok(output.code)
}

/// Replaces malformed UTF-8 and drops a leading BOM.
fn decode(source: &[u8]) -> Cow<'_, str> {
    String::from_utf8_lossy(source.strip_prefix(b"\xef\xbb\xbf").unwrap_or(source))
}

fn parser_options<'i>() -> ParserOptions<'i> {
    ParserOptions {
        error_recovery: true,
        ..ParserOptions::default()
    }
}

/// Without these the printer prefers the newest syntax, for example writing
/// `min-width: 40em` as `width >= 40em`, which many supported browsers cannot
/// read. They name no browser targets, so nothing is prefixed.
fn output_options() -> PrinterOptions<'static> {
    PrinterOptions {
        targets: Targets {
            include: Features::MediaRangeSyntax
                | Features::MediaIntervalSyntax
                | Features::HexAlphaColors
                | Features::SpaceSeparatedColorNotation
                | Features::DoublePositionGradients,
            ..Targets::default()
        },
        ..PrinterOptions::default()
    }
}
