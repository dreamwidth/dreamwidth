// src/css-cleaner/src/empty.rs
//
// Removes ordinary declarations which have no value before Lightning CSS reads
// them. It gives some of them one: `background:;` becomes `background: none`,
// which overrides what a browser, ignoring the declaration, would have kept.
// No I/O.
//
// Authors:
//      Mark Smith <mark@dreamwidth.org>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself. For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

use std::borrow::Cow;

use cssparser::{parse_important, Parser, ParserInput, Token};

/// What `@page` holds which are descriptors of the page, not properties.
pub(crate) const PAGE_DESCRIPTORS: [&str; 4] = ["size", "marks", "bleed", "page-orientation"];

/// What a pair of braces, or the whole source, holds.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Block {
    /// Rules only: a stylesheet, and grouping rules outside a style rule.
    Rules,
    /// Declarations and rules: a style rule, and grouping rules inside one.
    Style,
    /// The steps of `@keyframes`.
    Keyframes,
    /// Declarations only: a style attribute, a keyframe step or a page margin.
    Declarations,
    /// The declarations, descriptors and margins of `@page`.
    Page,
    /// Anything else, including descriptors. Nothing in it is touched.
    Other,
}

impl Block {
    fn has_declarations(self) -> bool {
        matches!(self, Block::Style | Block::Declarations | Block::Page)
    }

    /// What the braces of a rule which is not an at-rule hold, where there can
    /// be such a rule.
    fn rule_block(self) -> Option<Block> {
        match self {
            Block::Rules | Block::Style => Some(Block::Style),
            Block::Keyframes => Some(Block::Declarations),
            _ => None,
        }
    }

    fn at_rule_block(self, name: &str) -> Block {
        let is = |names: &[&str]| names.iter().any(|n| name.eq_ignore_ascii_case(n));
        match self {
            Block::Page => Block::Declarations,
            // A grouping rule holds what the block around it holds.
            Block::Rules | Block::Style
                if is(&[
                    "media",
                    "supports",
                    "container",
                    "layer",
                    "scope",
                    "starting-style",
                ]) =>
            {
                self
            }
            // Outside a style rule, Lightning CSS does not know `@nest`.
            Block::Style if is(&["nest"]) => self,
            Block::Rules
                if is(&[
                    "keyframes",
                    "-webkit-keyframes",
                    "-moz-keyframes",
                    "-o-keyframes",
                    "-ms-keyframes",
                ]) =>
            {
                Block::Keyframes
            }
            Block::Rules if is(&["page"]) => Block::Page,
            _ => Block::Other,
        }
    }
}

pub(crate) fn drop_from_stylesheet(css: &str) -> Cow<'_, str> {
    drop_empty(css, Block::Rules)
}

pub(crate) fn drop_from_declarations(css: &str) -> Cow<'_, str> {
    drop_empty(css, Block::Declarations)
}

/// Only the name, colon and any `!important` of an empty declaration are taken
/// out. Its `;` or `}` stays, so what is around it is read as before. All other
/// text is returned as it was.
fn drop_empty(css: &str, root: Block) -> Cow<'_, str> {
    // Items begin and end where cssparser's `StyleSheetParser` and
    // `RuleBodyParser`, which Lightning CSS uses, begin and end them. Removing
    // `a:;` from a rule's prelude would bring the rule back to life, so it
    // matters which braces hold declarations. This does not recurse, as input
    // may nest braces to any depth.
    let mut blocks = vec![root];
    let mut kept = String::new();
    let mut copied = 0;
    let mut offset = 0;
    'blocks: loop {
        let mut input = ParserInput::new(&css[offset..]);
        let mut parser = Parser::new(&mut input);
        loop {
            parser.skip_whitespace();
            let start = offset + parser.position().byte_index();
            let Ok(first) = parser.next().cloned() else {
                break 'blocks;
            };
            let block = *blocks.last().expect("root block");
            let nested = blocks.len() > 1;
            let stylesheet = !nested && block == Block::Rules;
            match first {
                Token::CDO | Token::CDC if stylesheet => continue,
                Token::Semicolon if !stylesheet => continue,
                Token::CloseCurlyBracket if !stylesheet => {
                    if nested {
                        blocks.pop();
                    }
                    continue;
                }
                _ => {}
            }

            // How this item ends: at a `;`, or with braces holding `opens`.
            let mut semicolon_ends = true;
            let mut opens = block.rule_block();
            let mut token = match first {
                Token::AtKeyword(name) => {
                    opens = Some(block.at_rule_block(&name));
                    parser.next().cloned()
                }
                Token::Ident(name) if block.has_declarations() => {
                    if parser.try_parse(Parser::expect_colon).is_err() {
                        parser.next().cloned()
                    } else if name.starts_with("--") {
                        // Any tokens, or none, are a custom property's value.
                        opens = None;
                        parser.next().cloned()
                    } else {
                        let _ = parser.try_parse(parse_important);
                        let end = offset + parser.position().byte_index();
                        let token = parser.next().cloned();
                        let empty = match token {
                            Err(_) | Ok(Token::Semicolon) => true,
                            Ok(Token::CloseCurlyBracket) => nested,
                            _ => false,
                        };
                        let descriptor = block == Block::Page
                            && PAGE_DESCRIPTORS
                                .iter()
                                .any(|d| name.eq_ignore_ascii_case(d));
                        if empty && !descriptor {
                            kept.push_str(&css[copied..start]);
                            copied = end;
                        }
                        token
                    }
                }
                first => {
                    semicolon_ends = opens.is_none() || block.has_declarations();
                    Ok(first)
                }
            };

            loop {
                match token {
                    Err(_) => break 'blocks,
                    Ok(Token::Semicolon) if semicolon_ends => break,
                    Ok(Token::CloseCurlyBracket) if nested => {
                        blocks.pop();
                        break;
                    }
                    Ok(Token::CurlyBracketBlock) if opens.is_some() => {
                        // The parser skips braces it is not asked to enter.
                        if let Some(inner) = opens.filter(|inner| *inner != Block::Other) {
                            blocks.push(inner);
                            offset += parser.position().byte_index();
                            continue 'blocks;
                        }
                        break;
                    }
                    _ => token = parser.next().cloned(),
                }
            }
        }
    }

    if copied == 0 {
        return Cow::Borrowed(css);
    }
    kept.push_str(&css[copied..]);
    Cow::Owned(kept)
}
