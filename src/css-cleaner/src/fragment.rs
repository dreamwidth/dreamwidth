// src/css-cleaner/src/fragment.rs
//
// The fragment check: the Perl cleaner (cgi-bin/CSS/Cleaner.pm) for byte strings,
// for pieces of CSS which need not parse. It accepts the bytes as written or
// replaces all of them with a comment saying why. It parses nothing and is not a
// complete safety policy. No I/O.
//
// This follows the Perl step by step, including what looks odd, so change the two
// together and bump FRAGMENT_ENGINE_REVISION. The cases both are tested against
// are in tests/fixtures/fragment.json.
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

use serde::{Deserialize, Serialize};

/// Identifies what this build does with a fragment. Change it whenever the check
/// changes. It is part of every fragment profile revision.
pub const FRAGMENT_ENGINE_REVISION: &str = "perl-compat-1";

/// Which Perl cleaner to behave as.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Compat {
    /// `LJ::CSS::Cleaner`, which overlooks `comment-bake-cookie`.
    Lj,
    /// `CSS::Cleaner`.
    Plain,
}

/// Why a fragment was rejected.
#[derive(Debug, PartialEq, Eq)]
pub struct Rejection {
    reason: &'static str,
    diagnostic: String,
}

impl Rejection {
    fn new(reason: &'static str, why: &str) -> Self {
        Rejection {
            reason,
            diagnostic: format!("/* suspect CSS: {why} */"),
        }
    }

    /// A fixed code, named as `DW::CSSCleaner` names rejections in its metrics.
    pub fn reason(&self) -> &'static str {
        self.reason
    }

    /// The comment the Perl cleaner puts in place of the fragment.
    pub fn into_diagnostic(self) -> String {
        self.diagnostic
    }
}

/// A numeric entity names a character past the largest Perl has. The Perl cleaner
/// dies on one, so there is no result to give.
#[derive(Debug, PartialEq, Eq)]
pub struct EntityOutOfRange;

impl fmt::Display for EntityOutOfRange {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("a numeric entity is out of range")
    }
}

impl std::error::Error for EntityOutOfRange {}

/// Checks a fragment. `None` means it is accepted as written.
pub fn check(source: &[u8], compat: Compat) -> Result<Option<Rejection>, EntityOutOfRange> {
    // Everything below works on a copy; an accepted fragment is the source itself.
    let mut reduced = match compat {
        Compat::Lj => replace(source, b"comment-bake-cookie", b"CLEANED"),
        Compat::Plain => source.to_vec(),
    };
    reduced = decode_entities(&reduced, b"&#", |b| b.is_ascii_digit(), decimal)?;
    reduced = decode_entities(&reduced, b"&#x", is_word, perl_hex)?;

    let low = |b: &u8| matches!(b, 0x00..=0x08 | 0x0b | 0x0c | 0x0e..=0x1f);
    if reduced.iter().any(low) {
        return Ok(Some(Rejection::new("low_bytes", "low bytes")));
    }

    let mut found = None;
    if check_for_bad(&mut reduced, &mut found) {
        return Ok(found);
    }
    // Perl's `s!//.*!!g`. No newlines are left, so it takes everything after the
    // first one.
    if let Some(start) = find(&reduced, b"//") {
        reduced.truncate(start);
    }
    check_for_bad(&mut reduced, &mut found);
    Ok(found)
}

/// Perl's `$check_for_bad`, which rewrites the text it is given. As there, only
/// an HTML tag or a scripting phrase ends the whole check (`true`). Other findings
/// are noted, checking goes on, and a later finding replaces an earlier one.
fn check_for_bad(reduced: &mut Vec<u8>, found: &mut Option<Rejection>) -> bool {
    let mut note = |reason, why: &str| *found = Some(Rejection::new(reason, why));

    if reduced.windows(2).any(|w| w[0] == b'<' && is_word(w[1])) {
        note("html_open_tag", "start HTML tag?");
        return true;
    }

    let with_white = reduced.clone();
    reduced.retain(|&b| !is_space(b));
    if reduced
        .windows(2)
        .any(|w| w[0] == b'\\' && w[1].is_ascii_hexdigit())
    {
        note("backslash_hex", "backslash hex");
        return false;
    }
    reduced.retain(|&b| b != b'\\');

    if let Some((reason, word)) = find_rule(reduced) {
        note(reason, &format!("{word} rule"));
        return false;
    }
    if find(reduced, b"&#").is_some() {
        note("irregular_entity", "found irregular &#");
        return false;
    }
    if find(reduced, b"</").is_some() {
        note("html_close_tag", "close HTML tag");
        return false;
    }

    // Look for phrases with comments in place and then without them.
    let mut phrase = find_phrase(reduced);
    if phrase.is_none() {
        *reduced = with_white;
        remove_enclosed(reduced, b"/*", b"*/");
        remove_enclosed(reduced, b"<!--", b"-->");
        reduced.retain(|&b| !is_space(b) && b != b'\\');
        phrase = find_phrase(reduced);
    }
    if let Some(phrase) = phrase {
        note("scripting", &format!("potential scripting: {phrase}"));
        return true;
    }
    false
}

/// The first `@import` or `@charset`, with the rule's name as written.
fn find_rule(text: &[u8]) -> Option<(&'static str, &str)> {
    (0..text.len())
        .filter(|&at| text[at] == b'@')
        .find_map(|at| {
            [("import_rule", "import"), ("charset_rule", "charset")]
                .into_iter()
                .find_map(|(reason, name)| {
                    let word = text.get(at + 1..at + 1 + name.len())?;
                    if !word.eq_ignore_ascii_case(name.as_bytes()) {
                        return None;
                    }
                    Some((reason, std::str::from_utf8(word).ok()?))
                })
        })
}

/// What may stand either side of a phrase.
#[derive(Clone, Copy)]
enum Edges {
    Any,
    /// `\bword\b`
    WholeWord,
    /// `\bdata:\b`: no word character before, and one after the colon.
    DataUrl,
}

/// The phrases of Perl's `$check_phrases`, in the order it tries them.
const PHRASES: [(&str, Edges); 14] = [
    ("data:", Edges::DataUrl),
    ("javascript", Edges::Any),
    ("jscript", Edges::Any),
    ("livescript", Edges::Any),
    ("vbscript", Edges::Any),
    ("expression", Edges::Any),
    ("eval", Edges::Any),
    ("cookie", Edges::Any),
    ("window", Edges::WholeWord),
    ("parent", Edges::WholeWord),
    ("this", Edges::WholeWord),
    ("behaviour", Edges::Any),
    ("behavior", Edges::Any),
    ("moz-binding", Edges::Any),
];

/// The phrase which starts earliest in the text, ignoring case.
fn find_phrase(text: &[u8]) -> Option<&'static str> {
    (0..text.len()).find_map(|at| {
        let word_before = at > 0 && is_word(text[at - 1]);
        PHRASES.into_iter().find_map(|(phrase, edges)| {
            let end = at + phrase.len();
            if !text.get(at..end)?.eq_ignore_ascii_case(phrase.as_bytes()) {
                return None;
            }
            let word_after = text.get(end).is_some_and(|&b| is_word(b));
            let matches = match edges {
                Edges::Any => true,
                Edges::WholeWord => !word_before && !word_after,
                Edges::DataUrl => !word_before && word_after,
            };
            matches.then_some(phrase)
        })
    })
}

/// Perl's `\w` for a byte string.
fn is_word(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_'
}

/// Perl's `\s` for a byte string, which includes the vertical tab.
fn is_space(b: u8) -> bool {
    b.is_ascii_whitespace() || b == 0x0b
}

fn find(text: &[u8], wanted: &[u8]) -> Option<usize> {
    text.windows(wanted.len()).position(|w| w == wanted)
}

/// Every occurrence of `from` replaced by `to`, from the left.
fn replace(text: &[u8], from: &[u8], to: &[u8]) -> Vec<u8> {
    let mut replaced = Vec::with_capacity(text.len());
    let mut rest = text;
    while let Some(start) = find(rest, from) {
        replaced.extend_from_slice(&rest[..start]);
        replaced.extend_from_slice(to);
        rest = &rest[start + from.len()..];
    }
    replaced.extend_from_slice(rest);
    replaced
}

/// Removes each `open` through the next `close`. An unclosed one stays.
fn remove_enclosed(text: &mut Vec<u8>, open: &[u8], close: &[u8]) {
    let mut kept = Vec::with_capacity(text.len());
    let mut rest = text.as_slice();
    while let Some(start) = find(rest, open) {
        let inside = &rest[start + open.len()..];
        let Some(end) = find(inside, close) else {
            break;
        };
        kept.extend_from_slice(&rest[..start]);
        rest = &inside[end + close.len()..];
    }
    kept.extend_from_slice(rest);
    *text = kept;
}

/// Stands for any character which does not fit in a byte. It is not a word
/// character, a space or anything the check looks for.
const WIDE_CHARACTER: u8 = 0x80;

/// One of the Perl cleaner's two entity substitutions: `marker`, then as many
/// bytes as `is_value` takes (at least one), then an optional `;`.
fn decode_entities(
    text: &[u8],
    marker: &[u8],
    is_value: fn(u8) -> bool,
    value: fn(&[u8]) -> Option<u64>,
) -> Result<Vec<u8>, EntityOutOfRange> {
    let mut decoded = Vec::with_capacity(text.len());
    let mut rest = text;
    while let Some(start) = find(rest, marker) {
        let after = &rest[start + marker.len()..];
        let length = after.iter().take_while(|&&b| is_value(b)).count();
        if length == 0 {
            decoded.extend_from_slice(&rest[..=start]);
            rest = &rest[start + 1..];
            continue;
        }
        let character = value(&after[..length])
            .filter(|&n| n <= i64::MAX as u64)
            .ok_or(EntityOutOfRange)?;
        decoded.extend_from_slice(&rest[..start]);
        decoded.push(u8::try_from(character).unwrap_or(WIDE_CHARACTER));
        rest = &after[length..];
        rest = rest.strip_prefix(b";").unwrap_or(rest);
    }
    decoded.extend_from_slice(rest);
    Ok(decoded)
}

/// The number in a run of decimal digits, if it fits.
fn decimal(digits: &[u8]) -> Option<u64> {
    digits.iter().try_fold(0u64, |n, &digit| {
        n.checked_mul(10)?.checked_add(u64::from(digit - b'0'))
    })
}

/// Perl's `hex()`, if the number fits: an optional `x` or `0x`, then hex digits,
/// each of which may follow one underscore. Anything else ends the number.
fn perl_hex(word: &[u8]) -> Option<u64> {
    let mut rest = match word {
        [b'x' | b'X', rest @ ..] | [b'0', b'x' | b'X', rest @ ..] => rest,
        _ => word,
    };
    let mut n = 0u64;
    loop {
        let next = rest.strip_prefix(b"_").unwrap_or(rest);
        let Some(digit) = next.first().and_then(|&b| char::from(b).to_digit(16)) else {
            return Some(n);
        };
        n = n.checked_mul(16)?.checked_add(u64::from(digit))?;
        rest = &next[1..];
    }
}
