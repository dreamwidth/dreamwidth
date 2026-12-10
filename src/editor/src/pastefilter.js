// src/editor/src/pastefilter.js
//
// What may come into a comment from somewhere else. The comment cleaner shows
// a tag it doesn't allow as literal text, so content pasted or dropped into the
// comment editor loses such tags and keeps their contents. For anonymous
// commenters the cleaner also eats tables and <font> along with everything in
// them, so those are flattened to their text first.
//
// Only newly arriving content is filtered. A comment being edited or
// redisplayed is imported exactly as an entry is (serialize.js). Text put into
// an HTML block, typed, pasted or dropped, is the poster's source and is left
// as it is: they can see all of it, and the server cleans it like any HTML.
//
// A "settings" object is { profile, allowedTags }: the editor profile, and the
// Set of tags the comment cleaner allows (null if the page didn't say).
//
// Authors:
//     Mark Smith <mark@qq.is>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself.  For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

import { Fragment, Slice } from "prosemirror-model";
import { importHTML, restoreUserTags, chooseMark, isBlockish } from "./serialize.js";

// Removed with everything in them: the cleaner would escape or eat them, or
// (head, title, ...) their text was never part of what was copied.
const DROPPED_TAGS = new Set([
    "poll",
    "lj-poll",
    "iframe",
    "object",
    "embed",
    "script",
    "style",
    "noscript",
    "title",
    "head",
    "template",
]);

// Removed, keeping what is in them. A comment has no embeds, but to the parser
// neither closes itself: after a hand-written <site-embed />, what follows is
// parsed as inside it.
const UNWRAPPED_TAGS = new Set(["site-embed", "lj-embed"]);

// Block elements that aren't allowed in comments become <div>, which a paste
// reads as a paragraph break, so their text doesn't run together.
const BLOCK_ALIASES = new Set([
    "article",
    "aside",
    "dialog",
    "fieldset",
    "figcaption",
    "figure",
    "footer",
    "header",
    "hgroup",
    "main",
    "nav",
    "section",
]);

// Dreamwidth's user tag, and the elements the editor's own clipboard uses.
const ALWAYS_KEPT = new Set(["user", "dw-user", "dw-html-block", "dw-raw-inline"]);

const TABLE_TAGS = new Set([
    "table",
    "caption",
    "colgroup",
    "col",
    "thead",
    "tbody",
    "tfoot",
    "tr",
    "td",
    "th",
]);

const TABLE_NODES = new Set(["table", "table_row", "table_cell", "table_header"]);

// A posted poll's placeholder, <poll-123>. It is never closed, so what follows
// it is parsed as its contents.
const POLL_PLACEHOLDER = /^(?:lj-)?poll-\d+$/;

export function isCommentProfile(profile) {
    return profile == "comment" || profile == "anon";
}

function allows(settings, tag) {
    if (settings.profile == "anon" && (TABLE_TAGS.has(tag) || tag == "font")) return false;
    return ALWAYS_KEPT.has(tag) || !settings.allowedTags || settings.allowedTags.has(tag);
}

function unwrap(el) {
    el.replaceWith(...el.childNodes);
}

// A table cell's (or caption's) content as blocks: runs of text and inline
// elements are each given a paragraph.
function asBlocks(source) {
    const doc = source.ownerDocument;
    const blocks = doc.createDocumentFragment();
    let run = [];
    const endRun = () => {
        if (run.some((n) => n.nodeType == 1 || (n.nodeType == 3 && /\S/.test(n.data)))) {
            const p = doc.createElement("p");
            run.forEach((n) => p.appendChild(n));
            blocks.appendChild(p);
        }
        run = [];
    };
    Array.from(source.childNodes).forEach((child) => {
        if (child.nodeType == 1 && isBlockish(child)) {
            endRun();
            blocks.appendChild(child);
        } else {
            run.push(child);
        }
    });
    endRun();
    return blocks;
}

// Replace every table with its text in reading order: the caption, then each
// cell. Innermost tables first, so a cell's own tables are already text.
// Returns whether there was anything of a table to replace.
function flattenTables(root) {
    const found = !!root.querySelector(Array.from(TABLE_TAGS).join(","));
    Array.from(root.querySelectorAll("table"))
        .reverse()
        .forEach((table) => {
            const out = table.ownerDocument.createDocumentFragment();
            Array.from(table.children)
                .filter((el) => el.localName == "caption")
                .forEach((caption) => out.appendChild(asBlocks(caption)));
            Array.from(table.rows).forEach((row) =>
                Array.from(row.cells).forEach((cell) => out.appendChild(asBlocks(cell)))
            );
            table.replaceWith(out);
        });

    // Table parts that came without their table.
    Array.from(root.querySelectorAll(Array.from(TABLE_TAGS).join(",")))
        .reverse()
        .forEach((el) => {
            const tag = el.localName;
            if (tag == "td" || tag == "th" || tag == "caption") el.replaceWith(asBlocks(el));
            else unwrap(el);
        });
    return found;
}

// The editor's own clipboard records the nodes around what was copied, and
// pasting rebuilds them. Forget that where it would rebuild something this
// profile can't hold.
function dropSliceContext(root, settings) {
    root.querySelectorAll("[data-pm-slice]").forEach((el) => {
        const m = /^\d+ \d+(?: (-\d+))? (.*)/.exec(el.getAttribute("data-pm-slice") || "");
        if (!m) return;
        let context = [];
        try {
            context = JSON.parse(m[2]);
        } catch (e) {
            // no context to rebuild
        }
        // not something the editor wrote, and not safe to rebuild from
        if (!Array.isArray(context)) return el.removeAttribute("data-pm-slice");
        const rebuilds = context.some(
            (name) => name == "cut" || (settings.profile == "anon" && TABLE_NODES.has(name))
        );
        // m[1]: table wrappers added around copied cells, which go when
        // tables are flattened.
        if (rebuilds || (settings.profile == "anon" && m[1])) el.removeAttribute("data-pm-slice");
    });
}

// Dreamwidth's user tag is written unclosed too: put what the parser took for
// its contents back after it, and have the editor's placeholder stand for it,
// marked as serialize.js marks its own.
function closeUserTags(root, mark) {
    Array.from(root.querySelectorAll("user, lj"))
        .reverse()
        .forEach((el) => {
            const user = el.ownerDocument.createElement("dw-user");
            user.setAttribute(mark, el.localName);
            // moved as they are: some names the parser reads can't be set
            Array.from(el.attributes).forEach((a) =>
                user.setAttributeNode(el.removeAttributeNode(a))
            );
            el.replaceWith(user, ...el.childNodes);
        });
}

// HTML parsed, inertly, ready for the policy. The source is never rewritten
// first: what looks like a tag in an attribute's value has to stay as it is.
function parseSource(html) {
    const source = String(html);
    const tpl = document.createElement("template");
    tpl.innerHTML = source;
    closeUserTags(tpl.content, chooseMark(source));
    return tpl;
}

// Cut parsed HTML down to what the comment can hold, in place. Returns whether
// anything had to go.
function applyPolicy(root, settings) {
    let changed = false;

    // Deepest first, so unwrapping an element never loses track of its children.
    Array.from(root.querySelectorAll("*"))
        .reverse()
        .forEach((el) => {
            const tag = el.localName;
            const dropped = DROPPED_TAGS.has(tag);
            const cut = tag == "cut" || tag == "lj-cut";
            // Taken away, keeping what is in them.
            const wrapper = cut || UNWRAPPED_TAGS.has(tag) || POLL_PLACEHOLDER.test(tag);
            // Anonymous tables are flattened below, as a whole.
            const table = settings.profile == "anon" && TABLE_TAGS.has(tag);
            if (!dropped && !wrapper && (table || allows(settings, tag))) return;

            changed = true;
            if (dropped) return el.remove();
            if (!wrapper && BLOCK_ALIASES.has(tag)) {
                const div = el.ownerDocument.createElement("div");
                const slice = el.getAttribute("data-pm-slice");
                if (slice) div.setAttribute("data-pm-slice", slice);
                while (el.firstChild) div.appendChild(el.firstChild);
                return el.replaceWith(div);
            }
            unwrap(el);
        });

    if (settings.profile == "anon" && flattenTables(root)) changed = true;
    return changed;
}

// Pasted (or dropped-in) HTML, before the editor parses it. removed: something
// was taken out of it.
export function filterPastedHTML(html, settings) {
    const tpl = parseSource(html);
    dropSliceContext(tpl.content, settings);
    const removed = applyPolicy(tpl.content, settings);
    return { html: tpl.innerHTML, removed };
}

// The source an HTML block (or inline piece of raw HTML) carries, under the same
// policy. null if all of it is allowed, so that it can stay exactly as written.
function filterSource(html, settings) {
    const tpl = parseSource(html);
    return applyPolicy(tpl.content, settings) ? restoreUserTags(tpl.innerHTML) : null;
}

// Whether there is any text, or anything such as an image or a rule, in a slice.
export function hasContent(slice) {
    let found = false;
    slice.content.descendants((node) => {
        if (node.isLeaf) found = true;
        return !found;
    });
    return found;
}

// The inline content of a document, for putting where only inline content goes.
function inlineContent(doc) {
    const out = [];
    doc.descendants((node) => {
        if (!node.isTextblock) return true;
        if (out.length) out.push(doc.type.schema.nodes.hard_break.create());
        node.content.forEach((child) => out.push(child));
        return false;
    });
    return out;
}

function nodesOf(fragment) {
    const nodes = [];
    fragment.forEach((node) => nodes.push(node));
    return nodes;
}

// openStart/openEnd count how deeply the first and last nodes are open, as in
// a Slice; the result says what they are once wrappers are taken away.
function filterFragment(fragment, openStart, openEnd, settings, reimported) {
    const nodes = [];
    let start = 0;
    let end = 0;
    let changed = false;
    fragment.forEach((child, offset, index) => {
        const first = index == 0;
        const last = index == fragment.childCount - 1;
        const result = filterNode(
            child,
            first ? openStart : 0,
            last ? openEnd : 0,
            settings,
            reimported
        );
        if (first) start = result.openStart;
        if (last) end = result.openEnd;
        if (result.changed) changed = true;
        nodes.push(...result.nodes);
    });
    return {
        content: changed ? Fragment.from(nodes) : fragment,
        openStart: start,
        openEnd: end,
        changed,
    };
}

function filterNode(node, openStart, openEnd, settings, reimported) {
    const schema = node.type.schema;
    const name = node.type.name;
    const marks = node.marks.filter(
        (mark) =>
            (mark.type != schema.marks.html_mark && mark.type != schema.marks.html_mark_inner) ||
            allows(settings, mark.attrs.tag)
    );
    const marksChanged = marks.length != node.marks.length;
    const result = (nodes, start, end, changed) => ({
        nodes,
        openStart: start,
        openEnd: end,
        changed,
    });

    if (node.isText)
        return result([marksChanged ? node.mark(marks) : node], 0, 0, marksChanged);

    // reimported: this is what an HTML block was just turned into, and its
    // source has been through the policy already.
    if (!reimported && (name == "html_block" || name == "html_inline")) {
        const html = name == "html_block" ? node.textContent : node.attrs.html;
        const source = filterSource(html, settings);
        if (source != null) {
            if (!source.trim()) return result([], 0, 0, true);
            const doc = importHTML(schema, source);
            if (name == "html_inline") return result(inlineContent(doc), 0, 0, true);
            const nodes = nodesOf(filterFragment(doc.content, 0, 0, settings, true).content);
            return result(
                nodes,
                openStart && nodes[0].isTextblock ? 1 : 0,
                openEnd && nodes[nodes.length - 1].isTextblock ? 1 : 0,
                true
            );
        }
    }

    const inner = filterFragment(
        node.content,
        Math.max(0, openStart - 1),
        Math.max(0, openEnd - 1),
        settings,
        reimported
    );

    const unwrapped =
        name == "cut" ||
        (settings.profile == "anon" && TABLE_NODES.has(name)) ||
        (name == "html_container" && !allows(settings, node.attrs.tag));
    if (unwrapped)
        return result(
            nodesOf(inner.content),
            openStart ? inner.openStart : 0,
            openEnd ? inner.openEnd : 0,
            true
        );

    let copy = node;
    if (name == "html_textblock" && !allows(settings, node.attrs.tag))
        copy = schema.nodes.paragraph.create(null, inner.content, marks);
    else {
        if (inner.changed) {
            // Something that can't be left empty gets an empty paragraph.
            copy =
                !inner.content.size && !node.type.validContent(inner.content)
                    ? node.type.createAndFill(node.attrs, null, node.marks)
                    : node.copy(inner.content);
        }
        if (marksChanged) copy = copy.mark(marks);
    }
    return result(
        [copy],
        inner.changed && openStart ? 1 + inner.openStart : openStart,
        inner.changed && openEnd ? 1 + inner.openEnd : openEnd,
        copy !== node
    );
}

// The parsed form of the same rules. It also catches what the HTML pass can't:
// nodes copied within the editor, which pasting rebuilds from its own records,
// and slices dragged without going through HTML at all.
export function filterSlice(slice, settings) {
    const result = filterFragment(slice.content, slice.openStart, slice.openEnd, settings, false);
    return result.changed ? new Slice(result.content, result.openStart, result.openEnd) : slice;
}
