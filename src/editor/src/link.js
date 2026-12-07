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

// The whole link around pos: the run of content in its textblock carrying
// exactly this mark (same href, title and other attributes).
function wholeLink(doc, pos, mark) {
    const $pos = doc.resolve(pos);
    const parent = $pos.parent;
    let first = $pos.index();
    let last = first;
    while (first > 0 && mark.isInSet(parent.child(first - 1).marks)) first--;
    while (last + 1 < parent.childCount && mark.isInSet(parent.child(last + 1).marks)) last++;

    let from = $pos.start();
    for (let i = 0; i < first; i++) from += parent.child(i).nodeSize;
    let to = from;
    for (let i = first; i <= last; i++) to += parent.child(i).nodeSize;
    return { href: mark.attrs.href, spans: [{ from, to, mark }] };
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
        // A link isn't inclusive, so the cursor at its edge is not in it.
        const mark = type.isInSet(selection.$from.marks());
        return mark ? wholeLink(doc, selection.from, mark) : null;
    }

    const spans = [];
    selection.ranges.forEach(({ $from, $to }) => {
        doc.nodesBetween($from.pos, $to.pos, (node, pos, parent) => {
            if (!node.isInline || !parent.type.allowsMarkType(type)) return;
            spans.push({
                from: Math.max(pos, $from.pos),
                to: Math.min(pos + node.nodeSize, $to.pos),
                mark: type.isInSet(node.marks) || null,
            });
        });
    });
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

// A transaction pointing what selectedLinks() found at href, or unlinking it if
// href is false. Content already linked keeps its link's other attributes.
export function changeLinks(state, links, href) {
    const type = state.schema.marks.link;
    const tr = state.tr;
    links.spans.forEach(({ from, to, mark }) => {
        if (href === false) tr.removeMark(from, to, type);
        else tr.addMark(from, to, type.create(Object.assign({}, mark && mark.attrs, { href })));
    });
    return tr;
}
