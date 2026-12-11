// src/editor/src/serialize.js
//
// HTML import/export for the Dreamwidth rich text editor.
//
// Import: stored entry HTML -> ProseMirror document. The browser's parser
// builds a DOM, then a pre-pass rewrites it so that nothing the schema can't
// model is lost:
//   1. Dreamwidth's <user name="..."> tag is conventionally unclosed, so the
//      browser parser would swallow everything after it as children. We
//      rewrite it to a balanced <dw-user> placeholder first (remembering
//      whether it was spelled <user> or <lj>).
//   2. Block markup the schema doesn't model (polls, embeds, tables the table
//      nodes can't hold exactly, ...) and any element we have no model for is
//      captured verbatim: as a <dw-html-block> (an editable literal-HTML
//      block), or as a <dw-raw-inline> when it sits inside running text.
//   3. <div>, <center>, <span>, <font>, <small>, <a name>, ... become
//      <dw-block>/<dw-textblock>/<dw-inline> placeholders that remember the
//      original tag and attributes; every other attribute the schema doesn't
//      model (class, style, id, align, ...) is stashed in data-dw-x.
//   4. <span>s setting an absolute font size around blocks, or inside one
//      another, are replaced by one around each run of text; see
//      flattenFontSizes.
//   5. A <font>, <b>, ... around blocks hands its formatting to them; see
//      pushWrappers.
//   6. A top-level <div> or <center>, or a table cell, mixing lines of text
//      with blocks (old-editor markup) keeps the text editable; see
//      isMixedWrapper.
//
// Export: ProseMirror document -> HTML string. Raw chunks are emitted verbatim
// via placeholder substitution (DOMSerializer alone can't emit raw markup),
// and </user> close tags are stripped to match site convention.
//
// Both directions build their DOM in an inert document (a <template>'s, or one
// of their own), never the page's: an <img> created in the page's document is
// fetched even while detached, and the anonymous comment editor must not fetch
// the images it holds.
//
// A load -> export round trip is meant to be lossless for anything the user
// didn't touch. "Lossless" is semantic: whitespace is normalized, <b>/<i>
// become <strong>/<em>, and loose top-level text gets wrapped in <p>.
//
// Authors:
//     Mark Smith <mark@qq.is>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself.  For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

import { DOMParser as PMDOMParser, DOMSerializer } from "prosemirror-model";
import { render, safeForView, GENERIC_BLOCK_TAGS, GENERIC_INLINE_TAGS } from "./schema.js";
import {
    parseStyle,
    formatStyle,
    appliedStyle,
    textStyleFromCSS,
    appliesOnly,
    wrapperAttrs,
    wrapperDirection,
    getStyleProp,
    ALIGNMENTS,
    ATTR_NAME,
    BLOCK_STYLE_PROPS,
    WRAPPER_PROPS,
    TEXT_STYLE_PROPS,
} from "./style.js";

// Block-level markup we preserve as literal HTML rather than parse lossily.
// Dreamwidth's own block tags are here too: polls and embeds round-trip as
// source until they grow dedicated nodes.
const RAW_BLOCK_TAGS = new Set([
    "table",
    "form",
    "iframe",
    "object",
    "embed",
    "style",
    "script",
    "noscript",
    "textarea",
    "select",
    "input",
    "button",
    "audio",
    "video",
    "canvas",
    "svg",
    "math",
    "map",
    "dl",
    "fieldset",
    "marquee",
    "poll",
    "lj-poll",
    "site-embed",
    "lj-embed",
    "lj-raw",
    "raw-code",
]);

const KNOWN_BLOCK_TAGS = new Set([
    "p",
    "blockquote",
    "hr",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "pre",
    "ol",
    "ul",
    "li",
    "cut",
    "lj-cut",
    "details",
]);

const GENERIC_BLOCK = new Set(GENERIC_BLOCK_TAGS);

// Inline marks the schema models directly; with attributes they become
// generic html_marks instead so the attributes survive.
const MODELED_MARK_TAGS = new Set([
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
]);

// summary is here so a cut tag beside one doesn't take it for loose text.
const BLOCKISH = new Set([
    ...KNOWN_BLOCK_TAGS,
    ...GENERIC_BLOCK_TAGS,
    ...RAW_BLOCK_TAGS,
    "summary",
]);
const BLOCKISH_SELECTOR = Array.from(BLOCKISH).join(",");

// Parents inside which an unmodeled element is part of running text.
const INLINE_PARENTS = new Set([
    ...GENERIC_INLINE_TAGS,
    "p",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "li",
    "summary",
    "a",
    "dw-textblock",
    "dw-inline",
    "dw-style",
    "dw-user",
]);

// Marks the placeholders import makes, so that one somebody wrote in an entry
// is never taken for ours. Chosen for each source, as a name it doesn't use.
// It is repeated in every placeholder, so it stays short: one pass notes the
// numbers the source has after the name, and a free one is taken.
let madeHere = "data-dw-made";

// Returns the name, for pastefilter.js, which makes placeholders of its own for
// restoreUserTags to undo.
export function chooseMark(source) {
    const taken = new Set();
    const marker = /data-dw-made(\d*)/gi;
    let match;
    while ((match = marker.exec(source)) !== null) taken.add(match[1]);
    let number = "";
    for (let i = 0; taken.has(number); i++) number = String(i);
    return (madeHere = "data-dw-made" + number);
}

// A tag's attributes as the browser's tokenizer reads them, so that a quoted
// value may hold ">". Names and unquoted values can't be split, which keeps a
// failed match from backtracking.
const SP = " \\t\\n\\f\\r";
const ATTR_VALUE = `"[^"]*"|'[^']*'|[^${SP}>"'][^${SP}>]*(?![^${SP}>])|(?=>)`;
const TAG_BODY =
    `(?:[${SP}/]|[^${SP}/>][^${SP}/>=]*(?![^${SP}/>=])` +
    `(?:[${SP}]*=[${SP}]*(?:${ATTR_VALUE})|(?![${SP}]*=)))*`;

// A pattern for one pass, left to right, over everything "<" can start, looking
// for the wanted tags. Whatever the browser doesn't read as a tag there is
// passed over whole first. The first capture group is taken; wanted patterns
// number theirs from 2.
function tagScan(...wanted) {
    return new RegExp(
        [
            // Comments, and what the browser reads as one.
            "<!--(?:-?>|[\\s\\S]*?(?:--!?>|$))",
            "<(?:[!?]|/(?![a-z]))[^>]*(?:>|$)",
            // Elements holding text rather than markup, closed or not.
            `<(script|style|textarea|xmp|title|iframe|noembed|noframes)(?![^${SP}/>])` +
                `${TAG_BODY}>[\\s\\S]*?(?:</\\1(?![^${SP}/>])(?:${TAG_BODY}>|[\\s\\S]*$)|$)`,
            `<plaintext(?![^${SP}/>])[\\s\\S]*$`,
            ...wanted,
            // A tag never finished takes the rest.
            "</?[a-z][\\s\\S]*$",
        ].join("|"),
        "gi"
    );
}

// Any other tag, to be passed over whole.
const ANY_TAG = `</?[a-z][^${SP}/>]*(?![^${SP}/>])${TAG_BODY}>`;

const USER_SCAN = tagScan(`<(user|lj)(?=[${SP}/>])(${TAG_BODY})>`, ANY_TAG);

// Rewrite DW user tags into balanced placeholder elements the browser can
// parse without swallowing trailing content. Handles <user name= >,
// <lj user= >, <lj comm= >, optional self-closing slashes, and stray close
// tags. The original tag name rides along so restoreUserTags can undo this
// inside raw chunks.
function balanceUserTags(html) {
    return html.replace(USER_SCAN, (m, raw, tag, attrs) => {
        if (!tag) return /^<\/(?:lj|user)>$/i.test(m) ? "" : m;
        // The tag's own spelling is the mark's value, so the placeholder adds
        // no attribute that one of the tag's own could collide with.
        return (
            "<dw-user " + madeHere + '="' + tag.toLowerCase() + '"' +
            attrs.replace(/\/$/, "") + "></dw-user>"
        );
    });
}

// A posted poll is stored as a placeholder tag, <poll-123>, which is never
// closed (LJ::Poll expands it, matching exactly this spelling). A browser
// would take it for an element still open and put everything after it inside,
// so it's swapped for a closed placeholder before parsing.
function balancePollTags(html) {
    return html.replace(
        /<((?:lj-)?poll-\d+)>/g,
        (m, tag) => '<dw-poll-ref data-dw-tag="' + tag + '"></dw-poll-ref>'
    );
}

// ---- Cut tags ------------------------------------------------------------
//
// A cut can start in the middle of a paragraph and end paragraphs later:
//
//     <p>Visible, and then <cut text="More">hidden.</p><p>Also hidden.</p></cut>
//
// The site handles that (its cleaner reads tags, not a tree), but a browser
// would close the cut at the first </p> and leave the rest of the hidden text
// out in the open. So each cut tag is swapped for an empty marker element
// before parsing, and the markers are paired up afterwards; the range between
// them becomes the cut, splitting the paragraphs it starts and ends in.
//
// In the editor a cut is a box. One that starts partway through a paragraph
// is "lead"-joined to the paragraph before it (the visible start), and one
// that ends partway through is "tail"-joined to the paragraph after it (the
// visible rest). exportHTML joins them back up.

// Only real cut tags are replaced, so a "<cut>" in an attribute value or a
// <textarea> is left alone.
const CUT_TAG = tagScan(`<(/?)(lj-)?cut(?![^${SP}/>])(${TAG_BODY})>`, ANY_TAG);

// A cut tag in a table outside any cell (around whole rows), or one that
// starts in one cell and ends in another, can't be kept in a tree: a
// browser moves a stray <cut> out in front of the table, so the rows it hid
// would be saved visible. The site's cleaner reads tags, so it hides them.
// Such a table is kept as it was written, as an HTML block. (A cut inside
// a single cell is fine and stays editable.)
const TABLE_SCAN = tagScan(`<(/?)([a-z][^${SP}/>]*)(?![^${SP}/>])${TAG_BODY}>`);

let keptTables = [];

function keepTablesWithStrayCuts(html) {
    const stack = [];
    const bad = [];
    const endCell = (t) => {
        if (t.inCell && t.cuts != 0) t.bad = true;
        t.inCell = false;
        t.cuts = 0;
    };
    let m;
    TABLE_SCAN.lastIndex = 0;
    while ((m = TABLE_SCAN.exec(html))) {
        if (!m[3]) continue;
        const name = m[3].toLowerCase();
        const close = !!m[2];
        const t = stack[stack.length - 1];
        if (name == "table") {
            if (!close) stack.push({ start: m.index, inCell: false, cuts: 0, bad: false });
            else if (t) {
                endCell(t);
                stack.pop();
                if (t.bad) bad.push([t.start, m.index + m[0].length]);
            }
        } else if (!t) {
            continue;
        } else if (name == "td" || name == "th") {
            endCell(t);
            if (!close) t.inCell = true;
        } else if (name == "tr" || name == "tbody" || name == "thead" || name == "tfoot") {
            endCell(t);
        } else if (name == "cut" || name == "lj-cut") {
            if (!t.inCell) t.bad = true;
            else if ((t.cuts += close ? -1 : 1) < 0) t.bad = true;
        }
    }
    // A table never closed runs to the end.
    stack.forEach((t) => {
        endCell(t);
        if (t.bad) bad.push([t.start, html.length]);
    });
    // Outermost first; a kept table includes any inside it.
    bad.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    let out = "";
    let at = 0;
    bad.forEach(([start, end]) => {
        if (start < at) return;
        out += html.slice(at, start);
        out += "<dw-kept-table " + madeHere + '="" data-key="' + keptTables.length + '">';
        out += "</dw-kept-table>";
        keptTables.push(html.slice(start, end));
        at = end;
    });
    return out + html.slice(at);
}

function markCutTags(html) {
    return html.replace(CUT_TAG, (m, raw, close, lj, attrs) => {
        if (raw || attrs === undefined) return m;
        const tag = (lj || "") + "cut";
        if (close) return '<dw-cut-close data-dw-tag="' + tag + '"></dw-cut-close>';
        return (
            '<dw-cut-open data-dw-tag="' +
            tag +
            '" data-dw-attrs="' +
            attrs.replace(/&/g, "&amp;").replace(/"/g, "&quot;") +
            '"></dw-cut-open>'
        );
    });
}

function isParagraph(node) {
    return !!node && node.nodeType == 1 && node.localName == "p";
}

// Anything a reader would see: text that isn't just whitespace, or an element.
function hasContent(node) {
    return Array.from(node.childNodes).some((child) =>
        child.nodeType == 1 ? true : child.nodeType == 3 && /[^ \t\n\r\f]/.test(child.data)
    );
}

// Whether a paragraph's text ends (or starts) with whitespace. The editor
// trims a paragraph's edges, so a join point's space is kept on the cut.
function edgeSpace(el, atEnd) {
    return (atEnd ? /[ \t\n\r\f]$/ : /^[ \t\n\r\f]/).test(el.textContent);
}

function setJoin(cut, side, para) {
    cut.setAttribute("data-dw-" + side, edgeSpace(para, side == "lead") ? "space" : "1");
}

// The child of `ancestor` that `node` is inside.
function childOf(ancestor, node) {
    while (node && node.parentNode != ancestor) node = node.parentNode;
    return node;
}

function cutFromMarker(marker) {
    const tpl = document.createElement("template");
    tpl.innerHTML = "<" + marker.getAttribute("data-dw-tag") + marker.getAttribute("data-dw-attrs") + ">";
    const parsed = tpl.content.firstChild;
    const cut = marker.ownerDocument.createElement("cut");
    if (parsed && parsed.nodeType == 1)
        Array.from(parsed.attributes).forEach((a) => {
            if (a.name.indexOf("data-dw-") == 0) return;
            try {
                cut.setAttribute(a.name, a.value);
            } catch (e) {
                // The parser reads names that aren't allowed to be set, such
                // as a"b; the cut goes without them.
            }
        });
    return cut;
}

// Cuts that crossed element boundaries, and the elements they split.
let splitByCut = new WeakSet();

// Turn each open/close marker pair into a <cut> around what's between them.
// An open without a close runs to the end (as the site treats it); a close
// without an open is dropped.
function pairCutMarkers(root) {
    const pairs = [];
    const stack = [];
    root.querySelectorAll("dw-cut-open, dw-cut-close").forEach((m) => {
        if (m.localName == "dw-cut-open") stack.push(m);
        else if (stack.length) pairs.push([stack.pop(), m]);
        else m.remove();
    });
    while (stack.length) {
        const end = root.ownerDocument.createElement("dw-cut-close");
        root.appendChild(end);
        pairs.push([stack.pop(), end]);
    }

    // Inner cuts first, so each range holds whole cuts by the time it's taken.
    pairs.forEach(([open, close]) => {
        const cut = cutFromMarker(open);
        const range = root.ownerDocument.createRange();
        range.setStartAfter(open);
        range.setEndBefore(close);
        const ancestor = range.commonAncestorContainer;
        const contents = range.extractContents();
        cut.appendChild(contents);
        // List items split out of a list stay in that kind of list.
        if (ancestor.nodeType == 1 && /^[ou]l$/.test(ancestor.localName)) {
            const items = Array.from(cut.childNodes);
            if (items.some((n) => n.nodeType == 1 && n.localName == "li")) {
                const list = ancestor.cloneNode(false);
                items.forEach((n) => list.appendChild(n));
                cut.appendChild(list);
            }
        }

        if (open.parentNode == close.parentNode) {
            open.replaceWith(cut);
            close.remove();
            return;
        }

        // The cut crossed element boundaries, so it goes between the pieces
        // it split, as a sibling of them.
        const before = childOf(ancestor, open);
        const after = childOf(ancestor, close);
        ancestor.insertBefore(cut, before.nextSibling);
        [cut, before, after].forEach((node) => node && splitByCut.add(node));
        open.remove();
        close.remove();
        if (isParagraph(before)) {
            if (hasContent(before)) setJoin(cut, "lead", before);
            else before.remove();
        }
        if (after && isParagraph(after)) {
            if (hasContent(after)) setJoin(cut, "tail", after);
            else after.remove();
        }
        // The pieces of those paragraphs inside the cut that hold nothing.
        [cut.firstChild, cut.lastChild].forEach((piece) => {
            if (isParagraph(piece) && !hasContent(piece) && cut.childNodes.length > 1) piece.remove();
        });
    });
}

// A cut found inside a paragraph (or in a run of loose text) is lifted out of
// it: the text before becomes the lead paragraph, the text after the tail.
function liftCut(cut) {
    const parent = cut.parentNode;
    if (isParagraph(parent)) {
        const tail = parent.cloneNode(false);
        while (cut.nextSibling) tail.appendChild(cut.nextSibling);
        parent.after(cut);
        cut.after(tail);
        if (hasContent(parent)) setJoin(cut, "lead", parent);
        else {
            // Two cuts with nothing between: the first's tail is gone.
            const prev = parent.previousElementSibling;
            if (prev && prev.localName == "cut") prev.removeAttribute("data-dw-tail");
            parent.remove();
        }
        if (hasContent(tail)) setJoin(cut, "tail", tail);
        else tail.remove();
        return;
    }
    // Loose text beside it (an entry with no <p>s): gather the runs of inline
    // content on each side into paragraphs. Already-joined cuts keep theirs.
    if (cut.hasAttribute("data-dw-lead") || cut.hasAttribute("data-dw-tail")) return;
    const run = (step) => {
        const nodes = [];
        for (let n = cut[step]; n && !isBlockish(n); n = n[step]) nodes.push(n);
        return nodes;
    };
    const before = run("previousSibling").reverse();
    const after = run("nextSibling");
    const wrap = (nodes) => {
        const p = cut.ownerDocument.createElement("p");
        nodes[0].before(p);
        nodes.forEach((n) => p.appendChild(n));
        return hasContent(p) ? p : (p.replaceWith(...p.childNodes), null);
    };
    const lead = before.length && wrap(before);
    const tail = after.length && wrap(after);
    if (lead) setJoin(cut, "lead", lead);
    if (tail) setJoin(cut, "tail", tail);
}

// Undo the placeholders for markup captured as a raw chunk, so a table, <user>
// tag or poll placeholder inside it comes back out as written.
export function restoreUserTags(html) {
    const table = new RegExp(
        "<dw-kept-table " + madeHere + '="" data-key="(\\d+)"></dw-kept-table>',
        "g"
    );
    const user = new RegExp(
        "<dw-user " + madeHere + '="(user|lj)"(' + TAG_BODY + ")></dw-user>",
        "g"
    );
    return html
        .replace(table, (m, key) => keptTables[+key])
        .replace(user, (m, tag, attrs) => "<" + tag + attrs + ">")
        .replace(
            /<dw-poll-ref data-dw-tag="((?:lj-)?poll-\d+)"><\/dw-poll-ref>/g,
            (m, tag) => "<" + tag + ">"
        )
        .replace(/(<cut\b[^>]*?) data-dw-(?:lead|tail)="[^"]*"/g, "$1")
        .replace(/(<cut\b[^>]*?) data-dw-(?:lead|tail)="[^"]*"/g, "$1");
}

function rawBlock(html) {
    const block = document.createElement("dw-html-block");
    block.textContent = html;
    return block;
}

function rawInline(html) {
    const span = document.createElement("dw-raw-inline");
    span.setAttribute("data-html", html);
    return span;
}

export function isBlockish(node) {
    if (node.nodeType != 1) return false;
    const tag = node.localName;
    if (BLOCKISH.has(tag)) return true;
    return (
        tag.indexOf("dw-") == 0 &&
        tag != "dw-user" &&
        tag != "dw-inline" &&
        tag != "dw-style" &&
        tag != "dw-raw-inline"
    );
}

function validAttrs(el) {
    for (let i = 0; i < el.attributes.length; i++)
        if (!ATTR_NAME.test(el.attributes[i].name)) return false;
    return true;
}

function allAttrs(el) {
    const attrs = Object.create(null);
    for (const attr of Array.from(el.attributes)) attrs[attr.name] = attr.value;
    return attrs;
}

// Move every attribute the schema doesn't model into data-dw-x, and off the
// element, so the parser's own style/attribute rules never see them.
function stashAttrs(el, modeled) {
    const extra = Object.create(null);
    Array.from(el.attributes).forEach((attr) => {
        if (modeled.indexOf(attr.name) >= 0) return;
        extra[attr.name] = attr.value;
        el.removeAttribute(attr.name);
    });
    if (Object.keys(extra).length) el.setAttribute("data-dw-x", JSON.stringify(extra));
}

function isEmpty(el) {
    return !el.querySelector("*") && el.textContent == "";
}

function hasBlockDescendant(el) {
    return !!el.querySelector(BLOCKISH_SELECTOR);
}

// A <pre> the schema can represent: only text, optionally inside one plain
// <code>. Anything else (links, bold, <br>) would lose its markup in a
// text-only code block.
function isSimplePre(el) {
    return Array.from(el.childNodes).every((child) => {
        if (child.nodeType == 3) return true;
        return (
            child.nodeType == 1 &&
            child.localName == "code" &&
            child.attributes.length == 0 &&
            Array.from(child.childNodes).every((c) => c.nodeType == 3)
        );
    });
}

// Decide what a generic block element (<div>, <center>, ...) becomes from the
// kinds of children it has: only blocks -> a container; only inline content
// -> a textblock; a mix can't be represented without inventing paragraphs, so
// it is kept verbatim.
function classifyBlock(el) {
    return classifyNodes(Array.from(el.childNodes));
}

function classifyNodes(nodes) {
    let blocks = 0;
    let inlines = 0;
    nodes.forEach((child) => {
        if (child.nodeType == 3) {
            if (child.nodeValue.trim() != "") inlines++;
        } else if (child.nodeType == 1) {
            if (isBlockish(child)) blocks++;
            else inlines++;
        }
    });
    if (blocks && inlines) return "raw";
    return blocks ? "container" : "textblock";
}

// Is this element one of the marks the schema models directly (and so ranks
// ahead of or behind the generic marks)?
function isModeledMark(el) {
    if (el.localName == "a") return el.hasAttribute("href");
    if (el.localName == "dw-style") return true;
    return MODELED_MARK_TAGS.has(el.localName) && el.attributes.length == 0;
}

function hasModeledAncestor(el) {
    for (let node = el.parentNode; node && node.nodeType == 1; node = node.parentNode) {
        if (isModeledMark(node)) return true;
        if (!INLINE_PARENTS.has(node.localName)) return false;
    }
    return false;
}

// ProseMirror keeps one of any two equal marks, so a generic element nested
// inside an identical one (the same tag and attributes, e.g. two
// <span style="font-size: 2em"> one inside the other) would be merged into it
// and lose its own effect. Report whether an ancestor placeholder is equal to
// the one this element would become.
// Attribute order doesn't matter (class then style is the same mark as style
// then class), so compare as sorted lists.
function canonicalAttrs(attrs) {
    return JSON.stringify(Object.keys(attrs).sort().map((name) => [name, attrs[name]]));
}

function nestsInEqual(el, inner) {
    const x = canonicalAttrs(allAttrs(el));
    for (let node = el.parentNode; node && node.nodeType == 1; node = node.parentNode) {
        let theirs = {};
        try {
            theirs = JSON.parse(node.getAttribute("data-dw-x") || "{}");
        } catch (e) {
            // treat as no attributes
        }
        if (
            node.localName == "dw-inline" &&
            node.getAttribute("data-dw-tag") == el.localName &&
            canonicalAttrs(theirs) == x &&
            node.hasAttribute("data-dw-inner") == inner
        )
            return true;
    }
    return false;
}

function hasModeledDescendant(el) {
    return Array.from(el.querySelectorAll("*")).some(isModeledMark);
}

function toPlaceholder(el, placeholderTag, inner) {
    const placeholder = el.ownerDocument.createElement(placeholderTag);
    placeholder.setAttribute("data-dw-tag", el.localName);
    if (inner) placeholder.setAttribute("data-dw-inner", "1");
    const extra = allAttrs(el);
    if (Object.keys(extra).length) placeholder.setAttribute("data-dw-x", JSON.stringify(extra));
    while (el.firstChild) placeholder.appendChild(el.firstChild);
    el.replaceWith(placeholder);
    walk(placeholder);
}

// A table cell whose content is running text (see visitTable).
function isTightCell(el) {
    return (el.localName == "td" || el.localName == "th") && !el.hasAttribute("data-dw-loose");
}

function replaceRaw(el, forceBlock) {
    const html = restoreUserTags(el.outerHTML);
    const parent = el.parentNode;
    const inline =
        !forceBlock &&
        parent &&
        parent.localName &&
        (INLINE_PARENTS.has(parent.localName) || isTightCell(parent));
    el.replaceWith(inline ? rawInline(html) : rawBlock(html));
}

// A <span style="..."> the text-style mark can stand for: nothing but colour,
// highlight and font size, and sitting where that mark's rank puts it -- inside
// any link, outside every other modeled mark, and not around a link. A span
// that doesn't qualify is kept as a generic span, as before.
function isTextStyleSpan(el) {
    if (el.localName != "span" || el.attributes.length != 1 || !el.hasAttribute("style"))
        return false;
    if (!textStyleFromCSS(el.getAttribute("style"))) return false;
    if (el.querySelector("a[href]")) return false;
    for (let node = el.parentNode; node && node.nodeType == 1; node = node.parentNode) {
        const tag = node.localName;
        if (tag == "a" && node.hasAttribute("href")) continue;
        if (tag == "dw-style" || tag == "dw-inline" || isModeledMark(node)) return false;
        if (!INLINE_PARENTS.has(tag)) break;
    }
    return true;
}

// ---- Tables --------------------------------------------------------------
//
// A table becomes editable table nodes only when they can hold it exactly:
// rows of cells in one implicit or attribute-less <tbody>, a rectangular grid
// once colspan/rowspan are counted, and cells whose content is either all
// running text or all blocks, or lines of text among simple blocks (see
// holdsCellContent). Anything else (captions, column groups, thead/tfoot) is
// kept as an HTML block.

const SPAN_VALUE = /^[1-9]\d{0,2}$/;

function isBlank(node) {
    return node.nodeType == 3 && node.nodeValue.trim() == "";
}

function onlyChildren(el, tags) {
    return Array.from(el.childNodes).every(
        (child) => isBlank(child) || (child.nodeType == 1 && tags.indexOf(child.localName) >= 0)
    );
}

function spanOf(cell, name) {
    if (!cell.hasAttribute(name)) return 1;
    const value = cell.getAttribute(name).trim();
    return SPAN_VALUE.test(value) ? +value : 0;
}

// Cell text is parsed like any other running text, with its whitespace
// collapsed, which only shows if the table, something in it, or something
// around it asks for whitespace to be kept. (Elements around it have already
// been visited, so their style may be stashed in data-dw-x.)
const KEEPS_WHITESPACE = /white-space\s*:\s*(pre|pre-wrap|pre-line|break-spaces)\b/i;

function styleText(el) {
    if (el.hasAttribute("style")) return el.getAttribute("style");
    try {
        return (JSON.parse(el.getAttribute("data-dw-x") || "{}") || {}).style || "";
    } catch (e) {
        return "";
    }
}

function keepsWhitespace(table) {
    const around = [];
    for (let node = table.parentNode; node && node.nodeType == 1; node = node.parentNode)
        around.push(node);
    return [table, ...table.querySelectorAll("*"), ...around].some((el) =>
        KEEPS_WHITESPACE.test(styleText(el))
    );
}

function tableRows(table) {
    if (!validAttrs(table) || !onlyChildren(table, ["tbody"]) || keepsWhitespace(table))
        return null;
    const bodies = Array.from(table.children);
    if (bodies.length != 1 || bodies[0].attributes.length) return null;
    const body = bodies[0];
    if (!onlyChildren(body, ["tr"])) return null;

    const rows = Array.from(body.children);
    if (!rows.length) return null;
    const grid = [];
    const seen = new Map();
    const opensMixed = (cell) =>
        openWrappers && !tableLoadsImages(table, seen) && holdsCellContent(cell);
    for (let r = 0; r < rows.length; r++) {
        const row = rows[r];
        if (!validAttrs(row) || !onlyChildren(row, ["td", "th"]) || !row.children.length)
            return null;
        grid[r] = grid[r] || [];
        let col = 0;
        for (const cell of Array.from(row.children)) {
            if (!validAttrs(cell)) return null;
            if (classifyBlock(cell) == "raw" && !opensMixed(cell)) return null;
            const colspan = spanOf(cell, "colspan");
            const rowspan = spanOf(cell, "rowspan");
            if (!colspan || !rowspan || r + rowspan > rows.length) return null;
            while (grid[r][col]) col++;
            for (let i = 0; i < rowspan; i++) {
                grid[r + i] = grid[r + i] || [];
                for (let j = 0; j < colspan; j++) {
                    if (grid[r + i][col + j]) return null;
                    grid[r + i][col + j] = true;
                }
            }
            col += colspan;
        }
    }
    const width = grid[0].length;
    for (const line of grid) {
        if (line.length != width) return null;
        for (let c = 0; c < width; c++) if (!line[c]) return null;
    }
    return rows;
}

function visitTable(table) {
    const rows = tableRows(table);
    if (!rows) return replaceRaw(table, true);

    stashAttrs(table, []);
    rows.forEach((row) => {
        stashAttrs(row, []);
        Array.from(row.children).forEach((cell) => {
            const kind = classifyBlock(cell);
            const loose = kind != "textblock";
            stashAttrs(cell, ["colspan", "rowspan"]);
            if (cell.hasAttribute("colspan")) cell.setAttribute("colspan", spanOf(cell, "colspan"));
            if (cell.hasAttribute("rowspan")) cell.setAttribute("rowspan", spanOf(cell, "rowspan"));
            if (loose) cell.setAttribute("data-dw-loose", "1");
            if (kind == "raw") wrapLines(cell);
            else walk(cell);
        });
    });
}

// ---- Collapsible sections ------------------------------------------------
//
// <details> is editable when it starts with a <summary> of running text and
// the rest is all running text or all blocks. Like a table cell, a body of
// running text is given a paragraph to be edited in, which exportHTML takes
// out again. Any other <details> is kept as an HTML block.
function visitDetails(el) {
    const nodes = Array.from(el.childNodes);
    const summary = nodes.find((node) => !isSpace(node) && node.nodeType != 8);
    if (
        !summary ||
        summary.localName != "summary" ||
        !validAttrs(summary) ||
        hasBlockDescendant(summary)
    )
        return replaceRaw(el, true);
    const body = nodes.slice(nodes.indexOf(summary) + 1);
    const kind = classifyNodes(body);
    if (kind == "raw") return replaceRaw(el, true);

    stashAttrs(el, []);
    stashAttrs(summary, []);
    walk(summary);
    if (kind == "container") {
        el.setAttribute("data-dw-loose", "1");
        body.filter((node) => node.nodeType == 1).forEach(visit);
    } else if (body.some((node) => !isSpace(node) && node.nodeType != 8)) {
        const paragraph = el.ownerDocument.createElement("p");
        body.forEach((node) => paragraph.appendChild(node));
        el.appendChild(paragraph);
        walk(paragraph);
    }
}

// ---- Mixed wrappers ------------------------------------------------------
//
// A <div> holding both loose lines and blocks has no ordinary model. Old
// entries have many: titles above a list, or above a cut tag full of links.
// Each run of loose text gets a "bare" paragraph to be edited in, which
// exportHTML takes out again. Table cells are treated the same way.
//
// What's accepted is lines of text, simple blocks and cuts, plus what the
// toolbar writes when the text is edited. Anything else leaves the whole <div>
// verbatim, images included, so that opening one loads nothing. exportHTML
// applies the same test, so loose text is only written where it will be
// recognized again.

const WRAPPER_MARKS = new Set(["b", "strong", "i", "em", "u", "s", "strike", "code", "sub", "sup"]);
// A paragraph or heading, including a bare one on its way out.
const WRAPPER_BLOCK = /^(?:p|h[1-6]|dw-bare)$/;

// False while converting casual HTML, whose newlines are line breaks too.
let openWrappers = false;

// Whitespace as HTML counts it; a &nbsp; is text.
function isSpace(node) {
    return node.nodeType == 3 && !/[^ \t\n\r\f]/.test(node.data);
}

// A user tag the editor's user node holds whole. A <dw-user> counts only if
// balanceUserTags made it.
function isModeledUser(node) {
    const placeholder = node.localName == "dw-user";
    if ((placeholder && !node.hasAttribute(madeHere)) || node.firstChild) return false;
    let names = 0;
    const fits = Array.from(node.attributes).every((a) => {
        if (placeholder && a.name == madeHere) return true;
        if (/^(?:name|user|comm)$/.test(a.name)) names++;
        else if (a.name != "site") return false;
        return a.value !== "";
    });
    return fits && names == 1;
}

// Text, line breaks, character formatting, links and user tags.
function isPlainLine(node) {
    if (node.nodeType == 3) return true;
    if (node.nodeType != 1) return false;
    // On the way out, a piece kept verbatim in running text: judge its markup.
    if (node.dwInline !== undefined) {
        const piece = document.createElement("template");
        chooseMark(node.dwInline);
        piece.innerHTML = balanceUserTags(node.dwInline);
        return Array.from(piece.content.childNodes).every(isPlainLine);
    }
    const tag = node.localName;
    if (tag == "dw-user" || tag == "user") return isModeledUser(node);
    // The model can collapse or reorder nested superscript and subscript.
    if ((tag == "sup" || tag == "sub") && node.parentElement?.closest("sup, sub")) return false;
    if (tag == "br") return !node.attributes.length;
    if (tag == "a") {
        // The serializer drops an empty title.
        const fits = (a) =>
            (a.name == "href" || (a.name == "title" && a.value !== "")) && safeForView(a.value);
        if (!node.hasAttribute("href") || !Array.from(node.attributes).every(fits)) return false;
    } else if (tag == "font") {
        const fits = (a) => /^(?:color|face|size)$/.test(a.name) && safeForView(a.value);
        if (!Array.from(node.attributes).every(fits)) return false;
    } else if (!(WRAPPER_MARKS.has(tag) && !node.attributes.length)) {
        if (!isTextStyleSpan(node)) return false;
        if (!appliesOnly(node.getAttribute("style"), Object.keys(TEXT_STYLE_PROPS))) return false;
    }
    return node.childNodes.length > 0 && Array.from(node.childNodes).every(isPlainLine);
}

// A paragraph or heading with at most the alignment and indent the toolbar sets.
function isLineBlock(node) {
    if (!WRAPPER_BLOCK.test(node.localName)) return false;
    const plain = Array.from(node.attributes).every((a) => {
        const decls = a.name == "style" && parseStyle(a.value);
        // Only the toolbar's own alignments, which it can report.
        const fits = ([prop, value]) =>
            BLOCK_STYLE_PROPS.includes(prop) &&
            (prop != "text-align" || ALIGNMENTS.includes(value.toLowerCase()));
        return !!decls && decls.every(fits) && appliesOnly(a.value, BLOCK_STYLE_PROPS);
    });
    return plain && Array.from(node.childNodes).every(isPlainLine);
}

// Whether the line is broken at the start (or end) of this node. A bare
// paragraph doesn't count: it may be about to become loose text.
function breaksLine(el, atEnd) {
    for (let node = el; node; node = atEnd ? node.lastChild : node.firstChild)
        if (/^(?:br|p|h[1-6])$/.test(node.localName)) return true;
    return false;
}

// A cut is a box of its own in the editor, so text beside it must be on
// another line on the page too.
function atLineBreak(cut, before) {
    const step = before ? "previousSibling" : "nextSibling";
    let near = cut[step];
    while (near && isSpace(near)) near = near[step];
    return !near || breaksLine(near, before) || breaksLine(cut, !before);
}

function breaksNoLine(el) {
    return (
        el.hasAttribute("hidden") ||
        (el.getAttribute("class") || "").split(/[ \t\n\f\r]+/).some((c) => HIDING_CLASS.test(c)) ||
        appliedStyle(styleText(el)).some(([prop]) => prop == "display")
    );
}

// A paragraph, heading, rule, list, quote or plain <div> among loose lines.
function isWrapperBlock(node) {
    if (isLineBlock(node)) return true;
    // Hidden, or shown inline, it wouldn't end the line beside it.
    if (node.nodeType == 1 && breaksNoLine(node)) return false;
    const tag = node.localName;
    if (tag == "hr") return true;
    if (!/^(?:ul|ol|li|blockquote|div|center)$/.test(tag)) return false;
    const children = Array.from(node.childNodes).filter((child) => !isSpace(child));
    if (/^[ou]l$/.test(tag))
        return children.every((child) => child.localName == "li" && isWrapperBlock(child));
    // A list item may hold text and then lists; the others one or the other.
    // (Text after a list would be saved as a paragraph.)
    if (tag == "li") {
        const list = children.findIndex((child) => /^[ou]l$/.test(child.localName));
        if (list > 0)
            return (
                children.slice(0, list).every((c) => isPlainLine(c) || isWrapperBlock(c)) &&
                children.slice(list).every((c) => /^[ou]l$/.test(c.localName) && isWrapperBlock(c))
            );
        return children.every((child) => isPlainLine(child) || isWrapperBlock(child));
    }
    return children.every(isPlainLine) || children.every(isWrapperBlock);
}

function holdsCellContent(cell) {
    return Array.from(cell.childNodes).every(
        (child) => isWrapperBlock(child) || isPlainLine(child)
    );
}

// One look at each table, however many of its cells ask. `seen` is for one
// pass, over a table that isn't changing.
function tableLoadsImages(table, seen) {
    if (!seen.has(table)) seen.set(table, loadsImages(table));
    return seen.get(table);
}

function isWrapperCut(cut) {
    return (
        Array.from(cut.attributes).every((a) => a.name == "text") &&
        hasContent(cut) &&
        Array.from(cut.childNodes).every((child) => isWrapperBlock(child) || isPlainLine(child))
    );
}

// Two cuts with at most space between them share a line on the page. The
// editor boxes each one, and would drop the space.
function followsCut(cut) {
    let prev = cut.previousSibling;
    while (prev && isSpace(prev)) prev = prev.previousSibling;
    return !!prev && prev.localName == "cut";
}

// Whether everything in a <div> is something a mixed wrapper can hold, with a
// block among it. Used on stored markup and again on what's about to be saved.
function holdsWrapperContent(el) {
    return (
        Array.from(el.children).some(
            (child) => child.localName != "dw-bare" && isBlockish(child)
        ) &&
        Array.from(el.childNodes).every((child) =>
            child.localName == "cut"
                ? !followsCut(child) && isWrapperCut(child)
                : isWrapperBlock(child) || isPlainLine(child)
        )
    );
}

// Lines of text, rather than blocks.
function isLoose(node) {
    if (node.nodeType == 3) return !isSpace(node);
    return node.nodeType == 1 && !isBlockish(node);
}

// The old-editor shape: a top-level <div> with loose lines in a cut, which is
// tried as a mixed wrapper even if its own children are all blocks. Not one
// with a cut tag crossing an element's edge, which pairing the tags has already
// rearranged.
function isCutList(el) {
    if (!openWrappers || el.localName != "div" || el.parentNode.nodeType != 11) return false;
    const children = Array.from(el.childNodes);
    if (splitByCut.has(el) || children.some((child) => splitByCut.has(child))) return false;
    return children.some(
        (child) => child.localName == "cut" && Array.from(child.childNodes).some(isLoose)
    );
}

// Attributes that name a wrapper, run script, hide it or stop it being edited.
const NOT_IN_WRAPPER = /^(?:id|name|hidden|inert|popover|contenteditable)$|^on|^data-dw-/i;

// Classes the site's own stylesheets hide a block by, at some screen size or
// all of them. The editor leaves a wrapper's class off, but one saved as
// paragraphs reopens as an ordinary <div>, class and all.
const HIDING_CLASS =
    /^(?:hide|invisible|display_none|ljhidden|ui-helper-hidden|reveal-modal(?:-bg)?|inactive-component|show-on-focus)$|^(?:hide|hidden|show|visible)-for-/;

function refusedInWrapper(a) {
    if (NOT_IN_WRAPPER.test(a.name) || !safeForView(a.value)) return true;
    if (a.name == "style") return !appliesOnly(a.value, WRAPPER_PROPS);
    if (a.name == "dir") return !wrapperDirection({ dir: a.value });
    if (a.name == "class")
        return a.value.split(/[ \t\n\f\r]+/).some((name) => HIDING_CLASS.test(name));
    return false;
}

// Only looks; nothing may change before every part has been accepted.
function isMixedWrapper(el) {
    if (!openWrappers || !/^(?:div|center)$/.test(el.localName) || el.parentNode.nodeType != 11)
        return false;
    if (Array.from(el.attributes).some(refusedInWrapper) || loadsImages(el)) return false;
    if (splitByCut.has(el) || keepsWhitespace(el) || !holdsWrapperContent(el)) return false;
    const children = Array.from(el.childNodes);
    if (children.some((child) => splitByCut.has(child))) return false;
    const cuts = children.filter((child) => child.localName == "cut");
    return cuts.every((cut) => atLineBreak(cut, true) && atLineBreak(cut, false));
}

function wrapLines(parent) {
    const lines = [];
    let line = null;
    Array.from(parent.childNodes).forEach((node) => {
        if (node.localName == "cut") {
            line = null;
        } else if (node.nodeType == 1 && isBlockish(node)) {
            line = null;
            visit(node);
        } else if (line || !isSpace(node)) {
            if (!line) {
                line = parent.ownerDocument.createElement("p");
                line.setAttribute("data-dw-bare", "1");
                parent.insertBefore(line, node);
                lines.push(line);
            }
            line.appendChild(node);
        }
    });
    lines.forEach(walk);
}

function openMixedWrapper(el) {
    Array.from(el.children)
        .filter((child) => child.localName == "cut")
        .forEach(wrapLines);
    wrapLines(el);
    const wrapper = el.ownerDocument.createElement("div");
    wrapper.setAttribute("data-dw-mixed", "1");
    wrapper.setAttribute("data-dw-tag", el.localName);
    const extra = allAttrs(el);
    if (Object.keys(extra).length) wrapper.setAttribute("data-dw-x", JSON.stringify(extra));
    while (el.firstChild) wrapper.appendChild(el.firstChild);
    el.replaceWith(wrapper);
}

// ---- Nested font sizes ---------------------------------------------------
//
// Old editors left lists wrapped, and wrapped again, in <span>s setting a font
// size, some around a whole cut tag. A span around blocks has no model, and one
// inside its twin is kept verbatim, so such a list opens as source. An absolute
// size can be moved inward instead: each run of text gets one span with the
// size it is shown at, which looks the same and can be edited. A list takes the
// size itself, so that a long one doesn't gain a span in every item.
//
// Markup kept as source loads nothing, so nothing is moved in a top-level
// element holding images other than username icons: opening it must not fetch
// them.

const ABSOLUTE_SIZE = /^(?:xx?-small|small|medium|large|xx?-large|(?:\d*\.)?\d+(?:px|pt))$/i;

// Elements a size means the same inside, unless they set one themselves.
const SIZE_NEUTRAL = new Set(
    "span font a b strong i em u s strike p div center blockquote ul ol li cut lj-cut".split(" ")
);

// The icon beside a username, as copied from a page on the site.
const USER_ICON = /^(?:(?:https?:)?\/\/(?:www\.)?dreamwidth\.org)?\/img\/silk\/identity\/[\w-]+\.png$/i;

// A style that can fetch something. A backslash can spell any of these.
const STYLE_LOADS = /url\(|image-set\(|var\(|\\/i;

// Whether showing this element could fetch anything but username icons.
function loadsImages(el) {
    return [el, ...el.querySelectorAll("*")].some(
        (node) =>
            (node.localName == "img" &&
                (node.hasAttribute("srcset") || !USER_ICON.test(node.getAttribute("src") || ""))) ||
            node.hasAttribute("background") ||
            STYLE_LOADS.test(node.getAttribute("style") || "")
    );
}

// The size a <span> sets, "" for a <span> that does nothing at all, or null for
// any other element.
function spanSize(el) {
    if (el.localName != "span") return null;
    if (!el.attributes.length) return "";
    if (el.attributes.length != 1 || !el.hasAttribute("style")) return null;
    const style = textStyleFromCSS(el.getAttribute("style"));
    if (!style || style.color || style.background) return null;
    return ABSOLUTE_SIZE.test(style.fontSize) ? style.fontSize : null;
}

// Whether an element is shown at a size of its own, whatever is around it.
function setsSize(el) {
    const style = el.getAttribute("style") || "";
    if (/(?:^|;)\s*font\s*:/i.test(style)) return false;
    const size = getStyleProp(parseStyle(style) || [], "font-size");
    if (size !== null) return ABSOLUTE_SIZE.test(size);
    return el.localName == "font" && /^[1-7]$/.test(el.getAttribute("size") || "");
}

// Whether an element's size comes only from what is around it.
function inheritsSize(el) {
    return !el.hasAttribute("size") && !/(?:^|;)\s*font(?:-size)?\s*:/i.test(el.getAttribute("style") || "");
}

// Whether something inside stops a size span from being modeled as it is.
function needsPush(el) {
    return hasBlockDescendant(el) || Array.from(el.querySelectorAll("span")).some(
        (inner) => spanSize(inner) !== null
    );
}

// Whether a size can be moved into this element without changing how it looks.
function takesSize(el) {
    return SIZE_NEUTRAL.has(el.localName) && (inheritsSize(el) || setsSize(el));
}

// A size has to get past every block inside, since a run can't hold one.
function canPush(el) {
    return Array.from(el.querySelectorAll("*")).every(
        (inner) => !(isBlockish(inner) || hasBlockDescendant(inner)) || takesSize(inner)
    );
}

// Rewrite parent's content so that what was shown at `size` says so itself.
function pushSize(parent, size) {
    let run = null;
    Array.from(parent.childNodes).forEach((node) => {
        const element = node.nodeType == 1;
        const own = element ? spanSize(node) : null;
        // Anything that can't take the size goes in the run whole.
        if (element && (own !== null || isBlockish(node) || (needsPush(node) && takesSize(node)))) {
            run = null;
            // Inside an element with a size of its own, ours no longer shows.
            let inner = own || (own === null && setsSize(node) ? "" : size);
            if (inner && /^[ou]l$/.test(node.localName)) {
                const style = (node.getAttribute("style") || "").replace(/[;\s]+$/, "");
                node.setAttribute("style", (style ? style + "; " : "") + "font-size: " + inner + ";");
                inner = "";
            }
            pushSize(node, inner);
            if (own !== null) {
                while (node.firstChild) parent.insertBefore(node.firstChild, node);
                node.remove();
            }
        } else if (size && !isSpace(node)) {
            if (!run) {
                run = parent.ownerDocument.createElement("span");
                run.setAttribute("style", "font-size: " + size + ";");
                parent.insertBefore(run, node);
            }
            // Space joins a run only between its parts: casual HTML reads a
            // newline left at a span's edge as nothing.
            while (run.nextSibling != node) run.appendChild(run.nextSibling);
            run.appendChild(node);
        }
    });
}

function flattenFontSizes(el) {
    const size = spanSize(el);
    if (size === null || !needsPush(el) || !canPush(el))
        return Array.from(el.children).forEach(flattenFontSizes);
    // pushSize rewrites a parent's content, so give this one its own.
    const box = el.ownerDocument.createElement("div");
    el.replaceWith(box);
    box.appendChild(el);
    pushSize(box, "");
    while (box.firstChild) box.before(box.firstChild);
    box.remove();
}

// ---- Inline wrappers around blocks ---------------------------------------
//
// Old editors put <font>, <b> and styled <span>s around whole paragraphs and
// lists, which has no model. The blocks only inherit from such a wrapper, so
// it looks the same, and can be edited, with the formatting moved: onto one
// block's own style (where its own declarations still win), or for several
// blocks onto one <div> around them all, so that a long list doesn't repeat it
// in every item. Lines beside a single block keep a copy of the wrapper.

const FONT_SIZES = [
    "x-small",
    "small",
    "medium",
    "large",
    "x-large",
    "xx-large",
    "xxx-large",
];
const INHERITED_PROPS = ["color", "font-family", "font-size", "font-weight", "font-style"];

// The declarations that stand for a wrapper, or null if it does anything else.
function wrapperFormat(el) {
    const tag = el.localName;
    const attrs = Array.from(el.attributes);
    if (!attrs.length) {
        if (tag == "b" || tag == "strong") return [["font-weight", "bold"]];
        if (tag == "i" || tag == "em") return [["font-style", "italic"]];
    }
    if (tag == "span") {
        if (attrs.length != 1 || attrs[0].name != "style") return null;
        const decls = parseStyle(attrs[0].value);
        const fits = ([prop, value]) =>
            INHERITED_PROPS.includes(prop) &&
            !/!\s*important/i.test(value) &&
            safeForView(value) &&
            !STYLE_LOADS.test(value);
        return decls && decls.length && decls.every(fits) ? decls : null;
    }
    if (tag != "font" || !attrs.length) return null;
    const decls = [];
    for (const { name, value } of attrs) {
        if (name == "color" && /^(?:#[0-9a-f]{3}|#[0-9a-f]{6}|[a-z]+)$/i.test(value))
            decls.push(["color", value]);
        else if (name == "face" && /^[\w ,'-]+$/.test(value)) decls.push(["font-family", value]);
        else if (name == "size" && /^[1-7]$/.test(value))
            decls.push(["font-size", FONT_SIZES[value - 1]]);
        else return null;
    }
    // <font> reads some values CSS doesn't (color="FFFFFF" is white); written
    // as a style those would be lost.
    const asCSS = ([prop, value]) => appliedStyle(prop + ": " + value).length > 0;
    return decls.every(asCSS) ? decls : null;
}

function isCutTag(node) {
    return node.localName == "cut" || node.localName == "lj-cut";
}

// Whether a block can take the formatting. Headings and <pre> are left: the
// site styles them itself, so declaring on them isn't the same as inheriting.
function takesFormat(block, decls) {
    if (!/^(?:p|div|center|blockquote|ul|ol)$/.test(block.localName)) return false;
    const own = parseStyle(block.getAttribute("style"));
    if (!own) return false;
    // Asking for the wrapper's by name.
    const asks = ([prop, value]) =>
        decls.some(([p]) => p == prop) && /^(?:inherit|unset|revert)/i.test(value);
    if (own.some(asks)) return false;
    // A relative size of its own was relative to the wrapper's.
    const sizes = decls.some(([prop]) => prop == "font-size");
    return !sizes || !own.some(([prop]) => prop == "font" || prop == "font-size");
}

function canHandDown(parent, decls) {
    return Array.from(parent.children).every((child) => {
        if (isCutTag(child)) return canHandDown(child, decls);
        if (isBlockish(child)) return takesFormat(child, decls);
        return !hasBlockDescendant(child);
    });
}

function handDown(parent, wrapper, decls) {
    let run = [];
    const endRun = () => {
        // Line breaks and space alone have nothing to format.
        if (run.some((n) => (n.nodeType == 1 ? n.localName != "br" : !isSpace(n)))) {
            const copy = wrapper.cloneNode(false);
            run[0].before(copy);
            run.forEach((n) => copy.appendChild(n));
        }
        run = [];
    };
    Array.from(parent.childNodes).forEach((node) => {
        if (isCutTag(node)) {
            endRun();
            handDown(node, wrapper, decls);
        } else if (node.nodeType == 1 && isBlockish(node)) {
            endRun();
            const own = parseStyle(node.getAttribute("style"));
            const added = decls.filter(([prop]) => getStyleProp(own, prop) === null);
            if (added.length) node.setAttribute("style", formatStyle(added.concat(own)));
        } else if (run.length || !isSpace(node)) {
            run.push(node);
        }
    });
    endRun();
}

// How many blocks handDown would write into.
function blocksUnder(parent) {
    return Array.from(parent.children).reduce(
        (n, child) => n + (isCutTag(child) ? blocksUnder(child) : isBlockish(child) ? 1 : 0),
        0
    );
}

// Whether a <div> in the wrapper's place breaks no line the wrapper didn't: at
// each end there is a break already, inside it or out.
function fitsDiv(el) {
    const isBlock = (n) => n.nodeType == 1 && isBlockish(n) && !isCutTag(n);
    return ["previousSibling", "nextSibling"].every((side) => {
        let outside = el[side];
        while (outside && isSpace(outside)) outside = outside[side];
        if (!outside || outside.localName == "br" || isBlock(outside)) return true;
        const before = side == "previousSibling";
        let inside = before ? el.firstChild : el.lastChild;
        while (inside && isSpace(inside)) inside = inside[before ? "nextSibling" : "previousSibling"];
        return !!inside && isBlock(inside);
    });
}

// Innermost first, so a wrapper in a wrapper hands down in turn.
function pushWrappers(el) {
    Array.from(el.children).forEach(pushWrappers);
    const decls = wrapperFormat(el);
    if (!decls || !hasBlockDescendant(el) || !canHandDown(el, decls) || keepsWhitespace(el))
        return;
    if (blocksUnder(el) > 1) {
        if (!fitsDiv(el)) return;
        const box = el.ownerDocument.createElement("div");
        box.setAttribute("style", formatStyle(decls));
        while (el.firstChild) box.appendChild(el.firstChild);
        el.replaceWith(box);
        // Lines among the blocks need a mixed wrapper, which only some places
        // allow. Elsewhere the markup stays as it was.
        if (classifyBlock(box) == "raw" && !isMixedWrapper(box)) {
            while (box.firstChild) el.appendChild(box.firstChild);
            box.replaceWith(el);
        }
        return;
    }
    handDown(el, el, decls);
    while (el.firstChild) el.before(el.firstChild);
    el.remove();
}

// ---- Converting an HTML block --------------------------------------------
//
// "Convert to rich text" on an HTML block: reshape its markup into what the
// editor models, giving up layout and formatting where it has to, but no text,
// image or link. What has no model at all (embeds, forms, scripts) stays an
// HTML block.

// Give each run of text and inline elements among blocks a paragraph.
function paragraphRuns(parent) {
    let run = [];
    const endRun = () => {
        // The break that only ended the line is the paragraph's end now.
        while (run.length && isSpace(run[run.length - 1])) run.pop();
        const last = run[run.length - 1];
        if (last && last.localName == "br") {
            run.pop();
            last.remove();
        }
        if (run.some((n) => n.nodeType == 1 || (n.nodeType == 3 && !isSpace(n)))) {
            const p = parent.ownerDocument.createElement("p");
            run[0].before(p);
            run.forEach((n) => p.appendChild(n));
        }
        run = [];
    };
    Array.from(parent.childNodes).forEach((node) => {
        if (node.nodeType == 1 && isBlockish(node)) endRun();
        else if (run.length || !isSpace(node)) run.push(node);
    });
    endRun();
}

// A table cell's (or caption's) content as blocks.
export function asBlocks(source) {
    paragraphRuns(source);
    const blocks = source.ownerDocument.createDocumentFragment();
    while (source.firstChild) blocks.appendChild(source.firstChild);
    return blocks;
}

// A link around blocks goes around the text and images in each of them.
function linkInside(parent, link) {
    let run = null;
    Array.from(parent.childNodes).forEach((node) => {
        const holds =
            node.nodeType == 1 &&
            (isBlockish(node) ||
                hasBlockDescendant(node) ||
                PARTS.test(node.localName) ||
                /^t[dh]$/.test(node.localName));
        if (holds) {
            run = null;
            linkInside(node, link);
        } else if (run || !isSpace(node)) {
            if (!run) {
                run = link.cloneNode(false);
                run.removeAttribute("name");
                node.before(run);
            }
            run.appendChild(node);
        }
    });
}

function simplifyElement(el) {
    const tag = el.localName;
    if (tag == "table") {
        if (tableRows(el)) return;
        const out = el.ownerDocument.createDocumentFragment();
        Array.from(el.children)
            .filter((child) => child.localName == "caption")
            .forEach((caption) => out.appendChild(asBlocks(caption)));
        Array.from(el.rows).forEach((row) =>
            Array.from(row.cells).forEach((cell) => out.appendChild(asBlocks(cell)))
        );
        // Anything a table can't properly hold has been moved out by the
        // browser's parser already.
        return el.replaceWith(out);
    }
    if (tag == "dl") {
        Array.from(el.querySelectorAll("dt, dd")).forEach((item) => {
            if (item.closest("dl") == el) item.replaceWith(asBlocks(item));
        });
        paragraphRuns(el);
        return el.replaceWith(...el.childNodes);
    }
    if (tag == "td" || tag == "th" || GENERIC_BLOCK.has(tag)) {
        if (classifyBlock(el) == "raw") paragraphRuns(el);
        return;
    }
    if (isBlockish(el) || tag.indexOf("dw-") == 0 || !hasBlockDescendant(el)) return;
    // Raw markup is kept as written, link and all.
    const raw = Array.from(el.querySelectorAll("*")).some(
        (inner) =>
            inner.localName == "dw-kept-table" ||
            (RAW_BLOCK_TAGS.has(inner.localName) && !/^(?:table|dl)$/.test(inner.localName))
    );
    if (raw) return;
    if (tag == "a") {
        const name = el.getAttribute("name");
        if (name !== null) {
            const anchor = el.ownerDocument.createElement("a");
            anchor.setAttribute("name", name);
            el.before(anchor);
        }
        if (el.hasAttribute("href")) linkInside(el, el);
    }
    el.replaceWith(...el.childNodes);
}

// Parts of a table or definition list, which go with the whole of it.
const PARTS = /^(?:caption|colgroup|col|thead|tbody|tfoot|tr|dt|dd)$/;

// Markup that stays as written, content and all.
const KEPT = Array.from(RAW_BLOCK_TAGS)
    .filter((tag) => tag != "table" && tag != "dl")
    .concat("pre")
    .join(",");

// Deepest first, so each element is judged by what its content has become.
function simplify(root) {
    Array.from(root.querySelectorAll("*"))
        .reverse()
        .forEach((el) => {
            if (el.parentNode && !PARTS.test(el.localName) && !el.closest(KEPT))
                simplifyElement(el);
        });
}

// ---- Previewing an HTML block --------------------------------------------

const PREVIEW_TAGS = new Set(
    (
        "p div center blockquote br hr h1 h2 h3 h4 h5 h6 pre code ul ol li dl dt dd table " +
        "caption thead tbody tfoot tr td th b strong i em u s strike sub sup small big"
    ).split(" ")
);

// Shown by name only.
const PREVIEW_OPAQUE = /^(?:script|style|template|noscript|iframe|object|embed|form|input|select|textarea|button|audio|video|canvas|svg|math|map|poll|lj-poll|site-embed|lj-embed|lj-raw|raw-code|dw-poll-ref)$/;

// A read-only picture of an HTML block's text and layout, or null if it has no
// text to show. Nothing of the source is put on the page: every element is a
// new one with no URL, style, class or handler, so nothing can load or run.
export function previewHTML(source) {
    const tpl = document.createElement("template");
    const html = String(source || "");
    chooseMark(html);
    tpl.innerHTML = markCutTags(balanceUserTags(balancePollTags(html)));
    pairCutMarkers(tpl.content);
    let text = false;
    const make = (tag, className, content) => {
        const el = document.createElement(tag);
        if (className) el.className = className;
        if (content != null) el.textContent = content;
        return el;
    };
    const copy = (from, into) => {
        from.childNodes.forEach((node) => {
            if (node.nodeType == 3) {
                if (!isSpace(node)) text = true;
                return into.appendChild(document.createTextNode(node.data));
            }
            if (node.nodeType != 1) return;
            const tag = node.localName;
            if (PREVIEW_OPAQUE.test(tag)) {
                const name = tag == "dw-poll-ref" ? "poll" : tag;
                return into.appendChild(make("span", "dw-editor-preview-tag", "<" + name + ">"));
            }
            let to = into;
            if (tag == "img") {
                const alt = node.getAttribute("alt");
                into.appendChild(make("span", "dw-editor-preview-tag", alt || "<img>"));
                text = true;
            } else if (tag == "dw-user" || tag == "user" || tag == "lj") {
                const name = ["name", "user", "comm"].map((a) => node.getAttribute(a)).find(Boolean);
                into.appendChild(make("strong", null, name || ""));
                if (name) text = true;
            } else if (tag == "a" && node.hasAttribute("href")) {
                to = into.appendChild(make("span", "dw-editor-preview-link"));
            } else if (tag == "cut" || tag == "lj-cut") {
                to = into.appendChild(make("div", "dw-editor-preview-cut"));
            } else if (PREVIEW_TAGS.has(tag)) {
                to = into.appendChild(make(tag));
                ["colspan", "rowspan"].forEach((a) => {
                    if (node.hasAttribute(a)) to.setAttribute(a, node.getAttribute(a));
                });
            }
            copy(node, to);
        });
    };
    const out = document.createDocumentFragment();
    copy(tpl.content, out);
    return text ? out : null;
}

function visit(el) {
    const tag = el.localName;

    // Only our own placeholders; one written in the entry is kept as written.
    if (tag == "dw-user" && el.hasAttribute(madeHere)) return;
    if (tag == "dw-kept-table" && el.hasAttribute(madeHere)) {
        el.replaceWith(rawBlock(restoreUserTags(keptTables[+el.getAttribute("data-key")])));
        return;
    }
    if (tag.indexOf("dw-") == 0) return replaceRaw(el);
    if (tag == "table") return visitTable(el);
    if (tag == "details") return validAttrs(el) ? visitDetails(el) : replaceRaw(el, true);
    if (RAW_BLOCK_TAGS.has(tag)) return replaceRaw(el, true);
    if (!validAttrs(el)) return replaceRaw(el);

    // Dreamwidth cut tags (and the FCK-era div representation).
    if (tag == "cut" || tag == "lj-cut" || (tag == "div" && el.classList.contains("ljcut"))) {
        if (tag == "cut") liftCut(el);
        walk(el);
        return;
    }

    if (KNOWN_BLOCK_TAGS.has(tag)) {
        if (tag == "pre" && !isSimplePre(el)) return replaceRaw(el, true);
        // <p><br></p> is how an empty paragraph (a blank line) is saved.
        if (tag == "p") {
            const kids = Array.from(el.childNodes).filter((n) => !(n.nodeType == 3 && !/\S/.test(n.data)));
            if (kids.length == 1 && kids[0].nodeType == 1 && kids[0].localName == "br" && !kids[0].attributes.length)
                el.textContent = "";
        }
        stashAttrs(el, tag == "ol" ? ["start"] : []);
        walk(el);
        return;
    }

    if (tag == "br") {
        stashAttrs(el, []);
        return;
    }

    if (tag == "img") {
        if (!el.hasAttribute("src")) return replaceRaw(el);
        stashAttrs(el, ["src", "alt", "title", "width", "height"]);
        return;
    }

    // An anchor showing nothing but space is a jump target, which a mark on the
    // space would lose wherever the space is trimmed.
    if (
        tag == "a" &&
        el.hasAttribute("name") &&
        !el.textContent.trim() &&
        // (A line break or image can carry the mark itself.)
        !el.querySelector("img, br, dw-user, user")
    ) {
        // Beside text, even loose at the top level, it stays in that line.
        const inLine = [el.previousSibling, el.nextSibling].some(
            (n) => n && (n.nodeType == 3 ? !isSpace(n) : n.nodeType == 1 && !isBlockish(n))
        );
        return inLine ? el.replaceWith(rawInline(restoreUserTags(el.outerHTML))) : replaceRaw(el);
    }

    if (tag == "a" && el.hasAttribute("href")) {
        if (hasBlockDescendant(el)) return replaceRaw(el);
        stashAttrs(el, ["href", "title"]);
        walk(el);
        return;
    }

    if (MODELED_MARK_TAGS.has(tag) && el.attributes.length == 0) {
        if (hasBlockDescendant(el)) return replaceRaw(el);
        walk(el);
        return;
    }

    // Unlinked anchors, <span>, <font>, and modeled marks that carry
    // attributes. Empty ones (<a name="top"></a>) have no text to hang a mark
    // on, so they're kept verbatim.
    if (GENERIC_INLINE_TAGS.indexOf(tag) >= 0) {
        if (isEmpty(el) || hasBlockDescendant(el)) return replaceRaw(el);

        // Marks are an unordered set ranked by type, so a generic element
        // keeps its place only if it sat wholly outside or wholly inside the
        // modeled marks. Wedged between two, it's kept as an opaque fragment.
        const inside = hasModeledAncestor(el);
        if (inside && hasModeledDescendant(el)) return replaceRaw(el);
        if (isTextStyleSpan(el)) {
            const placeholder = el.ownerDocument.createElement("dw-style");
            placeholder.setAttribute("data-style", el.getAttribute("style"));
            while (el.firstChild) placeholder.appendChild(el.firstChild);
            el.replaceWith(placeholder);
            walk(placeholder);
            return;
        }
        if (nestsInEqual(el, inside)) return replaceRaw(el);
        toPlaceholder(el, "dw-inline", inside);
        return;
    }

    if (GENERIC_BLOCK.has(tag)) {
        const kind = classifyBlock(el);
        // A cut list is a mixed wrapper where it can be, which keeps its lines
        // loose; where it can't, it opens as any other <div> of its kind.
        if ((kind == "raw" || isCutList(el)) && isMixedWrapper(el)) return openMixedWrapper(el);
        if (kind == "raw") return replaceRaw(el, true);
        toPlaceholder(el, kind == "container" ? "dw-block" : "dw-textblock");
        return;
    }

    // Something we have no model for at all.
    replaceRaw(el);
}

function walk(parent) {
    Array.from(parent.childNodes).forEach((child) => {
        if (child.nodeType == 1) visit(child);
    });
}

// ---- Casual HTML / Markdown -> rich conversion --------------------------
//
// Casual HTML turns newlines into <br /> and links bare URLs on the server,
// and casual HTML/Markdown turn @name into a user tag. The rte1 format does
// none of that, so converting a casual entry to rich text has to do it
// explicitly or the entry would change when it's next displayed.

const URL_RE = /(https?:\/\/[^\s'"<>]+[a-zA-Z0-9_/&=-])/g;
const MENTION_RE = /(^|[^\w/])@([\w-]+)(?:\.([\w.-]*[\w-]))?(?=$|\W)/gm;

function userPlaceholder(name, site) {
    const el = document.createElement("dw-user");
    el.setAttribute("name", name);
    if (site) el.setAttribute("site", site);
    return el;
}

function mentionsIn(text, sites, out) {
    let last = 0;
    let m;
    MENTION_RE.lastIndex = 0;
    while ((m = MENTION_RE.exec(text))) {
        const site = m[3] ? m[3].toLowerCase() : "";
        // An unknown site means the server leaves it as literal text.
        if (site && !(sites && sites.indexOf(site) >= 0)) continue;
        const start = m.index + m[1].length;
        if (start > last) out.push(document.createTextNode(text.slice(last, start)));
        out.push(userPlaceholder(m[2], site));
        last = m.index + m[0].length;
    }
    if (last < text.length) out.push(document.createTextNode(text.slice(last)));
}

function casualPieces(text, opts, inLink, inCode) {
    // URLs first (the server links before it converts mentions).
    const pieces = [];
    if (opts.links && !inLink) {
        let last = 0;
        let m;
        URL_RE.lastIndex = 0;
        while ((m = URL_RE.exec(text))) {
            if (m.index > last) pieces.push({ text: text.slice(last, m.index) });
            pieces.push({ url: m[1] });
            last = m.index + m[1].length;
        }
        if (last < text.length) pieces.push({ text: text.slice(last) });
    } else {
        pieces.push({ text: text });
    }

    const out = [];
    pieces.forEach((piece) => {
        if (piece.url) {
            const a = document.createElement("a");
            a.setAttribute("href", piece.url);
            a.textContent = piece.url;
            out.push(a);
        } else if (opts.mentions && !inLink && !inCode) {
            mentionsIn(piece.text, opts.sites, out);
        } else {
            out.push(document.createTextNode(piece.text));
        }
    });
    return out;
}

function casualText(textNode, opts, inLink, inCode) {
    const text = textNode.nodeValue;
    if (!/\n/.test(text) && !(opts.links && text.indexOf("http") >= 0) && text.indexOf("@") < 0)
        return;

    // A whitespace-only run between blocks is just source formatting.
    if (text.trim() == "") {
        const prev = textNode.previousSibling;
        const next = textNode.nextSibling;
        if (!prev || !next || isBlockish(prev) || isBlockish(next)) return;
    }

    const frag = document.createDocumentFragment();
    text.split(/\r?\n/).forEach((line, i) => {
        if (i > 0) frag.appendChild(document.createElement("br"));
        if (line)
            casualPieces(line, opts, inLink, inCode).forEach((node) => frag.appendChild(node));
    });
    textNode.replaceWith(frag);
}

const TABLE_PARTS = new Set(["table", "tbody", "tr"]);

function casualWalk(parent, opts, inLink, inCode) {
    Array.from(parent.childNodes).forEach((child) => {
        if (child.nodeType == 3) {
            // Whitespace between a table's rows and cells isn't text.
            if (!TABLE_PARTS.has(parent.localName)) casualText(child, opts, inLink, inCode);
        } else if (child.nodeType == 1) {
            const tag = child.localName;
            // Raw chunks and preformatted text keep their newlines.
            if (tag == "pre" || tag == "dw-html-block" || tag == "dw-raw-inline") return;
            casualWalk(child, opts, inLink || tag == "a", inCode || tag == "code");
        }
    });
}

// The markup importHTML reads a document from: the HTML after the pre-pass that
// gives each block the shape the schema knows. opts as for importHTML.
function prepareImport(html, opts) {
    let source = String(html == null ? "" : html);
    if (opts.casual) source = source.replace(/\s+$/, "");

    const tpl = document.createElement("template");
    keptTables = [];
    splitByCut = new WeakSet();
    openWrappers = !opts.casual;
    chooseMark(source);
    tpl.innerHTML = markCutTags(keepTablesWithStrayCuts(balanceUserTags(balancePollTags(source))));
    pairCutMarkers(tpl.content);
    // Converting is asked for, so images in it may load.
    const inert = () =>
        Array.from(tpl.content.children).filter((el) => opts.convert || !loadsImages(el));
    inert().forEach(flattenFontSizes);
    inert().forEach(pushWrappers);
    if (opts.convert) simplify(tpl.content);
    walk(tpl.content);
    if (opts.casual) casualWalk(tpl.content, opts.casual, false, false);
    return tpl;
}

// opts.casual: { links, mentions, sites } -- see above.
// opts.convert: reshape what has no model (see simplify).
export function importHTML(schema, html, opts) {
    const tpl = prepareImport(html, opts || {});
    return PMDOMParser.fromSchema(schema).parse(tpl.content);
}

// Pasted HTML with its <div> and <center> blocks that carry a style or
// alignment shaped as importHTML would shape them, for the schema to read as it
// does a saved entry: such a block keeps its style rather than being flattened
// to paragraphs. Only those blocks are touched, so the rest of the clipboard reads as it always has.
// Returns the markup as it came when there are none.
export function importPastedHTML(html) {
    const tpl = document.createElement("template");
    tpl.innerHTML = html;
    const styled = Array.from(tpl.content.children).filter(
        (el) =>
            /^(?:div|center)$/.test(el.localName) &&
            (el.hasAttribute("style") || el.hasAttribute("align"))
    );
    if (!styled.length) return html;
    styled.forEach((el) => {
        el.replaceWith(prepareImport(el.outerHTML, {}).content);
    });
    return tpl.innerHTML;
}

// Unwrap a list item's leading attribute-less <p> so it renders "tight". Only
// done when the paragraph is the item's text and anything after it is a nested
// list, so multi-paragraph items aren't merged.
function unwrapTightListItems(root) {
    root.querySelectorAll("li").forEach((li) => {
        const first = li.firstElementChild;
        if (!first || first.tagName != "P" || first.attributes.length) return;
        const rest = Array.from(li.children).slice(1);
        if (!rest.every((el) => el.tagName == "UL" || el.tagName == "OL")) return;
        while (first.firstChild) li.insertBefore(first.firstChild, first);
        li.removeChild(first);
    });
}

// The reverse of the cell handling in visitTable: a cell that was running
// text was given a paragraph to edit in; take it back out.
function unwrapTightCells(root) {
    root.querySelectorAll("td, th").forEach((cell) => {
        if (cell.hasAttribute("data-dw-loose")) {
            cell.removeAttribute("data-dw-loose");
            return;
        }
        const first = cell.firstElementChild;
        if (
            cell.childNodes.length != 1 ||
            !first ||
            first.tagName != "P" ||
            first.attributes.length
        )
            return;
        while (first.firstChild) cell.insertBefore(first.firstChild, first);
        cell.removeChild(first);
    });
}

// The reverse of the body handling in visitDetails.
function unwrapTightDetails(root) {
    root.querySelectorAll("details").forEach((details) => {
        if (details.hasAttribute("data-dw-loose")) {
            details.removeAttribute("data-dw-loose");
            return;
        }
        const body = details.children[1];
        if (details.children.length != 2 || body.tagName != "P" || body.attributes.length) return;
        while (body.firstChild) details.insertBefore(body.firstChild, body);
        body.remove();
    });
}

// Whether a bare paragraph can go back to being loose text: it is still in
// its wrapper or cell, nothing was set on it, that will be read the same way
// next time (which only a top-level wrapper is), and what's beside the line
// still ends it.
function staysLoose(el, root, holds) {
    const parent = el.parentNode;
    const cell = /^t[dh]$/.test(parent.localName);
    const wrapper = parent.localName == "cut" ? parent.parentNode : parent;
    if (!cell && (!wrapper.dwMixed || wrapper.parentNode != root)) return false;
    if (el.attributes.length || !el.childNodes.length) return false;
    // A line that is all it holds reads back as an ordinary <div> or cell.
    const alone = wrapper == parent && wrapper.childNodes.length == 1;
    if (!alone) {
        if (!holds.has(wrapper))
            holds.set(
                wrapper,
                cell
                    ? holdsCellContent(wrapper) &&
                          !tableLoadsImages(wrapper.closest("table"), holds)
                    : holdsWrapperContent(wrapper)
            );
        if (!holds.get(wrapper)) return false;
    }
    return [true, false].every((before) => {
        const near = before ? el.previousElementSibling : el.nextElementSibling;
        if (!near) return true;
        if (near.localName == "cut")
            return breaksLine(el, !before) || breaksLine(near, before);
        // A paragraph or heading ends the line; another bare one doesn't.
        return near.localName != "dw-bare";
    });
}

// The reverse of wrapLines. A bare paragraph that can't be loose text any
// more is an ordinary paragraph.
function unwrapBare(root) {
    const bare = Array.from(root.querySelectorAll("dw-bare"));
    // Decided for all of them before any changes, looking at each wrapper once.
    const holds = new Map();
    const loose = new Set(bare.filter((el) => staysLoose(el, root, holds)));
    bare.forEach((el) => {
        let into;
        if (loose.has(el)) {
            into = el.ownerDocument.createDocumentFragment();
        } else {
            into = el.ownerDocument.createElement("p");
            Array.from(el.attributes).forEach((a) => into.setAttribute(a.name, a.value));
        }
        // One at a time: a long list has more nodes than a call takes arguments.
        while (el.firstChild) into.appendChild(el.firstChild);
        el.replaceWith(into);
    });
}

let exportDocument = null;

function inertDocument() {
    return exportDocument || (exportDocument = document.implementation.createHTMLDocument(""));
}

function buildSerializer(schema, rawChunks) {
    const nodes = DOMSerializer.nodesFromSchema(schema);
    const placeholder = (html) => {
        const el = inertDocument().createElement("dw-raw-placeholder");
        el.setAttribute("data-key", String(rawChunks.push(html) - 1));
        return el;
    };
    // Set one at a time: an attribute spec would rewrite the style. The mark
    // tells unwrapBare which <div>s are wrappers.
    nodes.html_mixed = (node) => {
        const dom = inertDocument().createElement(node.attrs.tag == "center" ? "center" : "div");
        const extra = wrapperAttrs(node.attrs.extra);
        Object.keys(extra).forEach((name) => dom.setAttribute(name, extra[name]));
        dom.dwMixed = true;
        return { dom, contentDOM: dom };
    };
    nodes.html_block = (node) => placeholder(node.textContent);
    nodes.html_inline = (node) => {
        const el = placeholder(node.attrs.html);
        el.dwInline = node.attrs.html;
        return el;
    };
    return new DOMSerializer(nodes, DOMSerializer.marksFromSchema(schema));
}

// Collapse the newlines the casual-HTML cleaner would turn into <br />, except
// where it leaves them alone (<pre>, <textarea>, scripts, styles).
export function flattenNewlines(html) {
    return html
        .split(/(<(pre|textarea|script|style)\b[\s\S]*?<\/\2\s*>)/i)
        .map((part, i) => (i % 3 == 0 ? part.replace(/\s*\r?\n\s*/g, " ") : i % 3 == 1 ? part : ""))
        .join("");
}

// The reverse of the cut splitting in importHTML. A lead-joined cut's first
// paragraph goes back into the paragraph before it, and a tail-joined cut's
// last paragraph takes back the paragraph after it:
//
//     <p>start</p> <cut><p>hidden</p></cut> <p>rest</p>
//         -> <p>start<cut>hidden</cut>rest</p>
//     <p>start</p> <cut><p>hidden 1</p><p>hidden 2</p></cut>
//         -> <p>start<cut>hidden 1</p><p>hidden 2</p></cut>
//
// The result isn't a tree, so the DOM can't build it: the joins are marked
// with numbered control characters and made on the serialized text. Returns
// the function that does that.
function markCutJoins(root) {
    const mark = (kind, n) => "\u0002" + kind + n + "\u0002";
    const plainP = (el) => isParagraph(el) && !el.attributes.length;
    const joins = [];
    root.querySelectorAll("cut").forEach((cut, n) => {
        const lead = cut.hasAttribute("data-dw-lead");
        const tail = cut.hasAttribute("data-dw-tail");
        const leadSpace = cut.getAttribute("data-dw-lead") == "space";
        const tailSpace = cut.getAttribute("data-dw-tail") == "space";
        cut.removeAttribute("data-dw-lead");
        cut.removeAttribute("data-dw-tail");
        const before = cut.previousElementSibling;
        const after = cut.nextElementSibling;
        const first = cut.firstElementChild;
        const last = cut.lastElementChild;
        const joinLead = lead && isParagraph(before);
        // The rest of the paragraph rejoins it; its own attributes are dropped,
        // so they have to be the ones the paragraph already has.
        const outer = lead ? before : last;
        const sameAs = (a, b) =>
            isParagraph(a) && isParagraph(b) && a.attributes.length == b.attributes.length &&
            Array.from(a.attributes).every((at) => b.getAttribute(at.name) === at.value);
        const joinTail = tail && isParagraph(last) && (plainP(after) || sameAs(after, outer));
        if (!joinLead && !joinTail) return;

        cut.prepend(document.createTextNode(mark("C", n)));
        if (joinLead) {
            before.append(document.createTextNode((leadSpace ? " " : "") + mark("L", n)));
            if (plainP(first)) first.prepend(document.createTextNode(mark("F", n)));
        } else if (first == last && plainP(first)) {
            // Only the tail joins: <p><cut>hidden</cut>rest</p>.
            first.prepend(document.createTextNode(mark("S", n)));
        }
        if (joinTail) {
            last.append(document.createTextNode(mark("E", n)));
            after.prepend(document.createTextNode(mark("T", n) + (tailSpace ? " " : "")));
        } else if (joinLead && first == last && plainP(first)) {
            // Only the lead joins, and the cut is that one paragraph's end:
            // <p>start<cut>hidden</cut></p>.
            first.append(document.createTextNode(mark("Z", n)));
        }
        joins.push(n);
    });
    return (html) => {
        joins.forEach((n) => {
            const m = (kind) => mark(kind, n);
            // This cut's opening tag, which its C marker directly follows.
            const cutOpen = '(<cut\\b(?:[^>"]|"[^"]*")*>)' + m("C");
            html = html
                .replace(new RegExp(m("L") + "</p>\\s*" + cutOpen + "<p>" + m("F")), "$1")
                .replace(new RegExp(m("L") + "</p>\\s*" + cutOpen), "$1</p>")
                .replace(new RegExp(cutOpen + "<p>" + m("S")), "<p>$1")
                .replace(new RegExp(m("E") + "</p>(</cut>)\\s*<p\\b[^>]*>" + m("T")), "$1")
                .replace(new RegExp(m("Z") + "</p></cut>"), "</cut></p>");
        });
        return html.replace(/\u0002[A-Z]\d+\u0002/g, "");
    };
}

// For casual HTML, write plain paragraphs the way casual HTML is written:
// text with a blank line between paragraphs and a newline for each line
// break, which the casual cleaner turns back into <br />s. Everything else
// stays markup, on one line, since a newline beside it would become a
// stray <br />. The newlines are \u0003 until flattenNewlines has run.
//
// A blank paragraph is a blank line, and an HTML block holding inline markup
// (a link) is a line of its own, like a paragraph.
function casualParagraphs(root, inlineRaw) {
    const plain = (el) =>
        isParagraph(el) && !el.attributes.length && el.textContent.indexOf("\u0002") < 0;
    const rawLine = (el) =>
        el.nodeType == 1 && el.localName == "dw-raw-placeholder" && inlineRaw(el.getAttribute("data-key"));
    let lastWasText = false;
    let blanks = 0;
    Array.from(root.childNodes).forEach((node) => {
        const para = plain(node);
        if (!para && !rawLine(node)) {
            lastWasText = false;
            blanks = 0;
            return;
        }
        if (para && !hasContent(node)) {
            // A blank line: one more line break before whatever comes next.
            // (Two separate paragraphs; one after a block, which already
            // ends its line, is a blank line by itself.)
            node.remove();
            blanks++;
            return;
        }
        if (para)
            node.querySelectorAll("br").forEach((br) => {
                if (!br.closest("pre")) br.replaceWith(document.createTextNode("\u0003"));
            });
        const sep = (lastWasText ? "\u0003\u0003" : "") + "\u0003".repeat(blanks);
        if (sep) node.before(document.createTextNode(sep));
        if (para) node.replaceWith(...node.childNodes);
        lastWasText = true;
        blanks = 0;
    });
}

// Whether preserved HTML starts with something that's a block on the page,
// so it needs no line break of its own around it in casual HTML.
function blockLevelHTML(html) {
    return /^\s*<(?:table|div|p|ul|ol|dl|blockquote|pre|h[1-6]|hr|form|center|iframe|object|embed|video|audio|details|fieldset|cut|lj-cut|poll|lj-poll|(?:lj-)?poll-\d+|site-embed|lj-embed|lj-raw|raw-code|style|script)\b/i.test(html || "");
}

// An empty paragraph is a blank line in the editor, but <p></p> takes no
// room on the page; a line break in it makes it the blank line it looked
// like. (importHTML reads <p><br></p> back as an empty paragraph.)
function blankParagraphs(root) {
    root.querySelectorAll("p").forEach((p) => {
        if (!p.childNodes.length) p.appendChild(document.createElement("br"));
    });
}

// opts.flatten: produce source for casual HTML: plain paragraphs as lines of
// text, and no other newlines for the server to turn into line breaks.
export function exportHTML(schema, doc, opts) {
    opts = opts || {};

    // Collect the top-level blocks, dropping a trailing empty paragraph: the
    // editor keeps one after block containers (cuts, lists, ...) so you can
    // always type past them, but it's an editing affordance, not content.
    const children = [];
    doc.content.forEach((child) => children.push(child));
    while (
        children.length > 1 &&
        children[children.length - 1].type.name == "paragraph" &&
        !children[children.length - 1].attrs.extra &&
        children[children.length - 1].content.size == 0
    )
        children.pop();

    // An empty document is a single empty paragraph; submit it as nothing.
    if (
        children.length == 1 &&
        children[0].type.name == "paragraph" &&
        !children[0].attrs.extra &&
        children[0].content.size == 0
    )
        return "";

    const rawChunks = [];
    const serializer = buildSerializer(schema, rawChunks);

    // Serialize each top-level block on its own line, for readable source if
    // the entry is later opened in raw HTML mode. rte1 never adds automatic
    // linebreaks, so the whitespace is cosmetic.
    const out = inertDocument();
    const div = out.createElement("div");
    const wasRaw = render.raw;
    render.raw = true;
    try {
        children.forEach((child, i) => {
            if (i && !opts.flatten) div.appendChild(out.createTextNode("\n\n"));
            div.appendChild(serializer.serializeNode(child, { document: out }));
        });
    } finally {
        render.raw = wasRaw;
    }

    // First, so that what's left of a bare paragraph is a plain <p> to the
    // steps below.
    unwrapBare(div);

    // List items serialize as <li><p>text</p></li>, but a block <p> inside
    // an <li> makes the browser drop the marker onto its own line with the
    // text below it. For the common single-paragraph item, unwrap the <p>
    // so it renders "tight" (<li>text</li>) -- matching what the editor
    // shows. Multi-block items keep their <p>s (they're genuinely loose).
    unwrapTightListItems(div);
    unwrapTightCells(div);
    unwrapTightDetails(div);
    const joinCuts = markCutJoins(div);
    if (opts.flatten) casualParagraphs(div, (key) => !blockLevelHTML(rawChunks[+key]));
    else blankParagraphs(div);

    // Swap raw-HTML placeholders for markers that survive innerHTML
    // escaping, then substitute the literal chunks back in. </user> is
    // conventionally omitted, but only in markup we generated -- never
    // inside a raw chunk, which is emitted exactly as stored.
    div.querySelectorAll("dw-raw-placeholder").forEach((ph) => {
        ph.replaceWith(
            document.createTextNode("\u0001DWRAW" + ph.getAttribute("data-key") + "\u0001")
        );
    });
    let markup = div.innerHTML.replace(/<\/user>/g, "");
    // Casual HTML: each list item on its own line. A newline between items
    // would be a <br /> in the list, so it goes inside the tags instead,
    // where it's only whitespace: <ul\n><li>one</li\n><li>two</li\n></ul>.
    if (opts.flatten)
        markup = markup
            .replace(/<((?:ul|ol)\b[^>]*)>(?=<li[\s>])/g, "<$1\u0003>")
            .replace(/<\/li>(?=<(?:li[\s>]|\/ul>|\/ol>))/g, "</li\u0003>");
    const html = joinCuts(markup).replace(
        /\u0001DWRAW(\d+)\u0001/g,
        (m, key) => rawChunks[+key]
    );
    return opts.flatten ? flattenNewlines(html).replace(/\u0003/g, "\n") : html;
}

// If pasted plain text is Dreamwidth block markup (a poll, an embed), return
// it so it can become an HTML block rather than literal, escaped text.
export function rawBlockFromText(text) {
    const trimmed = String(text || "").trim();
    const m = /^<(poll|lj-poll|site-embed|lj-embed|iframe|object|embed)\b/i.exec(trimmed);
    if (!m) return null;
    // <embed> has no closing tag.
    if (m[1].toLowerCase() == "embed") return /^<embed\b[^<]*>$/i.test(trimmed) ? trimmed : null;
    const closer = new RegExp("</" + m[1] + "\\s*>$|/>$", "i");
    return closer.test(trimmed) ? trimmed : null;
}
