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
import { LinkMarksStep, addEdit, hasAnchor, isAnchor } from "./linkstep.js";
import { newLinkIdentity } from "./schema.js";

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

// The selection's ranges in document order. (A table cell selection lists the
// cell its head is in first.)
function orderedRanges(selection) {
    return selection.ranges.slice().sort((a, b) => a.$from.pos - b.$from.pos);
}

// A textblock's inline content, cut where the ranges start and end: pieces of
// { from, to, node, selected }. next is the first range that may reach it.
function cutAtRanges(block, start, ranges, next) {
    const pieces = [];
    let pos = start;
    for (let i = 0; i < block.childCount; i++) {
        const node = block.child(i);
        const end = pos + node.nodeSize;
        let done = pos;
        while (next < ranges.length && ranges[next].from < end) {
            const from = Math.max(ranges[next].from, done);
            const to = Math.min(ranges[next].to, end);
            if (from < to) {
                if (done < from) pieces.push({ from: done, to: from, node, selected: false });
                pieces.push({ from, to, node, selected: true });
                done = to;
            }
            if (ranges[next].to > end) break;
            next++;
        }
        if (done < end) pieces.push({ from: done, to: end, node, selected: false });
        pos = end;
    }
    return pieces;
}

// Calls visit with the pieces of each textblock that can hold a link and that
// any range reaches, in one walk of the document however many ranges there are.
// The ranges, of { from, to }, are in order and don't overlap.
function eachTextblock(doc, type, ranges, visit) {
    let next = 0;
    const walk = (parent, start) => {
        let pos = start;
        for (let i = 0; i < parent.childCount && next < ranges.length; i++) {
            const child = parent.child(i);
            const end = pos + child.nodeSize;
            while (next < ranges.length && ranges[next].to <= pos) next++;
            if (next < ranges.length && ranges[next].from < end) {
                if (!child.inlineContent) walk(child, pos + 1);
                else if (child.type.allowsMarkType(type))
                    visit(cutAtRanges(child, pos + 1, ranges, next));
            }
            pos = end;
        }
    };
    walk(doc, 0);
}

// The selected content in spans of one saved link, or of none.
function linkSpans(doc, type, ranges) {
    const spans = [];
    eachTextblock(doc, type, ranges, (pieces) =>
        pieces.forEach(({ from, to, node, selected }) => {
            if (!selected) return;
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
        })
    );
    return spans;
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

    const ranges = orderedRanges(selection).map(({ $from, $to }) => ({
        from: $from.pos,
        to: $to.pos,
    }));
    const spans = linkSpans(doc, type, ranges);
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

// A transaction inserting href, linked to itself, at the cursor. Inside a named
// anchor it goes just after the anchor instead, which would otherwise be split
// into two with the same name.
export function insertLink(state, href) {
    const mark = state.schema.marks.link.create({ href, identity: newLinkIdentity() });
    const node = state.schema.text(href, [mark]);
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

// A piece split off a link: a link of its own from then on. An id or name must
// stay unique, so it doesn't take those along.
function splitOff(mark) {
    const extra = Object.assign({}, mark.attrs.extra);
    delete extra.id;
    delete extra.name;
    return mark.type.create(
        Object.assign({}, mark.attrs, {
            extra: Object.keys(extra).length ? extra : null,
            identity: newLinkIdentity(),
        })
    );
}

// The changes to one saved link, given as the pieces it is made of, for giving
// the link attributes in attrs to the selected ones, or unlinking them if attrs
// is false.
function changeOne(pieces, mark, attrs, edit) {
    if (attrs === false) {
        pieces.forEach(({ from, to, selected }) => selected && edit(from, to, mark, null));
        return;
    }
    const changed = mark.type.create(Object.assign({}, mark.attrs, attrs));
    if (changed.eq(mark) || !pieces.some((piece) => piece.selected)) return;

    const parts = [];
    pieces.forEach(({ from, to, node, selected }) => {
        const next = selected && !hasAnchor(node) ? changed : mark;
        const last = parts[parts.length - 1];
        if (last && last.mark === next) last.to = to;
        else parts.push({ from, to, mark: next });
    });
    parts.forEach((part, i) => {
        const after = i ? splitOff(part.mark) : part.mark;
        if (after !== mark) edit(part.from, part.to, mark, after);
    });
}

// Every change to link marks that giving the ranges the link attributes in
// attrs, or unlinking them if attrs is false, calls for, as LinkMarksStep takes
// them. Content already linked keeps its link's other attributes, a link changed
// as a whole stays the same link, and anchors are gone round: an <a> inside
// another is pulled apart when the entry is next read.
function planLinks(doc, type, ranges, attrs) {
    const edits = [];
    const edit = (from, to, before, after) => addEdit(edits, from, to, before, after);
    // Marks ranked outside a link, to find where each new <a> has to end.
    const probe = type.create({ href: "" });

    eachTextblock(doc, type, ranges, (pieces) => {
        let link = []; // the pieces of the saved link being read
        let added = null; // the new link being made
        const endLink = () => {
            if (link.length) changeOne(link, type.isInSet(link[0].node.marks), attrs, edit);
            link = [];
        };
        pieces.forEach((piece) => {
            const { from, to, node, selected } = piece;
            const mark = type.isInSet(node.marks);
            if (mark) {
                if (link.length && !shareElement(link[link.length - 1].node, node, mark)) endLink();
                link.push(piece);
                return;
            }
            endLink();
            if (attrs === false || !selected || hasAnchor(node)) return;

            const marks = probe.addToSet(node.marks);
            const outer = marks.slice(0, marks.indexOf(probe));
            // What's wrapped around a link ends one <a> and starts another.
            if (!added || added.to !== from || !Mark.sameSet(added.outer, outer))
                added = {
                    outer,
                    mark: type.create(Object.assign({}, attrs, { identity: newLinkIdentity() })),
                };
            added.to = to;
            edit(from, to, null, added.mark);
        });
        endLink();
    });
    return edits;
}

// A transaction making the planned changes, if there are any, in one step.
function applyLinks(state, ranges, attrs) {
    const edits = planLinks(state.doc, state.schema.marks.link, ranges, attrs);
    return edits.length ? state.tr.step(new LinkMarksStep(edits)) : state.tr;
}

// A transaction pointing what selectedLinks() found at href, or unlinking it if
// href is false.
export function changeLinks(state, links, href) {
    return applyLinks(state, links.spans, href === false ? false : { href });
}

// A transaction giving href to a selection that had no link when it was asked
// for, taking what toggleMark would: space at the ends is left out, and if the
// selection has since moved onto a link, that is unlinked instead.
export function linkSelection(state, href) {
    const unlink = !!selectedLinks(state);
    const ranges = orderedRanges(state.selection).map(({ $from, $to }) => {
        let from = $from.pos;
        let to = $to.pos;
        const start = $from.nodeAfter;
        const end = $to.nodeBefore;
        const before = start && start.isText ? /^\s*/.exec(start.text)[0].length : 0;
        const after = end && end.isText ? /\s*$/.exec(end.text)[0].length : 0;
        if (!unlink && from + before < to) {
            from += before;
            to -= after;
        }
        return { from, to };
    });
    return applyLinks(state, ranges, unlink ? false : { href }).scrollIntoView();
}

// A transaction giving the link attributes in attrs to the whole link around
// the node at pos, or to the node itself if it has none; false unlinks it.
export function linkNode(state, pos, attrs) {
    const node = state.doc.nodeAt(pos);
    const mark = state.schema.marks.link.isInSet(node.marks);
    const spans = mark
        ? wholeLink(state.doc, pos, mark).spans
        : [{ from: pos, to: pos + node.nodeSize }];
    return applyLinks(state, spans, attrs);
}
