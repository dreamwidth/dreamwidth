// src/css-cleaner/src/resolve.rs
//
// Rewrites the relative URLs of a fetched stylesheet against where it came from,
// before it is cleaned. No I/O.
//
// Authors:
//      Mark Smith <mark@dreamwidth.org>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself. For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

use cssparser::{Parser, ParserInput, ToCss, Token};
use url::Url;

use crate::urls::{as_browsers_read, scheme_of, StringContext};

/// Makes the relative URLs in a stylesheet absolute against `base`. It reads the
/// tokens the URL rules check and replaces only those which name a relative URL;
/// all other text, as decoded from UTF-8, is returned as it was.
///
/// Left alone are URLs with a scheme, `#fragment` ones (which refer to the
/// document using the stylesheet), empty ones, ones `base` cannot resolve and
/// the name in `@namespace`, which is not a location.
pub fn resolve_urls(source: &[u8], base: &Url) -> String {
    let text = String::from_utf8_lossy(source);
    // A leading BOM stays in place for the cleaner to drop.
    let body = text.strip_prefix('\u{feff}').unwrap_or(&text);
    let mut resolver = Resolver {
        source: body,
        base,
        output: text[..text.len() - body.len()].to_string(),
        copied: 0,
    };
    resolver.tokens();
    resolver.output.push_str(&body[resolver.copied..]);
    resolver.output
}

struct Resolver<'a> {
    source: &'a str,
    base: &'a Url,
    output: String,
    /// How much of `source` is in `output`, rewritten or not.
    copied: usize,
}

#[derive(Default)]
struct Block {
    closing: Option<Token<'static>>,
    strings_are_urls: bool,
    namespace: bool,
    inside_namespace: bool,
}

impl Resolver<'_> {
    fn tokens(&mut self) {
        let source = self.source;
        let mut blocks = vec![Block::default()];
        let mut offset = 0;
        'blocks: loop {
            let mut input = ParserInput::new(&source[offset..]);
            let mut parser = Parser::new(&mut input);
            loop {
                let start = offset + parser.position().byte_index();
                let Ok(token) = parser.next_including_whitespace_and_comments().cloned() else {
                    return;
                };
                let end = offset + parser.position().byte_index();

                let block = blocks.last_mut().expect("root block");
                if block.closing.as_ref() == Some(&token) {
                    blocks.pop();
                    continue;
                }

                let opening = match &token {
                    Token::Function(name) => Some((
                        Token::CloseParenthesis,
                        StringContext::Text.in_function(name) != StringContext::Text
                            // A var() fallback can supply a URL string to its caller.
                            || (block.strings_are_urls && name.eq_ignore_ascii_case("var")),
                    )),
                    Token::ParenthesisBlock => Some((Token::CloseParenthesis, false)),
                    Token::SquareBracketBlock => Some((Token::CloseSquareBracket, false)),
                    Token::CurlyBracketBlock => Some((Token::CloseCurlyBracket, false)),
                    _ => None,
                };
                if let Some((closing, strings_are_urls)) = opening {
                    let inside_namespace = block.namespace || block.inside_namespace;
                    if token == Token::CurlyBracketBlock {
                        block.namespace = false;
                    }
                    blocks.push(Block {
                        closing: Some(closing),
                        strings_are_urls,
                        inside_namespace,
                        namespace: false,
                    });
                    // Parser skips a block on its next call unless it enters
                    // the block with a callback. Restart at the opening
                    // token's end so the same lexer can walk it iteratively.
                    offset = end;
                    continue 'blocks;
                }

                if block.inside_namespace {
                    continue;
                }
                if block.namespace {
                    block.namespace = token != Token::Semicolon;
                    continue;
                }
                match token {
                    Token::AtKeyword(name) => {
                        block.namespace = name.eq_ignore_ascii_case("namespace")
                    }
                    Token::UnquotedUrl(url) => {
                        if let Some(url) = self.resolve(&url) {
                            self.replace(start, end, Token::UnquotedUrl(url.as_str().into()));
                        }
                    }
                    Token::QuotedString(string) if block.strings_are_urls => {
                        if let Some(url) = self.resolve(&string) {
                            self.replace(start, end, Token::QuotedString(url.as_str().into()));
                        }
                    }
                    _ => {}
                }
            }
        }
    }

    /// The absolute form of a relative URL, or `None` to leave it as written.
    fn resolve(&self, url: &str) -> Option<Url> {
        let url = as_browsers_read(url);
        if url.is_empty() || url.starts_with('#') || scheme_of(&url).is_some() {
            return None;
        }
        self.base.join(&url).ok()
    }

    /// Writes a token in place of the one at `start..end` of the source.
    fn replace(&mut self, start: usize, end: usize, token: Token<'_>) {
        self.output.push_str(&self.source[self.copied..start]);
        self.output.push_str(&token.to_css_string());
        self.copied = end;
    }
}
