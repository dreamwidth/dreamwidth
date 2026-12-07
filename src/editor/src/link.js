// src/editor/src/link.js
//
// Links already in the document: finding what the Link command would change,
// and changing or removing it.
//
// Authors:
//     Mark Smith <mark@qq.is>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself.  For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

import { Mark } from "prosemirror-model";
import { TextSelection } from "prosemirror-state";

// Whether neighbouring content a and b is saved inside one element for mark.
// The element stays open only while the marks down to and including it are the
// same: formatting inside it may change, but not what is wrapped around it.
function shareElement(a, b, mark) {
    const through = (node) => {
        const at = node.marks.findIndex((m) => m.eq(mark));
        return at < 0 ? null : node.marks.slice(0, at + 1);
    };
    const first = through(a);
    const second = through(b);
    return !!first && !!second && Mark.sameSet(first, second);
}

// The bounds of the saved element for mark that holds the content at pos.
function elementBounds(doc, pos, mark) {
    const $pos = doc.resolve(pos);
    const parent = $pos.parent;
    let first = $pos.index();
    let last = first;
    while (first > 0 && shareElement(parent.child(first - 1), parent.child(first), mark)) first--;
    while (
        last + 1 < parent.childCount &&
        shareElement(parent.child(last), parent.child(last + 1), mark)
    )
        last++;

    let from = $pos.start();
    for (let i = 0; i < first; i++) from += parent.child(i).nodeSize;
    let to = from;
    for (let i = first; i <= last; i++) to += parent.child(i).nodeSize;
    return { from, to };
}

// The whole link holding the content at pos, as selectedLinks() returns it.
function wholeLink(doc, pos, mark) {
    const { from, to } = elementBounds(doc, pos, mark);
    return { href: mark.attrs.href, spans: [{ from, to, mark }] };
}

// A change to one link can cover several nodes with different formatting.
// Keep those nodes in one span so marking them takes a single range operation.
function collectLinkSpans(doc, type, start, end, spans) {
    doc.nodesBetween(start, end, (node, pos, parent) => {
        if (!node.isInline || !parent.type.allowsMarkType(type)) return;
        const from = Math.max(pos, start);
        const to = Math.min(pos + node.nodeSize, end);
        const mark = type.isInSet(node.marks) || null;
        const last = spans[spans.length - 1];
        if (
            last &&
            last.to === from &&
            (mark ? shareElement(last.node, node, mark) : !last.mark)
        ) {
            last.to = to;
            last.node = node;
        } else {
            spans.push({ from, to, mark, node });
        }
    });
}

// What the Link command would change, or null if there's no link at the cursor
// or in the selection: spans of { from, to, mark } (mark is null where
// unlinked), and the URL to show for them.
//
// A cursor or selection within one link stands for that whole link. A selection
// holding anything more stands for just what's selected, range by range (a
// table cell selection has one per cell), and has no one URL to show.
export function selectedLinks(state) {
    const type = state.schema.marks.link;
    const { doc, selection } = state;

    if (selection.empty) {
        // The cursor is in a link only with that same link on both sides: not
        // at its edge, nor where it meets another that looks just like it.
        const { nodeBefore, nodeAfter } = selection.$from;
        const mark = nodeAfter && type.isInSet(nodeAfter.marks);
        return mark && nodeBefore && shareElement(nodeBefore, nodeAfter, mark)
            ? wholeLink(doc, selection.from, mark)
            : null;
    }

    const spans = [];
    selection.ranges.forEach(({ $from, $to }) =>
        collectLinkSpans(doc, type, $from.pos, $to.pos, spans)
    );
    if (!spans.some((span) => span.mark)) return null;

    const { from, mark } = spans[0];
    if (mark && selection.ranges.length == 1) {
        const whole = wholeLink(doc, from, mark);
        const [bounds] = whole.spans;
        // Inspect the original selection as well as its inline spans: a
        // paragraph break or code block can extend it without adding a span.
        if (selection.from >= bounds.from && selection.to <= bounds.to) return whole;
    }
    return { href: "", spans };
}

// An <a> without an href, kept as a generic mark.
function isAnchor(mark) {
    return (
        (mark.type.name == "html_mark" || mark.type.name == "html_mark_inner") &&
        mark.attrs.tag == "a"
    );
}

// Whether content is or holds an <a> of its own: a generic mark, or one inside
// HTML kept verbatim.
function hasAnchor(node) {
    if (node.marks.some(isAnchor)) return true;
    if (node.type.name != "html_inline") return false;

    // A template's content is inert: nothing in it loads or runs.
    const template = document.createElement("template");
    template.innerHTML = node.attrs.html;
    return !!template.content.querySelector("a");
}

// Link the content between from and to, going round anchors: an <a> inside
// another is pulled apart when the entry is next read.
export function addLink(tr, from, to, mark) {
    let start = from;
    tr.doc.nodesBetween(from, to, (node, pos) => {
        if (!node.isInline || !hasAnchor(node)) return;
        if (start < pos) tr.addMark(start, pos, mark);
        start = Math.min(pos + node.nodeSize, to);
    });
    if (start < to) tr.addMark(start, to, mark);
}

// A transaction inserting href, linked to itself, at the cursor. Inside a named
// anchor it goes just after the anchor instead, which would otherwise be split
// into two with the same name.
export function insertLink(state, href) {
    const node = state.schema.text(href, [state.schema.marks.link.create({ href })]);
    const { from, $from } = state.selection;
    const { nodeBefore, nodeAfter } = $from;

    let after = 0;
    if (nodeBefore && nodeAfter) {
        nodeAfter.marks.forEach((mark) => {
            if (isAnchor(mark) && shareElement(nodeBefore, nodeAfter, mark))
                after = Math.max(after, elementBounds(state.doc, from, mark).to);
        });
    }
    if (!after) return state.tr.replaceSelectionWith(node, false);

    const tr = state.tr.insert(after, node);
    tr.setSelection(TextSelection.create(tr.doc, after + node.nodeSize));
    return tr.scrollIntoView();
}

// Changing part of a link splits it in two. An id or name must stay unique, so
// only the piece at the link's start keeps it. from and to bound the link as it
// was before the change.
function keepIdentifiersAtStart(tr, { from, to }) {
    const type = tr.doc.type.schema.marks.link;
    const fragments = [];
    collectLinkSpans(tr.doc, type, from, to, fragments);
    fragments.slice(1).forEach(({ from, to, mark }) => {
        const extra = Object.assign({}, mark.attrs.extra);
        delete extra.id;
        delete extra.name;
        const attrs = Object.assign({}, mark.attrs, {
            extra: Object.keys(extra).length ? extra : null,
        });
        tr.addMark(from, to, type.create(attrs));
    });
}

// A transaction pointing what selectedLinks() found at href, or unlinking it if
// href is false. Content already linked keeps its link's other attributes.
export function changeLinks(state, links, href) {
    const type = state.schema.marks.link;
    const tr = state.tr;
    links.spans.forEach(({ from, to, mark }) => {
        if (href === false) tr.removeMark(from, to, type);
        else addLink(tr, from, to, type.create(Object.assign({}, mark && mark.attrs, { href })));
    });
    if (href !== false) {
        const processed = new Set();
        links.spans.forEach(({ from, mark }) => {
            const extra = mark && mark.attrs.extra;
            if (!extra || href === mark.attrs.href || !("id" in extra || "name" in extra)) return;
            const [original] = wholeLink(state.doc, from, mark).spans;
            if (processed.has(original.from)) return;
            processed.add(original.from);
            keepIdentifiersAtStart(tr, original);
        });
    }
    return tr;
}
