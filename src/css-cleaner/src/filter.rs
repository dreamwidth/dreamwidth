// src/css-cleaner/src/filter.rs
//
// Apply profile policy to CSS rules, declarations and descriptors.
//
// Authors:
//      Mark Smith <mark@dreamwidth.org>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself. For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

use lightningcss::declaration::DeclarationBlock;
use lightningcss::printer::PrinterOptions;
use lightningcss::properties::Property;
use lightningcss::rules::style::StyleRule;
use lightningcss::rules::CssRule;
use lightningcss::traits::ToCss;

use crate::{empty, urls, AtRule, Profile};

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
pub(super) fn rules(list: &mut Vec<CssRule<'_>>, profile: &Profile) {
    list.retain_mut(|rule| {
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
                declarations(&mut nested.declarations, profile);
                true
            }
            CssRule::Media(media) => {
                rules(&mut media.rules.0, profile);
                true
            }
            CssRule::Supports(supports) => {
                rules(&mut supports.rules.0, profile);
                true
            }
            CssRule::Container(container) => {
                rules(&mut container.rules.0, profile);
                true
            }
            CssRule::LayerBlock(layer) => {
                rules(&mut layer.rules.0, profile);
                true
            }
            CssRule::Scope(scope) => {
                rules(&mut scope.rules.0, profile);
                true
            }
            CssRule::StartingStyle(starting) => {
                rules(&mut starting.rules.0, profile);
                true
            }
            CssRule::Keyframes(keyframes) => {
                for keyframe in &mut keyframes.keyframes {
                    declarations(&mut keyframe.declarations, profile);
                }
                true
            }
            CssRule::FontFace(font_face) => {
                font_face.properties.retain(|descriptor| {
                    urls::allowed(descriptor.to_css_string(PrinterOptions::default()), profile)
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
                    declarations(&mut margin.declarations, profile);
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
                urls::allowed(rule.to_css_string(PrinterOptions::default()), profile)
            }
            // A namespace name is an identifier; nothing is loaded from it.
            CssRule::Namespace(_) | CssRule::LayerStatement(_) => true,
            _ => false,
        }
    });
}

fn filter_style(style: &mut StyleRule<'_>, profile: &Profile) {
    declarations(&mut style.declarations, profile);
    rules(&mut style.rules.0, profile);
}

/// For declarations of CSS properties: the property filters and the value rules.
pub(super) fn declarations(block: &mut DeclarationBlock<'_>, profile: &Profile) {
    retain_declarations(block, |property| {
        profile.allows_property(&property.property_id())
    });
    filter_descriptors(block, profile);
}

/// For descriptors, which the property filters do not name: the value rules only.
fn filter_descriptors(block: &mut DeclarationBlock<'_>, profile: &Profile) {
    block.declarations.retain(|property| {
        urls::allowed(
            property.to_css_string(false, PrinterOptions::default()),
            profile,
        )
    });
    block.important_declarations.retain(|property| {
        urls::allowed(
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
