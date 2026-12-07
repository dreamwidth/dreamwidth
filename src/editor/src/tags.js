// src/editor/src/tags.js
//
// Finding the tags in HTML source, to rewrite some of them before a browser
// parses it. What counts as a tag has to match the browser's own tokenizer
// (the WHATWG HTML standard's): what only looks like one in a comment, a value
// or an element holding raw text must be left alone, and every real one found.
//
// The tokenizer takes direction from the tree being built: inside <svg> and
// <math>, a <title> or <style> holds markup, not text. So which elements are
// open is followed too, closely enough to tell which kind of content is which.
//
// Authors:
//     Mark Smith <mark@qq.is>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself.  For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

// After one of these HTML start tags, everything up to its end tag is text.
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

// Read a tag from where its name ends: its attributes, whether it closes itself
// and where it ends. Null if the input ends first, in which case there is no
// tag. A quote opens a value only straight after "=" and any space.
function readTag(html, i) {
    const attributes = new Map();
    for (;;) {
        const from = i;
        i = skip(BEFORE_ATTRIBUTE, html, i);
        if (i >= html.length) return null;
        if (html[i] == ">")
            return { end: i + 1, attributes, selfClosing: i > from && html[i - 1] == "/" };
        const nameEnd = skip(ATTRIBUTE_NAME, html, i);
        const name = html.slice(i, nameEnd).toLowerCase();
        let value = "";
        i = skip(SPACE, html, nameEnd);
        if (html[i] == "=") {
            i = skip(SPACE, html, i + 1);
            if (html[i] == '"' || html[i] == "'") {
                const close = html.indexOf(html[i], i + 1);
                if (close < 0) return null;
                value = html.slice(i + 1, close);
                i = close + 1;
            } else {
                value = html.slice(i, (i = skip(UNQUOTED_VALUE, html, i)));
            }
        }
        if (!attributes.has(name)) attributes.set(name, value);
    }
}

// Where a script's text ends. After a "<!--" in one, a "<script>" makes the next
// "</script>" part of the text, until a "-->".
function scriptEnd(html, i) {
    const marks = /<!--|-->|<\/?script(?=[\t\n\f\r />])/gi;
    marks.lastIndex = i;
    let escaped = false;
    let nested = false;
    let found;
    while ((found = marks.exec(html))) {
        const mark = found[0].toLowerCase();
        if (mark == "<!--") {
            escaped = true;
            // its dashes can be those of a "-->"
            marks.lastIndex = found.index + 2;
        } else if (mark == "-->") escaped = nested = false;
        else if (mark == "<script") nested = escaped;
        else if (nested) nested = false;
        else return found.index;
    }
    return html.length;
}

// Where the text inside a text-only element ends: at its own end tag.
function textEnd(html, i, name) {
    if (name == "plaintext") return html.length;
    if (name == "script") return scriptEnd(html, i);
    const end = new RegExp("</" + name + "(?=[\\t\\n\\f\\r />])", "gi");
    end.lastIndex = i;
    const found = end.exec(html);
    return found ? found.index : html.length;
}

// ---- Which elements are open ---------------------------------------------

const words = (list) => new Set(list.split(" "));

// These start tags (and </p> and </br>) end the foreign content they are in.
const BREAKOUT = words(
    "b big blockquote body br center code dd div dl dt em embed h1 h2 h3 h4 h5 h6 head hr i " +
        "img li listing menu meta nobr ol p pre ruby s small span strike strong sub sup table " +
        "tt u ul var"
);
const VOID = words(
    "area base basefont bgsound br col embed hr image img input keygen link meta param " +
        "source track wbr"
);
// These start tags end a paragraph.
const ENDS_P = words(
    "address article aside blockquote center dd details dialog dir div dl dt fieldset " +
        "figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup hr li listing main menu " +
        "nav ol p pre section summary table ul"
);
// An end tag doesn't reach past one of these to an element outside it, except
// that the end of a table or a row closes the cells in it.
const BOUNDARY = words("applet caption marquee object table td template th");
const CELLS = words("caption td th");
const TABLE_ENDS = words("table tbody tfoot thead tr");
const MATH_TEXT = words("mi mo mn ms mtext");
const SVG_HTML = words("desc foreignobject title");

// An encoding attribute's value as the browser reads it. Of the character
// references, only these can stand for part of either type looked for.
function decodeType(value = "") {
    return value.replace(
        /&#[xX]([0-9a-fA-F]+);?|&#(\d+);?|&sol;|&plus;/g,
        (reference, hex, decimal) => {
            if (!hex && !decimal) return reference == "&sol;" ? "/" : "+";
            const code = hex ? parseInt(hex, 16) : Number(decimal);
            return code > 0x10ffff ? "\ufffd" : String.fromCodePoint(code);
        }
    );
}

// ns is "html", "svg" or "math"; holdsHTML marks a foreign element whose
// contents are read as HTML again.
function element(name, ns, attributes) {
    const holdsHTML =
        ns == "svg"
            ? SVG_HTML.has(name)
            : ns == "math" &&
              (MATH_TEXT.has(name) ||
                  (name == "annotation-xml" &&
                      /^(text\/html|application\/xhtml\+xml)$/i.test(
                          decodeType(attributes.get("encoding"))
                      )));
    return { name, ns, holdsHTML };
}

// Whether a start tag directly inside top is a foreign one.
function isForeign(top, name) {
    if (!top || top.ns == "html") return false;
    if (top.ns == "math") {
        if (MATH_TEXT.has(top.name)) return name == "mglyph" || name == "malignmark";
        if (top.name == "annotation-xml" && name == "svg") return false;
    }
    return !top.holdsHTML;
}

function leaveForeign(open) {
    let top;
    while ((top = open[open.length - 1]) && top.ns != "html" && !top.holdsHTML) open.pop();
}

// Note a start tag. Returns whether it opened an HTML element.
function startTag(open, name, { attributes, selfClosing }) {
    let ns = "html";
    if (isForeign(open[open.length - 1], name)) {
        const font =
            name == "font" && ["color", "face", "size"].some((a) => attributes.has(a));
        if (BREAKOUT.has(name) || font) leaveForeign(open);
        else ns = open[open.length - 1].ns;
    }
    if (ns == "html" && (name == "svg" || name == "math")) ns = name;

    if (ns != "html") {
        if (!selfClosing) open.push(element(name, ns, attributes));
        return false;
    }
    const top = open[open.length - 1];
    if (top && top.ns == "html" && top.name == "p" && ENDS_P.has(name)) open.pop();
    if (!VOID.has(name)) open.push(element(name, ns));
    return true;
}

// Note an end tag: close what it closes, if anything.
function endTag(open, name) {
    let foreign = open.length > 0 && open[open.length - 1].ns != "html";
    if (foreign && (name == "p" || name == "br")) {
        leaveForeign(open);
        foreign = false;
    }
    if (name == "br" || name == "body" || name == "html") return;

    let blocked = false; // an HTML element further out is out of reach
    for (let i = open.length - 1; i >= 0; i--) {
        const el = open[i];
        if (el.ns == "html") foreign = false;
        if (el.name == name && (foreign || (el.ns == "html" && !blocked))) {
            open.length = i;
            return;
        }
        if (el.ns != "html") blocked = blocked || el.holdsHTML;
        else if (BOUNDARY.has(el.name) && !(CELLS.has(el.name) && TABLE_ENDS.has(name)))
            blocked = true;
    }
}

// Replace each start and end tag in html with what fn returns for it, given the
// tag as written and where it starts.
export function replaceTags(html, fn) {
    let out = "";
    let copied = 0; // how much of html is in out
    let at = 0;
    const open = [];
    while ((at = html.indexOf("<", at)) >= 0) {
        if (html.startsWith("<!--", at)) {
            at = commentEnd(html, at);
            continue;
        }
        const top = open[open.length - 1];
        if (top && top.ns != "html" && html.startsWith("<![CDATA[", at)) {
            const close = html.indexOf("]]>", at);
            at = close < 0 ? html.length : close + 3;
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
        const read = readTag(html, nameEnd);
        if (!read) break;
        const { end } = read;

        const tag = html.slice(at, end);
        const replacement = fn(tag, at);
        if (replacement !== tag) {
            out += html.slice(copied, at) + replacement;
            copied = end;
        }
        at = end;

        const name = html.slice(nameStart, nameEnd).toLowerCase();
        if (closing) {
            endTag(open, name);
            continue;
        }
        if (!startTag(open, name, read) || !TEXT_ONLY.has(name)) continue;
        // unless rewriting it closed it, as is done to a self-closed <iframe/>
        if (replacement !== tag && replacement.toLowerCase().endsWith(`</${name}>`)) {
            endTag(open, name);
            continue;
        }
        at = textEnd(html, at, name);
    }
    return out + html.slice(copied);
}
