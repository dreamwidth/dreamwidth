// services/css-cleaner/src/lib.rs
//
// Stylesheet parsing and cleaning policy for dw-css-cleaner. No I/O.
//
// Authors:
//      Mark Smith <mark@dreamwidth.org>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself. For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

use std::fmt;

use cssparser::{ParseError, Parser, ParserInput, Token};
use lightningcss::declaration::DeclarationBlock;
use lightningcss::printer::PrinterOptions;
use lightningcss::rules::style::StyleRule;
use lightningcss::rules::CssRule;
use lightningcss::stylesheet::{ParserOptions, StyleSheet};
use lightningcss::targets::{Features, Targets};
use lightningcss::traits::ToCss;

/// Identifies the output this build produces, so callers can cache by it.
/// Change it whenever the policy or the pinned Lightning CSS version changes,
/// along with the default in `cgi-bin/DW/CSSCleaner.pm`.
pub const POLICY_REVISION: &str = "extcss-1+lightningcss-1.0.0-alpha.72";

#[derive(Debug)]
pub enum CleanError {
    Parse(String),
    Serialize(String),
}

impl fmt::Display for CleanError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            CleanError::Parse(why) => write!(f, "could not parse stylesheet: {why}"),
            CleanError::Serialize(why) => write!(f, "could not serialize stylesheet: {why}"),
        }
    }
}

impl std::error::Error for CleanError {}

/// Cleans a whole stylesheet. Malformed UTF-8 is replaced and a leading BOM is
/// dropped. Invalid rules and declarations are skipped by parser recovery. An
/// empty string is a successful result: nothing in the input was kept.
pub fn clean_stylesheet(source: &[u8]) -> Result<String, CleanError> {
    let text = String::from_utf8_lossy(source);
    let text = text.strip_prefix('\u{feff}').unwrap_or(&text);

    let options = ParserOptions {
        error_recovery: true,
        ..ParserOptions::default()
    };
    let mut sheet =
        StyleSheet::parse(text, options).map_err(|e| CleanError::Parse(e.to_string()))?;

    filter_rules(&mut sheet.rules.0);

    let output = sheet
        .to_css(output_options())
        .map_err(|e| CleanError::Serialize(e.to_string()))?;

    // The printer ends even an empty stylesheet with a newline.
    if output.code.trim().is_empty() {
        return Ok(String::new());
    }
    Ok(output.code)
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

/// The at-rule allowlist. A rule type not named here, including `@import` and
/// unrecognized at-rules, is removed.
fn filter_rules(rules: &mut Vec<CssRule<'_>>) {
    rules.retain_mut(|rule| match rule {
        CssRule::Style(style) => {
            filter_style(style);
            true
        }
        CssRule::Nesting(nesting) => {
            filter_style(&mut nesting.style);
            true
        }
        CssRule::NestedDeclarations(nested) => {
            filter_declarations(&mut nested.declarations);
            true
        }
        CssRule::Media(media) => {
            filter_rules(&mut media.rules.0);
            true
        }
        CssRule::Supports(supports) => {
            filter_rules(&mut supports.rules.0);
            true
        }
        CssRule::Container(container) => {
            filter_rules(&mut container.rules.0);
            true
        }
        CssRule::LayerBlock(layer) => {
            filter_rules(&mut layer.rules.0);
            true
        }
        CssRule::Scope(scope) => {
            filter_rules(&mut scope.rules.0);
            true
        }
        CssRule::StartingStyle(starting) => {
            filter_rules(&mut starting.rules.0);
            true
        }
        CssRule::Keyframes(keyframes) => {
            for keyframe in &mut keyframes.keyframes {
                filter_declarations(&mut keyframe.declarations);
            }
            true
        }
        CssRule::FontFace(font_face) => {
            font_face
                .properties
                .retain(|property| allowed(property.to_css_string(PrinterOptions::default())));
            true
        }
        CssRule::Page(page) => {
            filter_declarations(&mut page.declarations);
            for margin in &mut page.rules {
                filter_declarations(&mut margin.declarations);
            }
            true
        }
        CssRule::CounterStyle(counter) => {
            filter_declarations(&mut counter.declarations);
            true
        }
        // Descriptor rules are kept or removed whole.
        CssRule::FontPaletteValues(_) | CssRule::FontFeatureValues(_) | CssRule::Property(_) => {
            allowed(rule.to_css_string(PrinterOptions::default()))
        }
        // A namespace name is an identifier; nothing is loaded from it.
        CssRule::Namespace(_) | CssRule::LayerStatement(_) => true,
        _ => false,
    });
}

fn filter_style(style: &mut StyleRule<'_>) {
    filter_declarations(&mut style.declarations);
    filter_rules(&mut style.rules.0);
}

fn filter_declarations(block: &mut DeclarationBlock<'_>) {
    block
        .declarations
        .retain(|property| allowed(property.to_css_string(false, PrinterOptions::default())));
    block
        .important_declarations
        .retain(|property| allowed(property.to_css_string(true, PrinterOptions::default())));
}

/// Checks the URLs in one serialized declaration or rule. Working from the
/// serialized form treats typed values, unparsed values and custom property
/// token lists alike, and checks what the browser will actually receive.
fn allowed<E>(serialized: Result<String, E>) -> bool {
    let Ok(css) = serialized else {
        return false;
    };
    let mut input = ParserInput::new(&css);
    tokens_allowed(&mut Parser::new(&mut input), false)
}

/// `in_url_function` is set inside functions whose string arguments are URLs.
fn tokens_allowed(parser: &mut Parser<'_, '_>, in_url_function: bool) -> bool {
    while let Ok(token) = parser.next().cloned() {
        let ok = match token {
            Token::UnquotedUrl(url) => url_allowed(&url),
            Token::QuotedString(string) => !in_url_function || url_allowed(&string),
            Token::BadUrl(_) | Token::BadString(_) => false,
            Token::Function(name) => {
                let takes_urls = ["url", "src", "image", "image-set", "-webkit-image-set"]
                    .iter()
                    .any(|function| name.eq_ignore_ascii_case(function));
                block_allowed(parser, in_url_function || takes_urls)
            }
            Token::ParenthesisBlock | Token::SquareBracketBlock | Token::CurlyBracketBlock => {
                block_allowed(parser, in_url_function)
            }
            _ => true,
        };
        if !ok {
            return false;
        }
    }
    true
}

fn block_allowed(parser: &mut Parser<'_, '_>, in_url_function: bool) -> bool {
    parser
        .parse_nested_block(|nested| {
            Ok::<_, ParseError<'_, ()>>(tokens_allowed(nested, in_url_function))
        })
        .unwrap_or(false)
}

/// Allows `http`, `https`, and URLs without a scheme (relative, protocol
/// relative, or fragment).
fn url_allowed(url: &str) -> bool {
    // Browsers trim surrounding controls and spaces, and remove tabs and
    // newlines anywhere, before they read the scheme.
    let url: String = url
        .trim_matches(|c: char| c <= ' ')
        .chars()
        .filter(|c| !matches!(c, '\t' | '\n' | '\r'))
        .collect();

    let Some((scheme, _)) = url.split_once(':') else {
        return true;
    };
    let is_scheme = scheme.starts_with(|c: char| c.is_ascii_alphabetic())
        && scheme
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '+' | '-' | '.'));

    !is_scheme || scheme.eq_ignore_ascii_case("http") || scheme.eq_ignore_ascii_case("https")
}
