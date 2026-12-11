// src/css-cleaner/src/fragment.rs
//
// The fragment check: the Perl cleaner (cgi-bin/CSS/Cleaner.pm), for pieces of CSS
// which need not parse. It accepts the bytes as written or replaces all of them
// with a comment saying why. It parses nothing and is not a complete safety
// policy. No I/O.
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

mod unicode_tables;

use std::fmt;

use serde::{Deserialize, Serialize};

/// Identifies what this build does with a fragment. Change it whenever the check
/// changes. It is part of every fragment profile revision.
pub const FRAGMENT_ENGINE_REVISION: &str = "perl-compat-2+unicode-13.0.0";

/// Which Perl cleaner to behave as.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Compat {
    /// `LJ::CSS::Cleaner`, which overlooks `comment-bake-cookie`.
    Lj,
    /// `CSS::Cleaner`.
    Plain,
}

/// The kind of Perl string to read the source as.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Input {
    /// A byte string: each byte is a character, and only ASCII has spaces, word
    /// characters and letter case, until a numeric entity names a character above
    /// 255. From then on Perl's Unicode rules apply, to the original bytes too.
    Bytes,
    /// A character string, sent as UTF-8. Unicode rules apply throughout.
    Characters,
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

/// Why there is no result to give.
#[derive(Debug, PartialEq, Eq)]
pub enum CheckError {
    /// The source was to be read as characters and is not UTF-8.
    NotUtf8,
    /// The Perl cleaner dies on a numeric entity: one past the largest character
    /// Perl has, or a hex one with a character above 255 in the word after `&#x`.
    UnusableEntity,
}

impl fmt::Display for CheckError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            CheckError::NotUtf8 => "the characters are not UTF-8",
            CheckError::UnusableEntity => "a numeric entity has no usable value",
        })
    }
}

impl std::error::Error for CheckError {}

/// Whose classes and letter case apply to the text, as Perl decides by how it
/// holds a string.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Rules {
    Ascii,
    Unicode,
}

impl Rules {
    /// Perl's `\w`.
    fn is_word(self, c: u32) -> bool {
        match ascii(c) {
            Some(b) => b.is_ascii_alphanumeric() || b == b'_',
            None => self == Rules::Unicode && within(unicode_tables::WORD, c),
        }
    }

    /// Perl's `\s`, which includes the vertical tab.
    fn is_space(self, c: u32) -> bool {
        match ascii(c) {
            Some(b) => b.is_ascii_whitespace() || b == 0x0b,
            None => self == Rules::Unicode && within(unicode_tables::SPACE, c),
        }
    }

    /// Perl's `\d`.
    fn is_digit(self, c: u32) -> bool {
        match ascii(c) {
            Some(b) => b.is_ascii_digit(),
            None => self == Rules::Unicode && within(unicode_tables::DECIMAL, c),
        }
    }

    /// For a character past ASCII which `/i` matches against ASCII letters: those
    /// letters, and the character in lower case.
    fn fold(self, c: u32) -> Option<(&'static str, char)> {
        if self == Rules::Ascii {
            return None;
        }
        unicode_tables::FOLDS
            .iter()
            .find(|&&(from, ..)| from == c)
            .map(|&(_, fold, lower)| (fold, lower))
    }
}

fn ascii(c: u32) -> Option<u8> {
    u8::try_from(c).ok().filter(u8::is_ascii)
}

/// Whether one of the sorted, inclusive ranges holds `c`.
fn within(ranges: &[(u32, u32)], c: u32) -> bool {
    let at = ranges.partition_point(|&(_, last)| last < c);
    ranges.get(at).is_some_and(|&(first, _)| first <= c)
}

/// Checks a fragment. `None` means it is accepted as written.
pub fn check(source: &[u8], compat: Compat, input: Input) -> Result<Option<Rejection>, CheckError> {
    // Everything below works on a copy, one number for each character Perl would
    // see. An accepted fragment is the source itself.
    let (mut reduced, mut rules): (Vec<u32>, _) = match input {
        Input::Bytes => (source.iter().map(|&b| u32::from(b)).collect(), Rules::Ascii),
        Input::Characters => {
            let text = std::str::from_utf8(source).map_err(|_| CheckError::NotUtf8)?;
            (text.chars().map(u32::from).collect(), Rules::Unicode)
        }
    };
    if compat == Compat::Lj {
        reduced = replace(&reduced, "comment-bake-cookie", "CLEANED");
    }
    // Each substitution matches by the rules in force when it starts. One which
    // puts in a character above 255 changes them for everything after it.
    reduced = decode_entities(&reduced, "&#", |c| rules.is_digit(c), decimal)?;
    rules = promoted(rules, &reduced);
    reduced = decode_entities(&reduced, "&#x", |c| rules.is_word(c), perl_hex)?;
    rules = promoted(rules, &reduced);

    let low = |c: &u32| matches!(c, 0x00..=0x08 | 0x0b | 0x0c | 0x0e..=0x1f);
    if reduced.iter().any(low) {
        return Ok(Some(Rejection::new("low_bytes", "low bytes")));
    }

    let mut found = None;
    if check_for_bad(&mut reduced, rules, &mut found) {
        return Ok(found);
    }
    // Perl's `s!//.*!!g`. No newlines are left, so it takes everything after the
    // first one.
    if let Some(start) = find(&reduced, "//") {
        reduced.truncate(start);
    }
    check_for_bad(&mut reduced, rules, &mut found);
    Ok(found)
}

fn promoted(rules: Rules, text: &[u32]) -> Rules {
    if text.iter().any(|&c| c > 0xff) {
        Rules::Unicode
    } else {
        rules
    }
}

/// Perl's `$check_for_bad`, which rewrites the text it is given. As there, only
/// an HTML tag or a scripting phrase ends the whole check (`true`). Other findings
/// are noted, checking goes on, and a later finding replaces an earlier one.
fn check_for_bad(reduced: &mut Vec<u32>, rules: Rules, found: &mut Option<Rejection>) -> bool {
    let mut note = |reason, why: &str| *found = Some(Rejection::new(reason, why));
    let is = |c: u32, wanted: u8| c == u32::from(wanted);

    if reduced
        .windows(2)
        .any(|w| is(w[0], b'<') && rules.is_word(w[1]))
    {
        note("html_open_tag", "start HTML tag?");
        return true;
    }

    let with_white = reduced.clone();
    reduced.retain(|&c| !rules.is_space(c));
    if reduced
        .windows(2)
        .any(|w| is(w[0], b'\\') && ascii(w[1]).is_some_and(|b| b.is_ascii_hexdigit()))
    {
        note("backslash_hex", "backslash hex");
        return false;
    }
    reduced.retain(|&c| !is(c, b'\\'));

    if let Some((reason, word)) = find_rule(reduced, rules) {
        note(reason, &format!("{word} rule"));
        return false;
    }
    if find(reduced, "&#").is_some() {
        note("irregular_entity", "found irregular &#");
        return false;
    }
    if find(reduced, "</").is_some() {
        note("html_close_tag", "close HTML tag");
        return false;
    }

    // Look for phrases with comments in place and then without them.
    let mut phrase = find_phrase(reduced, rules);
    if phrase.is_none() {
        *reduced = with_white;
        remove_enclosed(reduced, "/*", "*/");
        remove_enclosed(reduced, "<!--", "-->");
        reduced.retain(|&c| !rules.is_space(c) && !is(c, b'\\'));
        phrase = find_phrase(reduced, rules);
    }
    if let Some(phrase) = phrase {
        note("scripting", &format!("potential scripting: {phrase}"));
        return true;
    }
    false
}

/// Where a match of `word`, which is lower case ASCII, ends if one starts at `at`,
/// ignoring case.
fn match_word(text: &[u32], at: usize, word: &str, rules: Rules) -> Option<usize> {
    let mut wanted = word.as_bytes();
    let mut end = at;
    while !wanted.is_empty() {
        let c = *text.get(end)?;
        wanted = match ascii(c) {
            Some(b) => wanted.strip_prefix(&[b.to_ascii_lowercase()])?,
            None => wanted.strip_prefix(rules.fold(c)?.0.as_bytes())?,
        };
        end += 1;
    }
    Some(end)
}

/// The first `@import` or `@charset`, with the rule's name as written.
fn find_rule(text: &[u32], rules: Rules) -> Option<(&'static str, String)> {
    (0..text.len())
        .filter(|&at| text[at] == u32::from(b'@'))
        .find_map(|at| {
            [("import_rule", "import"), ("charset_rule", "charset")]
                .into_iter()
                .find_map(|(reason, name)| {
                    let end = match_word(text, at + 1, name, rules)?;
                    let word = text[at + 1..end].iter().filter_map(|&c| char::from_u32(c));
                    Some((reason, word.collect()))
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

/// The phrase which starts earliest in the text, ignoring case, as it is written
/// there but in lower case.
fn find_phrase(text: &[u32], rules: Rules) -> Option<String> {
    (0..text.len()).find_map(|at| {
        let word_before = at > 0 && rules.is_word(text[at - 1]);
        PHRASES.into_iter().find_map(|(phrase, edges)| {
            let end = match_word(text, at, phrase, rules)?;
            let word_after = text.get(end).is_some_and(|&c| rules.is_word(c));
            let matches = match edges {
                Edges::Any => true,
                Edges::WholeWord => !word_before && !word_after,
                Edges::DataUrl => !word_before && word_after,
            };
            matches.then(|| {
                text[at..end]
                    .iter()
                    .filter_map(|&c| match ascii(c) {
                        Some(b) => Some(char::from(b.to_ascii_lowercase())),
                        None => rules.fold(c).map(|(_, lower)| lower),
                    })
                    .collect()
            })
        })
    })
}

fn find(text: &[u32], wanted: &str) -> Option<usize> {
    text.windows(wanted.len())
        .position(|w| w.iter().copied().eq(wanted.bytes().map(u32::from)))
}

/// Every occurrence of `from` replaced by `to`, from the left.
fn replace(text: &[u32], from: &str, to: &str) -> Vec<u32> {
    let mut replaced = Vec::with_capacity(text.len());
    let mut rest = text;
    while let Some(start) = find(rest, from) {
        replaced.extend_from_slice(&rest[..start]);
        replaced.extend(to.bytes().map(u32::from));
        rest = &rest[start + from.len()..];
    }
    replaced.extend_from_slice(rest);
    replaced
}

/// Removes each `open` through the next `close`. An unclosed one stays.
fn remove_enclosed(text: &mut Vec<u32>, open: &str, close: &str) {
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

/// One of the Perl cleaner's two entity substitutions: `marker`, then as many
/// characters as `is_value` takes (at least one), then an optional `;`.
fn decode_entities(
    text: &[u32],
    marker: &str,
    is_value: impl Fn(u32) -> bool,
    value: fn(&[u32]) -> Option<u64>,
) -> Result<Vec<u32>, CheckError> {
    let mut decoded = Vec::with_capacity(text.len());
    let mut rest = text;
    while let Some(start) = find(rest, marker) {
        let after = &rest[start + marker.len()..];
        let length = after.iter().take_while(|&&c| is_value(c)).count();
        if length == 0 {
            decoded.extend_from_slice(&rest[..=start]);
            rest = &rest[start + 1..];
            continue;
        }
        let character = value(&after[..length])
            .filter(|&n| n <= i64::MAX as u64)
            .ok_or(CheckError::UnusableEntity)?;
        decoded.extend_from_slice(&rest[..start]);
        // Perl has larger characters than fit here. None of them is anything the
        // check looks for, so they can all be the same one.
        decoded.push(u32::try_from(character).unwrap_or(u32::MAX));
        rest = &after[length..];
        rest = rest.strip_prefix(&[u32::from(b';')]).unwrap_or(rest);
    }
    decoded.extend_from_slice(rest);
    Ok(decoded)
}

/// The number Perl reads from a run of digits, if it fits: only the ASCII digits
/// it starts with count, so the number can be zero.
fn decimal(digits: &[u32]) -> Option<u64> {
    digits
        .iter()
        .map_while(|&c| char::from(ascii(c)?).to_digit(10))
        .try_fold(0u64, |n, digit| {
            n.checked_mul(10)?.checked_add(u64::from(digit))
        })
}

/// Perl's `hex()`, if there is a number which fits: an optional `x` or `0x`, then
/// hex digits, each of which may follow one underscore. Anything else ends the
/// number, except that Perl dies given any character above 255.
fn perl_hex(word: &[u32]) -> Option<u64> {
    let word: Vec<u8> = word
        .iter()
        .map(|&c| u8::try_from(c).ok())
        .collect::<Option<_>>()?;
    let mut rest = match word.as_slice() {
        [b'x' | b'X', rest @ ..] | [b'0', b'x' | b'X', rest @ ..] => rest,
        word => word,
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
