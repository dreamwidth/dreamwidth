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
mod profile;
mod resolve;

use std::borrow::Cow;
use std::fmt;

use cssparser::{ParseError, Parser, ParserInput, Token};
use lightningcss::declaration::DeclarationBlock;
use lightningcss::printer::PrinterOptions;
use lightningcss::properties::Property;
use lightningcss::rules::style::StyleRule;
use lightningcss::rules::CssRule;
use lightningcss::stylesheet::{ParserOptions, StyleAttribute, StyleSheet};
use lightningcss::targets::{Features, Targets};
use lightningcss::traits::ToCss;

pub use profile::{is_profile_name, AtRule, Profile, ProfileError, ProfileSet, ENGINE_REVISION};
pub use resolve::resolve_urls;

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

    filter_rules(&mut sheet.rules.0, profile);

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

    filter_declarations(&mut attribute.declarations, profile);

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

/// The at-rule a rule is, for those a profile can keep.
fn at_rule(rule: &CssRule<'_>) -> Option<AtRule> {
    Some(match rule {
        CssRule::Media(_) => AtRule::Media,
        CssRule::Supports(_) => AtRule::Supports,
        CssRule::Container(_) => AtRule::Container,
        CssRule::LayerBlock(_) | CssRule::LayerStatement(_) => AtRule::Layer,
        CssRule::Scope(_) => AtRule::Scope,
        CssRule::StartingStyle(_) => AtRule::StartingStyle,
        CssRule::Nesting(_) => AtRule::Nest,
        CssRule::Keyframes(_) => AtRule::Keyframes,
        CssRule::FontFace(_) => AtRule::FontFace,
        CssRule::Page(_) => AtRule::Page,
        CssRule::CounterStyle(_) => AtRule::CounterStyle,
        CssRule::FontPaletteValues(_) => AtRule::FontPaletteValues,
        CssRule::FontFeatureValues(_) => AtRule::FontFeatureValues,
        CssRule::Property(_) => AtRule::Property,
        CssRule::Namespace(_) => AtRule::Namespace,
        _ => return None,
    })
}

/// Style rules are kept, as are the at-rules the profile names. Everything else,
/// including `@import` and unrecognized at-rules, is removed.
fn filter_rules(rules: &mut Vec<CssRule<'_>>, profile: &Profile) {
    rules.retain_mut(|rule| {
        if at_rule(rule).is_some_and(|at_rule| !profile.allows_at_rule(at_rule)) {
            return false;
        }
        match rule {
            CssRule::Style(style) => {
                filter_style(style, profile);
                true
            }
            CssRule::Nesting(nesting) => {
                filter_style(&mut nesting.style, profile);
                true
            }
            CssRule::NestedDeclarations(nested) => {
                filter_declarations(&mut nested.declarations, profile);
                true
            }
            CssRule::Media(media) => {
                filter_rules(&mut media.rules.0, profile);
                true
            }
            CssRule::Supports(supports) => {
                filter_rules(&mut supports.rules.0, profile);
                true
            }
            CssRule::Container(container) => {
                filter_rules(&mut container.rules.0, profile);
                true
            }
            CssRule::LayerBlock(layer) => {
                filter_rules(&mut layer.rules.0, profile);
                true
            }
            CssRule::Scope(scope) => {
                filter_rules(&mut scope.rules.0, profile);
                true
            }
            CssRule::StartingStyle(starting) => {
                filter_rules(&mut starting.rules.0, profile);
                true
            }
            CssRule::Keyframes(keyframes) => {
                for keyframe in &mut keyframes.keyframes {
                    filter_declarations(&mut keyframe.declarations, profile);
                }
                true
            }
            CssRule::FontFace(font_face) => {
                font_face.properties.retain(|descriptor| {
                    allowed(descriptor.to_css_string(PrinterOptions::default()), profile)
                });
                true
            }
            CssRule::Page(page) => {
                retain_declarations(&mut page.declarations, |property| {
                    let id = property.property_id();
                    empty::PAGE_DESCRIPTORS
                        .iter()
                        .any(|descriptor| id.name().eq_ignore_ascii_case(descriptor))
                        || profile.allows_property(&id)
                });
                filter_descriptors(&mut page.declarations, profile);
                for margin in &mut page.rules {
                    filter_declarations(&mut margin.declarations, profile);
                }
                true
            }
            CssRule::CounterStyle(counter) => {
                filter_descriptors(&mut counter.declarations, profile);
                true
            }
            // Descriptor rules are kept or removed whole.
            CssRule::FontPaletteValues(_)
            | CssRule::FontFeatureValues(_)
            | CssRule::Property(_) => {
                allowed(rule.to_css_string(PrinterOptions::default()), profile)
            }
            // A namespace name is an identifier; nothing is loaded from it.
            CssRule::Namespace(_) | CssRule::LayerStatement(_) => true,
            _ => false,
        }
    });
}

fn filter_style(style: &mut StyleRule<'_>, profile: &Profile) {
    filter_declarations(&mut style.declarations, profile);
    filter_rules(&mut style.rules.0, profile);
}

/// For declarations of CSS properties: the property filters and the value rules.
fn filter_declarations(block: &mut DeclarationBlock<'_>, profile: &Profile) {
    retain_declarations(block, |property| {
        profile.allows_property(&property.property_id())
    });
    filter_descriptors(block, profile);
}

/// For descriptors, which the property filters do not name: the value rules only.
fn filter_descriptors(block: &mut DeclarationBlock<'_>, profile: &Profile) {
    block.declarations.retain(|property| {
        allowed(
            property.to_css_string(false, PrinterOptions::default()),
            profile,
        )
    });
    block.important_declarations.retain(|property| {
        allowed(
            property.to_css_string(true, PrinterOptions::default()),
            profile,
        )
    });
}

fn retain_declarations<'i>(
    block: &mut DeclarationBlock<'i>,
    mut keep: impl FnMut(&Property<'i>) -> bool,
) {
    block.declarations.retain(&mut keep);
    block.important_declarations.retain(&mut keep);
}

/// Checks the URLs and functions in one serialized declaration or rule. Working
/// from the serialized form treats typed values, unparsed values and custom
/// property token lists alike, and checks what the browser will actually receive.
fn allowed<E>(serialized: Result<String, E>, profile: &Profile) -> bool {
    let Ok(css) = serialized else {
        return false;
    };
    let mut input = ParserInput::new(&css);
    tokens_allowed(&mut Parser::new(&mut input), StringContext::Text, profile)
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum StringContext {
    Text,
    Url,
    ImageSet,
}

impl StringContext {
    fn in_function(self, name: &str) -> Self {
        if name.eq_ignore_ascii_case("image-set") || name.eq_ignore_ascii_case("-webkit-image-set")
        {
            Self::ImageSet
        } else if self == Self::ImageSet && name.eq_ignore_ascii_case("type") {
            // An image-set format hint takes a MIME type, not a URL.
            Self::Text
        } else if ["url", "src", "image"]
            .iter()
            .any(|function| name.eq_ignore_ascii_case(function))
        {
            Self::Url
        } else {
            self
        }
    }
}

fn tokens_allowed(parser: &mut Parser<'_, '_>, strings: StringContext, profile: &Profile) -> bool {
    while let Ok(token) = parser.next().cloned() {
        let ok = match token {
            Token::UnquotedUrl(url) => url_allowed(&url, profile),
            Token::QuotedString(string) => {
                strings == StringContext::Text || url_allowed(&string, profile)
            }
            Token::BadUrl(_) | Token::BadString(_) => false,
            // Old Internet Explorer runs its argument as script.
            Token::Function(name) if name.eq_ignore_ascii_case("expression") => false,
            Token::Function(name) => block_allowed(parser, strings.in_function(&name), profile),
            Token::ParenthesisBlock | Token::SquareBracketBlock | Token::CurlyBracketBlock => {
                block_allowed(parser, strings, profile)
            }
            _ => true,
        };
        if !ok {
            return false;
        }
    }
    true
}

fn block_allowed(parser: &mut Parser<'_, '_>, strings: StringContext, profile: &Profile) -> bool {
    parser
        .parse_nested_block(|nested| {
            Ok::<_, ParseError<'_, ()>>(tokens_allowed(nested, strings, profile))
        })
        .unwrap_or(false)
}

/// Applies the profile's schemes, and its choice for URLs without one (relative,
/// protocol relative, or fragment).
fn url_allowed(url: &str, profile: &Profile) -> bool {
    match scheme_of(&as_browsers_read(url)) {
        Some(scheme) => profile.allows_scheme(scheme),
        None => profile.allows_urls_without_scheme(),
    }
}

/// Browsers trim surrounding controls and spaces, and remove tabs and newlines
/// anywhere, before they read a URL.
fn as_browsers_read(url: &str) -> String {
    url.trim_matches(|c: char| c <= ' ')
        .chars()
        .filter(|c| !matches!(c, '\t' | '\n' | '\r'))
        .collect()
}

fn scheme_of(url: &str) -> Option<&str> {
    let (scheme, _) = url.split_once(':')?;
    profile::is_scheme(scheme).then_some(scheme)
}
