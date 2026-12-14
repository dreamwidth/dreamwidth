// src/css-cleaner/src/urls.rs
//
// Check URLs and functions in serialized CSS and interpret URL tokens for resolution.
//
// Authors:
//      Mark Smith <mark@dreamwidth.org>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself. For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

use cssparser::{ParseError, Parser, ParserInput, Token};

use crate::{profile, Profile};

/// Checks the URLs and functions in one serialized declaration or rule. Working
/// from the serialized form treats typed values, unparsed values and custom
/// property token lists alike, and checks what the browser will actually receive.
pub(super) fn allowed<E>(serialized: Result<String, E>, profile: &Profile) -> bool {
    let Ok(css) = serialized else {
        return false;
    };
    let mut input = ParserInput::new(&css);
    tokens_allowed(&mut Parser::new(&mut input), StringContext::Text, profile)
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum StringContext {
    Text,
    Url,
    ImageSet,
}

impl StringContext {
    pub(super) fn in_function(self, name: &str) -> Self {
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
pub(super) fn as_browsers_read(url: &str) -> String {
    url.trim_matches(|c: char| c <= ' ')
        .chars()
        .filter(|c| !matches!(c, '\t' | '\n' | '\r'))
        .collect()
}

pub(super) fn scheme_of(url: &str) -> Option<&str> {
    let (scheme, _) = url.split_once(':')?;
    profile::is_scheme(scheme).then_some(scheme)
}
