// src/editor/src/schema.js
//
// Document schema for the Dreamwidth rich text editor.
//
// The document serializes to plain HTML plus Dreamwidth's special tags, so
// every node/mark here corresponds directly to markup the server-side cleaner
// (LJ::CleanHTML) understands under the rte1 format. DW-specific pieces:
//
//   cut         — <cut text="...">...</cut>, nestable
//   user        — <user name="..." site="...">, an inline atom
//   details     — <details><summary>...</summary>...</details>
//   html_block  — a literal-HTML escape hatch; its text content is emitted
//                 verbatim (for embeds, polls, tables the table nodes can't
//                 hold exactly, and anything else the schema doesn't model)
//
// Tables come from prosemirror-tables, and text_style carries the toolbar's
// text color, highlight and size as <span style="...">. Alignment and indent
// are text-align and margin-left in a block's preserved style (commands.js).
//
// Existing entries contain plenty of markup the editor has no toolbar button
// for (<span style>, <font>, <center>, <a name>, class="...", ...). Opening
// one must not silently drop any of it, so the schema carries it through:
//
//   extra          — a node/mark attribute holding every HTML attribute the
//                    schema doesn't model itself (class, style, id, align...)
//   html_textblock — <div>, <center>, ... holding inline content
//   html_container — <div>, <center>, ... holding blocks
//   html_mixed     — a <div> or <center> whose loose lines sit among blocks;
//                    the lines are "bare" paragraphs, unwrapped again on export
//   html_mark      — <span>, <font>, <small>, <a name>, ... around inline text
//   html_inline    — an empty inline element (<a name="x"></a>) kept verbatim
//
// These generic pieces and the `extra` attributes are only ever produced by
// serialize.js's import pre-pass, which stashes the original tag and
// attributes on placeholder elements (data-dw-tag / data-dw-x). The parseDOM
// rules below read those placeholders and nothing else, so pasting arbitrary
// web content still gets the clean, schema-only treatment.
//
// Authors:
//     Mark Smith <mark@qq.is>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself.  For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

import { DOMSerializer, Schema } from "prosemirror-model";
import { tableNodes } from "prosemirror-tables";
import {
    parseStyle,
    formatStyle,
    textStyleFromCSS,
    wrapperAttrs,
    wrapperStyle,
    wrapperDirection,
    ALIGNMENTS,
    BLOCK_STYLE_PROPS,
    TEXT_STYLE_PROPS,
} from "./style.js";

// Serialization mode. exportHTML sets raw = true while producing the stored
// markup; for the live editor view event-handler attributes (onclick=...) are
// left off so opening somebody else's entry can't run script in the editor.
export const render = { raw: false };

// HTML tags the html_* pieces may use. Import only ever stores tags from these
// lists, and toDOM re-checks, so a corrupted attribute can't mint arbitrary
// elements.
export const GENERIC_BLOCK_TAGS = [
    "div",
    "center",
    "section",
    "article",
    "aside",
    "header",
    "footer",
    "nav",
    "main",
    "figure",
    "figcaption",
    "address",
];

export const GENERIC_INLINE_TAGS = [
    "span",
    "font",
    "small",
    "big",
    "tt",
    "kbd",
    "samp",
    "cite",
    "abbr",
    "acronym",
    "q",
    "mark",
    "ins",
    "del",
    "dfn",
    "var",
    "bdo",
    "bdi",
    "time",
    "data",
    "nobr",
    // Unlinked anchors (<a name>) and styled variants of the modeled marks.
    "a",
    "em",
    "i",
    "strong",
    "b",
    "u",
    "s",
    "strike",
    "code",
    "sub",
    "sup",
];

const BLOCK_SET = new Set(GENERIC_BLOCK_TAGS);
const INLINE_SET = new Set(GENERIC_INLINE_TAGS);

const EVENT_ATTR = /^on/i;

// The server's cleaner drops any attribute whose value (ignoring whitespace)
// contains one of these schemes (LJ::CleanHTML::clean). The live editor view
// never goes through the cleaner, so it applies the same rule before putting
// an imported attribute on a real element -- an old entry's href="javascript:..."
// must not become a live link in the editor. The stored markup is untouched.
const UNSAFE_VALUE = /(?:jscript|livescript|javascript|vbscript|^about|data):/i;

export function safeForView(value) {
    return !UNSAFE_VALUE.test(String(value).replace(/[\s\x0b\x00]+/g, ""));
}

// Set an attribute for the live view only if it's safe; for export, always.
function viewAttr(attrs, name, value) {
    if (render.raw || safeForView(value)) attrs[name] = value;
    return attrs;
}

// Add a node's preserved attributes to a toDOM attribute object.
function withExtra(attrs, extra) {
    if (extra) {
        Object.keys(extra).forEach((name) => {
            if (!render.raw && (EVENT_ATTR.test(name) || !safeForView(extra[name]))) return;
            if (!Object.prototype.hasOwnProperty.call(attrs, name)) {
                Object.defineProperty(attrs, name, {
                    value: extra[name],
                    enumerable: true,
                    configurable: true,
                    writable: true,
                });
            }
        });
    }
    return attrs;
}

// Read the attributes serialize.js stashed on an element during import.
function readExtra(dom) {
    const raw = dom.getAttribute("data-dw-x");
    if (!raw) return null;
    try {
        const extra = JSON.parse(raw);
        return extra && typeof extra == "object" && Object.keys(extra).length ? extra : null;
    } catch (e) {
        return null;
    }
}

function extraOf(dom) {
    return { extra: readExtra(dom) };
}

// Markup copied out of the editor (or another page) and pasted back in never
// went through the import pre-pass, so it has real attributes rather than
// stashed ones. Tables keep the attributes that shape them, and paragraphs
// and headings keep their alignment and indent, so copying within the editor
// doesn't strip what its own toolbar set.
const PASTED_TABLE_ATTRS = [
    "class",
    "summary",
    "title",
    "dir",
    "lang",
    "frame",
    "rules",
    "border",
    "cellpadding",
    "cellspacing",
    "width",
    "height",
    "style",
    "bgcolor",
    "align",
    "valign",
];

function tableExtra(dom) {
    const stashed = readExtra(dom);
    if (stashed) return stashed;
    const extra = {};
    PASTED_TABLE_ATTRS.forEach((name) => {
        if (dom.hasAttribute(name)) extra[name] = dom.getAttribute(name);
    });
    return Object.keys(extra).length ? extra : null;
}

function blockExtra(dom) {
    const stashed = readExtra(dom);
    if (stashed) return stashed;
    const decls = (parseStyle(dom.getAttribute("style")) || []).filter(
        ([prop]) => BLOCK_STYLE_PROPS.includes(prop)
    );
    // The legacy align attribute is the same alignment; an inline text-align wins.
    const align = (dom.getAttribute("align") || "").trim().toLowerCase();
    if (ALIGNMENTS.includes(align) && !decls.some(([prop]) => prop == "text-align")) {
        decls.push(["text-align", align]);
    }
    return decls.length ? { style: formatStyle(decls) } : null;
}

const EXTRA = { extra: { default: null } };

const BLOCK_CHILDREN =
    "address,article,aside,blockquote,center,details,div,dl,fieldset,figure,footer,form," +
    "h1,h2,h3,h4,h5,h6,header,hr,li,main,nav,ol,p,pre,section,table,ul";

// A pasted <div align=...> holding only inline content is a line of aligned
// text. Without a rule of its own, a plain <div> is dropped and its alignment
// with it.
function alignedDivAttrs(dom) {
    if (!ALIGNMENTS.includes((dom.getAttribute("align") || "").trim().toLowerCase()))
        return false;
    if (Array.from(dom.attributes).some((a) => a.name.indexOf("data-dw-") == 0)) return false;
    if (dom.querySelector(BLOCK_CHILDREN)) return false;
    return { extra: blockExtra(dom) };
}

const SUMMARY_BLOCKS = "address,blockquote,center,div,h1,h2,h3,h4,h5,h6,li,ol,p,pre,ul";

// Pasted <details> with no summary, or blocks in it, would otherwise have the
// hidden text parsed as the summary, or the summary's as hidden.
function withSummary(dom) {
    const copy = dom.cloneNode(true);
    const summary =
        Array.from(copy.children).find((child) => child.localName == "summary") ||
        copy.ownerDocument.createElement("summary");
    summary
        .querySelectorAll(SUMMARY_BLOCKS)
        .forEach((block) => block.replaceWith(...block.childNodes));
    copy.insertBefore(summary, copy.firstChild);
    return copy;
}

// A link mark's identity says which saved <a> it is, so that two links alike in
// every attribute stay two. It is the editor's alone and is never written out:
// each <a> read from HTML gets a new one.
let linkIdentities = 0;

export function newLinkIdentity() {
    return ++linkIdentities;
}

// The identity behind each <a> drawn for the editor. To paste plain text into a
// link, ProseMirror draws the link and reads that same element back, and the
// text has to come out as part of the link it went into.
const drawnLinks = new WeakMap();

function userAttrs(dom) {
    const name =
        dom.getAttribute("name") || dom.getAttribute("user") || dom.getAttribute("comm");
    if (!name) return false;
    // A name supplied via comm= marks a community; otherwise assume a person.
    // ctype is display-only (it picks the chip's head icon) and is never
    // serialized back out -- the server figures out the real type.
    const ctype = dom.getAttribute("comm") ? "C" : "P";
    return { name: name, site: dom.getAttribute("site") || "", ctype: ctype };
}

function genericAttrs(allowed, fallback) {
    return (dom) => {
        const tag = dom.getAttribute("data-dw-tag");
        return { tag: allowed.has(tag) ? tag : fallback, extra: readExtra(dom) };
    };
}

function genericTag(node, allowed, fallback) {
    return allowed.has(node.attrs.tag) ? node.attrs.tag : fallback;
}

const nodes = {
    doc: { content: "block+" },

    // bare: a line of loose text in an html_mixed wrapper. The view keeps the
    // marker so copying and pasting it within the editor does too.
    paragraph: {
        attrs: { extra: { default: null }, bare: { default: false } },
        content: "inline*",
        group: "block",
        parseDOM: [
            {
                tag: "p[data-dw-bare]",
                getAttrs: (dom) => ({ extra: blockExtra(dom), bare: true }),
            },
            { tag: "p", getAttrs: (dom) => ({ extra: blockExtra(dom) }) },
            { tag: "div[align]", getAttrs: alignedDivAttrs },
        ],
        toDOM(node) {
            const attrs = withExtra({}, node.attrs.extra);
            if (!node.attrs.bare) return ["p", attrs, 0];
            if (render.raw) return ["dw-bare", attrs, 0];
            attrs["data-dw-bare"] = "1";
            return ["p", attrs, 0];
        },
    },

    blockquote: {
        attrs: EXTRA,
        content: "block+",
        group: "block",
        defining: true,
        parseDOM: [{ tag: "blockquote", getAttrs: extraOf }],
        toDOM(node) {
            return ["blockquote", withExtra({}, node.attrs.extra), 0];
        },
    },

    horizontal_rule: {
        attrs: EXTRA,
        group: "block",
        parseDOM: [{ tag: "hr", getAttrs: extraOf }],
        toDOM(node) {
            return ["hr", withExtra({}, node.attrs.extra)];
        },
    },

    heading: {
        attrs: { level: { default: 2 }, extra: { default: null } },
        content: "inline*",
        group: "block",
        defining: true,
        parseDOM: [1, 2, 3, 4, 5, 6].map((level) => ({
            tag: "h" + level,
            getAttrs: (dom) => ({ level: level, extra: blockExtra(dom) }),
        })),
        toDOM(node) {
            return ["h" + node.attrs.level, withExtra({}, node.attrs.extra), 0];
        },
    },

    code_block: {
        attrs: EXTRA,
        content: "text*",
        marks: "",
        group: "block",
        code: true,
        defining: true,
        parseDOM: [{ tag: "pre", preserveWhitespace: "full", getAttrs: extraOf }],
        toDOM(node) {
            return ["pre", withExtra({}, node.attrs.extra), ["code", 0]];
        },
    },

    // Dreamwidth cut tag. Rendered in-editor by CutView (nodeviews.js).
    // lead: it starts partway through the paragraph before it, which is the
    // visible start of that paragraph. tail: it ends partway through the
    // paragraph after it. See serialize.js, which splits and rejoins them.
    cut: {
        content: "block+",
        group: "block",
        defining: true,
        // leadSpace/tailSpace: a space at the join, which the paragraph
        // beside it can't hold at its edge.
        attrs: {
            text: { default: "" },
            lead: { default: false },
            tail: { default: false },
            leadSpace: { default: false },
            tailSpace: { default: false },
        },
        parseDOM: [
            {
                tag: "cut",
                getAttrs: (dom) => ({
                    text: dom.getAttribute("text") || "",
                    lead: dom.hasAttribute("data-dw-lead"),
                    tail: dom.hasAttribute("data-dw-tail"),
                    leadSpace: dom.getAttribute("data-dw-lead") == "space",
                    tailSpace: dom.getAttribute("data-dw-tail") == "space",
                }),
            },
            { tag: "lj-cut", getAttrs: (dom) => ({ text: dom.getAttribute("text") || "" }) },
            // FCKeditor-era representation
            { tag: "div.ljcut", getAttrs: (dom) => ({ text: dom.getAttribute("text") || "" }) },
        ],
        toDOM(node) {
            const attrs = {};
            if (node.attrs.text) attrs.text = node.attrs.text;
            if (node.attrs.lead) attrs["data-dw-lead"] = node.attrs.leadSpace ? "space" : "1";
            if (node.attrs.tail) attrs["data-dw-tail"] = node.attrs.tailSpace ? "space" : "1";
            return ["cut", attrs, 0];
        },
    },

    // A collapsible section. loose: the body was stored as blocks; otherwise
    // one plain paragraph is saved as the running text it was (serialize.js).
    // Pasted markup has real attributes, of which `open` is worth keeping.
    details: {
        attrs: { extra: { default: null }, loose: { default: false } },
        content: "details_summary block+",
        group: "block",
        definingForContent: true,
        parseDOM: [
            {
                tag: "details",
                contentElement: withSummary,
                getAttrs: (dom) => ({
                    extra: readExtra(dom) || (dom.hasAttribute("open") ? { open: "" } : null),
                    loose: dom.hasAttribute("data-dw-loose"),
                }),
            },
        ],
        toDOM(node) {
            const attrs = withExtra({}, node.attrs.extra);
            if (node.attrs.loose) attrs["data-dw-loose"] = "1";
            return ["details", attrs, 0];
        },
    },

    details_summary: {
        attrs: EXTRA,
        content: "inline*",
        defining: true,
        isolating: true,
        parseDOM: [{ tag: "summary", getAttrs: extraOf }],
        toDOM(node) {
            return ["summary", withExtra({}, node.attrs.extra), 0];
        },
    },

    // Dreamwidth user/journal link. serialize.js rewrites the conventionally
    // unclosed <user name="..."> into balanced <dw-user> elements before the
    // browser parses them, which is why dw-user appears here.
    user: {
        inline: true,
        group: "inline",
        atom: true,
        draggable: true,
        attrs: { name: {}, site: { default: "" }, ctype: { default: "P" } },
        parseDOM: [
            { tag: "dw-user", getAttrs: userAttrs },
            { tag: "user", getAttrs: userAttrs },
        ],
        toDOM(node) {
            const attrs = { name: node.attrs.name };
            if (node.attrs.site) attrs.site = node.attrs.site;
            return ["user", attrs];
        },
    },

    // Literal HTML block: edited as source text, emitted verbatim on export.
    // serialize.js captures unsupported block markup (tables, polls, embeds,
    // ...) into <dw-html-block> wrappers before parsing.
    html_block: {
        content: "text*",
        marks: "",
        group: "block",
        code: true,
        defining: true,
        isolating: true,
        parseDOM: [{ tag: "dw-html-block", preserveWhitespace: "full" }],
        toDOM() {
            return ["dw-html-block", 0];
        },
    },

    // <div>, <center>, ... whose content is inline (text, <br>, <span>, ...).
    html_textblock: {
        attrs: { tag: { default: "div" }, extra: { default: null } },
        content: "inline*",
        group: "block",
        parseDOM: [
            { tag: "dw-textblock", getAttrs: genericAttrs(BLOCK_SET, "div") },
        ],
        toDOM(node) {
            return [genericTag(node, BLOCK_SET, "div"), withExtra({}, node.attrs.extra), 0];
        },
    },

    // <div>, <center>, ... whose content is other blocks.
    html_container: {
        attrs: { tag: { default: "div" }, extra: { default: null } },
        content: "block+",
        group: "block",
        defining: true,
        parseDOM: [{ tag: "dw-block", getAttrs: genericAttrs(BLOCK_SET, "div") }],
        toDOM(node) {
            return [genericTag(node, BLOCK_SET, "div"), withExtra({}, node.attrs.extra), 0];
        },
    },

    // A <div> with loose lines among its blocks (see serialize.js). Isolating,
    // so editing at its edges can't split it in two or spill its lines out. It
    // stays when its contents are replaced, but text copied out of it doesn't
    // take it along.
    html_mixed: {
        attrs: { tag: { default: "div" }, extra: { default: null } },
        content: "block+",
        group: "block",
        definingAsContext: true,
        isolating: true,
        parseDOM: [{
            tag: "div[data-dw-mixed]",
            getAttrs: (dom) => ({
                tag: dom.getAttribute("data-dw-tag") == "center" ? "center" : "div",
                extra: wrapperAttrs(readExtra(dom)),
            }),
        }],
        // The live view and the clipboard; serialize.js draws it for export.
        // The live element gets formatting and direction only: an imported
        // class or attribute could hide it or stop it being edited. The rest
        // rides in data-dw-x, which copy and paste read.
        toDOM(node) {
            const extra = wrapperAttrs(node.attrs.extra);
            const attrs = { "data-dw-mixed": "1" };
            const decls = wrapperStyle(extra);
            if (node.attrs.tag == "center") {
                attrs["data-dw-tag"] = "center";
                if (!decls.some(([prop]) => prop == "text-align"))
                    decls.push(["text-align", "center"]);
            }
            const style = formatStyle(decls);
            if (style) attrs.style = style;
            const dir = wrapperDirection(extra);
            if (dir) attrs.dir = dir;
            if (Object.keys(extra).length) attrs["data-dw-x"] = JSON.stringify(extra);
            return ["div", attrs, 0];
        },
    },

    // An empty inline element kept verbatim, e.g. <a name="top"></a>. Shown as
    // a small chip (nodeviews.js); exported through the raw-chunk placeholder.
    html_inline: {
        inline: true,
        group: "inline",
        atom: true,
        draggable: true,
        attrs: { html: { default: "" } },
        parseDOM: [
            { tag: "dw-raw-inline", getAttrs: (dom) => ({ html: dom.getAttribute("data-html") || "" }) },
        ],
        toDOM(node) {
            return ["dw-raw-inline", { "data-html": node.attrs.html }];
        },
    },

    image: {
        inline: true,
        group: "inline",
        draggable: true,
        attrs: {
            src: {},
            alt: { default: "" },
            title: { default: "" },
            width: { default: null },
            height: { default: null },
            extra: { default: null },
        },
        parseDOM: [
            {
                tag: "img[src]",
                getAttrs(dom) {
                    return {
                        src: dom.getAttribute("src"),
                        alt: dom.getAttribute("alt") || "",
                        title: dom.getAttribute("title") || "",
                        width: dom.getAttribute("width"),
                        height: dom.getAttribute("height"),
                        extra: readExtra(dom),
                    };
                },
            },
        ],
        toDOM(node) {
            const attrs = viewAttr({}, "src", node.attrs.src);
            if (node.attrs.alt) attrs.alt = node.attrs.alt;
            if (node.attrs.title) attrs.title = node.attrs.title;
            if (node.attrs.width) attrs.width = node.attrs.width;
            if (node.attrs.height) attrs.height = node.attrs.height;
            return ["img", withExtra(attrs, node.attrs.extra)];
        },
    },

    hard_break: {
        attrs: EXTRA,
        inline: true,
        group: "inline",
        selectable: false,
        parseDOM: [{ tag: "br", getAttrs: extraOf }],
        toDOM(node) {
            return ["br", withExtra({}, node.attrs.extra)];
        },
    },

    ordered_list: {
        content: "list_item+",
        group: "block",
        attrs: { start: { default: 1 }, extra: { default: null } },
        parseDOM: [
            {
                tag: "ol",
                getAttrs(dom) {
                    return {
                        start: dom.hasAttribute("start") ? +dom.getAttribute("start") : 1,
                        extra: readExtra(dom),
                    };
                },
            },
        ],
        toDOM(node) {
            const attrs = withExtra({}, node.attrs.extra);
            if (node.attrs.start != 1) attrs.start = node.attrs.start;
            return ["ol", attrs, 0];
        },
    },

    bullet_list: {
        attrs: EXTRA,
        content: "list_item+",
        group: "block",
        parseDOM: [{ tag: "ul", getAttrs: extraOf }],
        toDOM(node) {
            return ["ul", withExtra({}, node.attrs.extra), 0];
        },
    },

    // An item may start with something other than a paragraph (a nested list,
    // an HTML block), so don't insist on one.
    list_item: {
        attrs: EXTRA,
        content: "block+",
        defining: true,
        parseDOM: [{ tag: "li", getAttrs: extraOf }],
        toDOM(node) {
            return ["li", withExtra({}, node.attrs.extra), 0];
        },
    },

    text: { group: "inline" },
};

// Tables (prosemirror-tables). serialize.js only lets a table through as these
// nodes when the editor can represent it exactly -- a plain grid of rows and
// cells, no caption or column groups -- and keeps any other table as an HTML
// block. Every table, row and cell attribute (border, width, bgcolor, style,
// ...) rides along in `extra`. `loose` marks a cell whose stored content was
// already blocks (<td><p>..</p></td>); other cells hold one paragraph for
// editing that is unwrapped again on export, so <td>text</td> stays that way.
const tables = tableNodes({
    tableGroup: "block",
    cellContent: "block+",
    cellAttributes: {
        extra: {
            default: null,
            getFromDOM: tableExtra,
            setDOMAttr: (value, attrs) => withExtra(attrs, value),
        },
        loose: {
            default: false,
            getFromDOM: (dom) => dom.hasAttribute("data-dw-loose") || null,
            setDOMAttr: (value, attrs) => {
                if (value) attrs["data-dw-loose"] = "1";
            },
        },
    },
});

tables.table.attrs = EXTRA;
tables.table.parseDOM = [{ tag: "table", getAttrs: (dom) => ({ extra: tableExtra(dom) }) }];
tables.table.toDOM = (node) => ["table", withExtra({}, node.attrs.extra), ["tbody", 0]];
tables.table_row.attrs = EXTRA;
tables.table_row.parseDOM = [{ tag: "tr", getAttrs: (dom) => ({ extra: tableExtra(dom) }) }];
tables.table_row.toDOM = (node) => ["tr", withExtra({}, node.attrs.extra), 0];
Object.assign(nodes, tables);

// Text colour, highlight and font size, as <span style="...">. Imported only
// from a span whose style holds nothing but these (serialize.js), so
// everything else about a span stays in html_mark. A pasted span is read
// directly; one nested in another pasted span takes on the settings it
// inherited from it, since only one text style can apply to a piece of text.
function textStyleAttrs(attr) {
    return (dom) => {
        const attrs = textStyleFromCSS(dom.getAttribute(attr));
        if (!attrs || attr != "style") return attrs || false;
        for (let node = dom.parentNode; node && node.nodeType == 1; node = node.parentNode) {
            if (node.localName != "span") continue;
            const outer = textStyleFromCSS(node.getAttribute("style"));
            if (!outer) continue;
            Object.keys(attrs).forEach((name) => {
                if (attrs[name] == null) attrs[name] = outer[name];
            });
        }
        return attrs;
    };
}

export function textStyleCSS(attrs) {
    const decls = [];
    Object.keys(TEXT_STYLE_PROPS).forEach((prop) => {
        const value = attrs[TEXT_STYLE_PROPS[prop]];
        if (value) decls.push([prop, value]);
    });
    return formatStyle(decls);
}

const marks = {
    // <span>, <font>, <small>, <a name>, or a modeled tag that carried
    // attributes (<b class="x">). Listed first so it wraps the other marks, which
    // is the right nesting for an element that sat outside them. One that sat
    // inside a modeled mark (<strong><span style=...>) is an html_mark_inner,
    // listed last, so the stored nesting comes back the same -- otherwise a
    // normal-weight span inside <strong> would come out wrapping it, and bold.
    html_mark: {
        attrs: { tag: { default: "span" }, extra: { default: null } },
        excludes: "",
        parseDOM: [
            {
                tag: "dw-inline:not([data-dw-inner])",
                getAttrs: genericAttrs(INLINE_SET, "span"),
            },
        ],
        toDOM(mark) {
            return [genericTag(mark, INLINE_SET, "span"), withExtra({}, mark.attrs.extra), 0];
        },
    },

    link: {
        attrs: {
            href: {},
            title: { default: null },
            extra: { default: null },
            identity: { default: null },
        },
        inclusive: false,
        parseDOM: [
            {
                tag: "a[href]",
                getAttrs(dom) {
                    return {
                        href: dom.getAttribute("href"),
                        title: dom.getAttribute("title"),
                        extra: readExtra(dom),
                        identity: drawnLinks.get(dom) || newLinkIdentity(),
                    };
                },
            },
        ],
        toDOM(mark) {
            const attrs = viewAttr({}, "href", mark.attrs.href);
            if (mark.attrs.title) attrs.title = mark.attrs.title;
            const spec = ["a", withExtra(attrs, mark.attrs.extra), 0];
            // Export builds in an inert document of the serializer's own.
            if (render.raw) return spec;
            const drawn = DOMSerializer.renderSpec(document, spec);
            drawnLinks.set(drawn.dom, mark.attrs.identity);
            return drawn;
        },
    },

    // Sits inside links, so a colour applied to linked text shows (a link's
    // own colour would otherwise win), and outside the other marks.
    text_style: {
        attrs: {
            color: { default: null },
            background: { default: null },
            fontSize: { default: null },
        },
        parseDOM: [
            { tag: "dw-style", getAttrs: textStyleAttrs("data-style") },
            { tag: "span[style]", getAttrs: textStyleAttrs("style") },
        ],
        toDOM(mark) {
            const attrs = {};
            const css = textStyleCSS(mark.attrs);
            if (css && (render.raw || safeForView(css))) attrs.style = css;
            return ["span", attrs, 0];
        },
    },

    em: {
        parseDOM: [{ tag: "i" }, { tag: "em" }, { style: "font-style=italic" }],
        toDOM() {
            return ["em", 0];
        },
    },

    strong: {
        parseDOM: [
            { tag: "strong" },
            // Work around Google Docs et al. misusing <b> as a wrapper with
            // font-weight: normal (same trick as prosemirror-schema-basic).
            { tag: "b", getAttrs: (dom) => dom.style.fontWeight != "normal" && null },
            {
                style: "font-weight",
                getAttrs: (value) => /^(bold(er)?|[5-9]\d{2,})$/.test(value) && null,
            },
        ],
        toDOM() {
            return ["strong", 0];
        },
    },

    underline: {
        parseDOM: [{ tag: "u" }, { style: "text-decoration=underline" }],
        toDOM() {
            return ["u", 0];
        },
    },

    strike: {
        parseDOM: [
            { tag: "s" },
            { tag: "strike" },
            { tag: "del" },
            { style: "text-decoration=line-through" },
        ],
        toDOM() {
            return ["s", 0];
        },
    },

    code: {
        parseDOM: [{ tag: "code" }],
        toDOM() {
            return ["code", 0];
        },
    },

    sub: {
        parseDOM: [{ tag: "sub" }],
        toDOM() {
            return ["sub", 0];
        },
    },

    sup: {
        parseDOM: [{ tag: "sup" }],
        toDOM() {
            return ["sup", 0];
        },
    },

    // See html_mark: the same thing, but nested inside the modeled marks.
    html_mark_inner: {
        attrs: { tag: { default: "span" }, extra: { default: null } },
        excludes: "",
        parseDOM: [
            { tag: "dw-inline[data-dw-inner]", getAttrs: genericAttrs(INLINE_SET, "span") },
        ],
        toDOM(mark) {
            return [genericTag(mark, INLINE_SET, "span"), withExtra({}, mark.attrs.extra), 0];
        },
    },
};

export const schema = new Schema({ nodes, marks });
