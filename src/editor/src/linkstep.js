// src/editor/src/linkstep.js
//
// One step for any number of link mark changes, however far apart. The stock
// mark steps take one mark over one range, and each copies the nodes above that
// range: a step apiece is far too slow for the thousands of links an entry can
// hold. A replace step would do it at once, but would tell everything tracking
// positions that the content had been deleted. Like the stock mark steps, this
// one moves nothing. Unlike them, it changes only content whose link is still
// the one it expects, never puts a link round an anchor that has appeared since,
// and its inverse covers just what it changed.
//
// Authors:
//     Mark Smith <mark@qq.is>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself.  For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

import { Fragment } from "prosemirror-model";
import { Step, StepResult } from "prosemirror-transform";

// An <a> without an href, kept as a generic mark.
export function isAnchor(mark) {
    return (
        (mark.type.name == "html_mark" || mark.type.name == "html_mark_inner") &&
        mark.attrs.tag == "a"
    );
}

// Whether content is or holds an <a> of its own: a generic mark, or one inside
// HTML kept verbatim.
export function hasAnchor(node) {
    if (node.marks.some(isAnchor)) return true;
    if (node.type.name != "html_inline") return false;

    // A template's content is inert: nothing in it loads or runs.
    const template = document.createElement("template");
    template.innerHTML = node.attrs.html;
    return !!template.content.querySelector("a");
}

// Adds an edit to a list kept in document order, joining it onto the last one
// if it only carries that on.
export function addEdit(edits, from, to, before, after) {
    const same = (a, b) => a === b || (!!a && !!b && a.eq(b));
    const last = edits[edits.length - 1];
    if (last && last.to === from && same(last.before, before) && same(last.after, after))
        last.to = to;
    else edits.push({ from, to, before, after });
}

// Edits for this node whose original link still matches.
function changesTo(node, pos, edits, first) {
    const type = (edits[first].before || edits[first].after).type;
    const mark = type.isInSet(node.marks) || null;
    const end = pos + node.nodeSize;
    if (!mark && hasAnchor(node)) return [];

    const changes = [];
    for (let i = first; i < edits.length && edits[i].from < end; i++) {
        const { from, to, before, after } = edits[i];
        if (before ? mark && before.eq(mark) : !mark) {
            changes.push({ from: Math.max(from, pos), to: Math.min(to, end), before, after });
        }
    }
    return changes;
}

// The inline node at pos with the changes made, cut into as many nodes as that
// takes.
function remark(node, pos, changes) {
    if (!changes.length) return [node];
    const end = pos + node.nodeSize;
    const parts = [];
    let done = pos;
    changes.forEach(({ from, to, before, after }) => {
        if (done < from) parts.push(node.cut(done - pos, from - pos));
        const part = from == pos && to == end ? node : node.cut(from - pos, to - pos);
        const marks = after ? after.addToSet(node.marks) : before.removeFromSet(node.marks);
        parts.push(part.mark(marks));
        done = to;
    });
    if (done < end) parts.push(node.cut(done - pos, end - pos));
    return parts;
}

// One walk of the document, giving visit each inline node the edits reach and
// what they change in it. Returns the document with those nodes replaced by what
// visit returns, rebuilding each node that holds a replacement once.
function walkChanges(doc, edits, visit) {
    if (!edits.length) return doc;
    const type = (edits[0].before || edits[0].after).type;
    let next = 0; // the first edit not yet wholly passed
    const rebuild = (parent, start) => {
        const marks = parent.inlineContent && parent.type.allowsMarkType(type);
        const children = [];
        let changed = false;
        let pos = start;
        for (let i = 0; i < parent.childCount; i++) {
            const child = parent.child(i);
            const end = pos + child.nodeSize;
            while (next < edits.length && edits[next].to <= pos) next++;
            let parts = [child];
            if (next < edits.length && edits[next].from < end) {
                if (!child.isInline) parts = [rebuild(child, pos + 1)];
                else if (marks) {
                    const changes = changesTo(child, pos, edits, next);
                    parts = visit(child, pos, changes);
                }
            }
            if (parts.length > 1 || parts[0] !== child) changed = true;
            for (const part of parts) children.push(part);
            pos = end;
        }
        // fromArray joins text that now has the same marks.
        return changed ? parent.copy(Fragment.fromArray(children)) : parent;
    };
    return rebuild(doc, 0);
}

export class LinkMarksStep extends Step {
    // edits: { from, to, before, after } in document order and not overlapping,
    // where before and after are link marks, or null for no link. Content in
    // the range whose link is before gets after instead.
    constructor(edits) {
        super();
        this.edits = edits;
    }

    apply(doc) {
        const { edits } = this;
        if (edits.length && edits[edits.length - 1].to > doc.content.size)
            return StepResult.fail("Link change beyond the end of the document");
        return StepResult.ok(walkChanges(doc, edits, remark));
    }

    // doc is the document before this step. The inverse takes in only what the
    // step changes there, so that content it passed over is passed over again.
    invert(doc) {
        const inverse = [];
        walkChanges(doc, this.edits, (node, pos, changes) => {
            changes.forEach(({ from, to, before, after }) => {
                addEdit(inverse, from, to, after, before);
            });
            return [node];
        });
        return new LinkMarksStep(inverse);
    }

    // Like the stock mark steps, include insertions inside the range and
    // exclude insertions just outside it.
    map(mapping) {
        const edits = [];
        for (const edit of this.edits) {
            const from = mapping.map(edit.from, 1);
            const to = mapping.map(edit.to, -1);
            if (from < to) edits.push({ ...edit, from, to });
        }
        return edits.length ? new LinkMarksStep(edits) : null;
    }

    toJSON() {
        return {
            stepType: "dwLinkMarks",
            edits: this.edits.map((edit) =>
                Object.assign({}, edit, {
                    before: edit.before && edit.before.toJSON(),
                    after: edit.after && edit.after.toJSON(),
                })
            ),
        };
    }

    static fromJSON(schema, json) {
        const mark = (value) => (value ? schema.markFromJSON(value) : null);
        const isRange = (r) => typeof r.from == "number" && typeof r.to == "number";
        if (
            !Array.isArray(json.edits) ||
            !json.edits.every((e) => isRange(e) && (e.before || e.after))
        )
            throw new RangeError("Invalid input for LinkMarksStep.fromJSON");
        return new LinkMarksStep(
            json.edits.map((e) => ({ ...e, before: mark(e.before), after: mark(e.after) }))
        );
    }
}

Step.jsonID("dwLinkMarks", LinkMarksStep);
