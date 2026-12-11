// src/editor/src/style.js
//
// Reading and writing inline CSS (style="...") for the formatting the toolbar
// sets: text colour, highlight, font size, alignment and indent.
//
// A style attribute is handled as an ordered list of [property, value]
// declarations, so the declarations the toolbar doesn't touch (an old entry's
// border, padding, font-family, ...) come back out in the order they were in.
//
// Authors:
//     Mark Smith <mark@qq.is>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself.  For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

// Split a style attribute into declarations. Semicolons inside quotes or
// parentheses (url(...;...)) don't end a declaration. Returns null if the text
// isn't plain "prop: value; ..." (an unbalanced quote, a declaration without a
// colon), so callers can leave anything odd alone.
export function parseStyle(text) {
    const decls = [];
    let current = "";
    let quote = null;
    let depth = 0;
    const flush = () => {
        const part = current.trim();
        current = "";
        if (!part) return true;
        const colon = part.indexOf(":");
        if (colon <= 0) return false;
        const prop = part.slice(0, colon).trim().toLowerCase();
        const value = part.slice(colon + 1).trim();
        if (!/^-?[a-z][a-z-]*$/.test(prop) || !value) return false;
        decls.push([prop, value]);
        return true;
    };
    const src = String(text || "");
    for (let i = 0; i < src.length; i++) {
        const ch = src[i];
        if (quote) {
            if (ch == quote) quote = null;
        } else if (ch == '"' || ch == "'") {
            quote = ch;
        } else if (ch == "(") {
            depth++;
        } else if (ch == ")") {
            if (depth) depth--;
        } else if (ch == ";" && !depth) {
            if (!flush()) return null;
            continue;
        }
        current += ch;
    }
    if (quote || depth) return null;
    if (!flush()) return null;
    return decls;
}

export function formatStyle(decls) {
    return decls.map(([prop, value]) => prop + ": " + value + ";").join(" ");
}

export function getStyleProp(decls, prop) {
    for (let i = decls.length - 1; i >= 0; i--) if (decls[i][0] == prop) return decls[i][1];
    return null;
}

// A copy of decls with prop set to value (or removed, for a null value). The
// first declaration of prop keeps its place; any repeats are dropped.
export function setStyleProp(decls, prop, value) {
    const out = [];
    let placed = false;
    decls.forEach((decl) => {
        if (decl[0] != prop) return out.push(decl);
        if (!placed && value != null) out.push([prop, value]);
        placed = true;
    });
    if (!placed && value != null) out.push([prop, value]);
    return out;
}

// Change one style property inside a node's preserved attributes (`extra`).
// Returns the new extra object (null when nothing is left), or undefined if
// the existing style attribute can't be safely edited.
export function extraWithStyle(extra, prop, value, alsoRemove) {
    const attrs = Object.assign({}, extra || {});
    const decls = parseStyle(attrs.style);
    if (!decls) return undefined;
    const next = setStyleProp(decls, prop, value);
    if (next.length) attrs.style = formatStyle(next);
    else delete attrs.style;
    (alsoRemove || []).forEach((name) => delete attrs[name]);
    return Object.keys(attrs).length ? attrs : null;
}

export function styleOfExtra(extra) {
    return (extra && parseStyle(extra.style)) || [];
}

// The properties the text-style mark models. A <span style="..."> made of only
// these becomes that mark (editable from the toolbar); anything else stays a
// generic span.
export const TEXT_STYLE_PROPS = {
    color: "color",
    "background-color": "background",
    "font-size": "fontSize",
};

// The properties the toolbar sets on a block, and all it sets anywhere.
export const BLOCK_STYLE_PROPS = ["text-align", "margin-left"];
export const FORMAT_PROPS = [...Object.keys(TEXT_STYLE_PROPS), ...BLOCK_STYLE_PROPS];
// And what a mixed wrapper's style may hold: those, and inherited fonts.
export const WRAPPER_PROPS = [...FORMAT_PROPS, "font-family", "font-weight", "font-style"];

// What the browser itself would apply from a style attribute, as [property,
// value] pairs. Unlike parseStyle this reads comments and escapes as the page
// will, and leaves out what the browser ignores (*zoom:1).
export function appliedStyle(text) {
    // In an inert document, so nothing set on it can load.
    const inert = document.createElement("template").content.ownerDocument;
    const probe = inert.createElement("div");
    probe.style.cssText = text || "";
    return Array.from(probe.style, (prop) => [prop, probe.style.getPropertyValue(prop)]);
}

export function appliesOnly(text, props) {
    return appliedStyle(text).every(([prop]) => props.includes(prop));
}

// The alignments the toolbar sets.
export const ALIGNMENTS = ["left", "center", "right", "justify"];

// An attribute name the editor can carry: import keeps an element with any other
// as literal HTML (serialize.js).
export const ATTR_NAME = /^[a-zA-Z_:][-a-zA-Z0-9_:.]*$/;

// A mixed wrapper's `extra`, as attributes an element can be given. Pasting can
// rebuild a wrapper from the clipboard's record of it, which may hold anything.
export function wrapperAttrs(extra) {
    const attrs = Object.create(null);
    if (!extra || typeof extra != "object" || Array.isArray(extra)) return attrs;
    for (const name of Object.keys(extra)) {
        const value = extra[name];
        if (ATTR_NAME.test(name) && typeof value == "string") attrs[name] = value;
    }
    return attrs;
}

// The direction a dir="..." sets, if it names one.
export function wrapperDirection(extra) {
    const dir = String((extra && extra.dir) || "").toLowerCase();
    return dir == "rtl" || dir == "ltr" ? dir : null;
}

// How a mixed wrapper is shown in the editor: the formatting in its style, and
// where that sets no text-align, the one an old align="..." or dir="rtl" gives.
export function wrapperStyle(extra) {
    const decls = appliedStyle(extra && extra.style).filter(([prop]) =>
        WRAPPER_PROPS.includes(prop)
    );
    if (!extra || getStyleProp(decls, "text-align")) return decls;
    const align = String(extra.align || "").toLowerCase();
    if (ALIGNMENTS.includes(align)) decls.push(["text-align", align]);
    else if (wrapperDirection(extra) == "rtl") decls.push(["text-align", "right"]);
    return decls;
}

// Values that follow the direction of the text. On a top-level element the
// CSS-wide keywords come to the same as "start".
const FROM_START = ["start", "initial", "inherit", "unset", "revert", "revert-layer"];

// The alignment a mixed wrapper is seen to have, as one the toolbar sets, or
// null if it has none of its own.
export function wrapperAlignment(extra) {
    const rtl = wrapperDirection(extra) == "rtl";
    let align = getStyleProp(wrapperStyle(extra), "text-align");
    if (FROM_START.includes(align)) align = rtl ? "right" : "left";
    else if (align == "end") align = rtl ? "left" : "right";
    return ALIGNMENTS.includes(align) ? align : null;
}

// The text-style attributes a style attribute stands for, or null if it holds
// anything else. A repeated property or !important is refused too: the mark
// keeps one plain value per property, so it couldn't say the same thing.
export function textStyleFromCSS(text) {
    const decls = parseStyle(text);
    if (!decls || !decls.length) return null;
    const attrs = { color: null, background: null, fontSize: null };
    for (const [prop, value] of decls) {
        const name = TEXT_STYLE_PROPS[prop];
        if (!name || attrs[name] != null || /!\s*important/i.test(value)) return null;
        attrs[name] = value;
    }
    return attrs;
}

// Values a person can type for a font size: a number with a CSS unit, or one
// of the size keywords. Kept to these so the style the cleaner sees is plain.
const SIZE_KEYWORDS = [
    "xx-small",
    "x-small",
    "small",
    "medium",
    "large",
    "x-large",
    "xx-large",
    "smaller",
    "larger",
];

export function normalizeFontSize(text) {
    const value = String(text || "")
        .trim()
        .toLowerCase();
    if (SIZE_KEYWORDS.indexOf(value) >= 0) return value;
    const m = /^(\d{1,4}(?:\.\d{1,3})?)\s*(px|pt|em|rem|%)?$/.exec(value);
    if (!m || +m[1] == 0) return null;
    return m[1] + (m[2] || "px");
}

// Colours come from the browser's colour picker, which always gives #rrggbb.
export function normalizeColor(text) {
    const value = String(text || "").trim();
    return /^#[0-9a-fA-F]{6}$/.test(value) ? value.toLowerCase() : null;
}
