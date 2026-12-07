// src/editor/src/tags.js
//
// Finding the tags in HTML source, to rewrite some of them before a browser
// parses it. What counts as a tag has to match the browser's own tokenizer
// (the WHATWG HTML standard's): what only looks like one in a comment, a value
// or an element holding raw text must be left alone, and every real one found.
//
// Script data's "escaped" states aren't followed: the first </script> ends one.
//
// Authors:
//     Mark Smith <mark@qq.is>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself.  For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

// After one of these start tags, everything up to its end tag is text.
const TEXT_ONLY = new Set(
    "iframe noembed noframes noscript plaintext script style textarea title xmp".split(" ")
);

const TAG_NAME = /[^\t\n\f\r />]*/y;
const BEFORE_ATTRIBUTE = /[\t\n\f\r /]*/y;
// "=" can start a name, but ends one
const ATTRIBUTE_NAME = /[^\t\n\f\r />][^\t\n\f\r />=]*/y;
const SPACE = /[\t\n\f\r ]*/y;
const UNQUOTED_VALUE = /[^\t\n\f\r >]*/y;

// Where the run of pattern starting at i ends.
function skip(pattern, html, i) {
    pattern.lastIndex = i;
    return pattern.test(html) ? pattern.lastIndex : i;
}

// Where something ending at the next ">" does, or the end of the input.
function pastNext(html, i) {
    const at = html.indexOf(">", i);
    return at < 0 ? html.length : at + 1;
}

function commentEnd(html, start) {
    const from = start + "<!--".length;
    // <!--> and <!---> are whole comments
    if (html[from] == ">") return from + 1;
    if (html.startsWith("->", from)) return from + 2;
    const end = /--!?>/g;
    end.lastIndex = from;
    return end.test(html) ? end.lastIndex : html.length;
}

// Where a tag ends, given where its name does; -1 if the input ends first, in
// which case there is no tag. A quote opens a value only straight after "="
// and any space.
function tagEnd(html, i) {
    for (;;) {
        i = skip(BEFORE_ATTRIBUTE, html, i);
        if (i >= html.length) return -1;
        if (html[i] == ">") return i + 1;
        i = skip(SPACE, html, skip(ATTRIBUTE_NAME, html, i));
        if (html[i] != "=") continue;
        i = skip(SPACE, html, i + 1);
        if (html[i] == '"' || html[i] == "'") {
            const close = html.indexOf(html[i], i + 1);
            if (close < 0) return -1;
            i = close + 1;
        } else {
            i = skip(UNQUOTED_VALUE, html, i);
        }
    }
}

// Where the text inside a text-only element ends: at its own end tag.
function textEnd(html, i, name) {
    if (name == "plaintext") return html.length;
    const end = new RegExp("</" + name + "(?=[\\t\\n\\f\\r />])", "gi");
    end.lastIndex = i;
    const found = end.exec(html);
    return found ? found.index : html.length;
}

// Replace each start and end tag in html with what fn returns for it, given the
// tag as written and where it starts.
export function replaceTags(html, fn) {
    let out = "";
    let copied = 0; // how much of html is in out
    let at = 0;
    while ((at = html.indexOf("<", at)) >= 0) {
        if (html.startsWith("<!--", at)) {
            at = commentEnd(html, at);
            continue;
        }
        // declarations and processing instructions are bogus comments
        if (html[at + 1] == "!" || html[at + 1] == "?") {
            at = pastNext(html, at + 2);
            continue;
        }
        const closing = html[at + 1] == "/";
        const nameStart = at + (closing ? 2 : 1);
        if (!/[a-zA-Z]/.test(html.charAt(nameStart))) {
            // "</" before anything else is a bogus comment; "<" is just text
            at = closing && nameStart < html.length ? pastNext(html, nameStart) : at + 1;
            continue;
        }
        const nameEnd = skip(TAG_NAME, html, nameStart);
        const end = tagEnd(html, nameEnd);
        if (end < 0) break;

        const tag = html.slice(at, end);
        const replacement = fn(tag, at);
        if (replacement !== tag) {
            out += html.slice(copied, at) + replacement;
            copied = end;
        }
        at = end;

        const name = html.slice(nameStart, nameEnd).toLowerCase();
        if (closing || !TEXT_ONLY.has(name)) continue;
        // unless rewriting it closed it, as is done to a self-closed <iframe/>
        if (replacement !== tag && replacement.toLowerCase().endsWith(`</${name}>`)) continue;
        at = textEnd(html, at, name);
    }
    return out + html.slice(copied);
}
