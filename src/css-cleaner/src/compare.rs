// src/css-cleaner/src/compare.rs
//
// Shadow comparisons for stylesheets and declaration lists. The control is the
// source as Lightning CSS reprints it, with no policy applied, and only when
// the reprint can be shown to have kept the meaning.
//
// Authors:
//      Mark Smith <mark@dreamwidth.org>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself. For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

mod spellings;
mod structure;
#[cfg(test)]
mod tests;
mod tokens;

use cssparser::{Parser, ParserInput, Token};
use lightningcss::stylesheet::{ParserOptions, StyleAttribute, StyleSheet};

use self::structure::structure;
pub use crate::Kind;
use crate::{empty, output_options};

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

/// The control for a source, or nothing if there is none to trust.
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
    let css = reprint(kind, text)?;
    let same = structure(kind, text)? == structure(kind, &css)?;
    same.then_some(css)
}

/// The text as the printer writes it, with strict parsing and nothing filtered.
fn reprint(kind: Kind, text: &str) -> Option<String> {
    let options = ParserOptions {
        error_recovery: false,
        ..Default::default()
    };
    match kind {
        Kind::Declarations => {
            let attribute = StyleAttribute::parse(text, options).ok()?;
            Some(attribute.to_css(output_options()).ok()?.code)
        }
        Kind::Stylesheet => {
            let sheet = StyleSheet::parse(text, options).ok()?;
            let output = sheet.to_css(output_options()).ok()?.code;
            // The printer ends even an empty stylesheet with a newline.
            if output.trim().is_empty() {
                Some(String::new())
            } else {
                Some(output)
            }
        }
    }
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
