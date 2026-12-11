// src/editor/src/commands.js
//
// Editing commands behind the formatting toolbar: alignment, indent, text
// colour/highlight/size, and table insertion. Each follows ProseMirror's
// command convention: (state, dispatch?) -> whether it applies, doing it
// when dispatch is given.
//
// Authors:
//     Mark Smith <mark@qq.is>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself.  For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

import { lift, wrapIn } from "prosemirror-commands";
import { closeHistory } from "prosemirror-history";
import { sinkListItem, liftListItem, wrapRangeInList } from "prosemirror-schema-list";
import { AllSelection, TextSelection, Selection, Plugin, PluginKey } from "prosemirror-state";
import { Mark, NodeRange } from "prosemirror-model";
import { liftTarget } from "prosemirror-transform";
import { CellSelection } from "prosemirror-tables";
import {
    extraWithStyle,
    styleOfExtra,
    getStyleProp,
    wrapperAlignment,
    wrapperAttrs,
    ALIGNMENTS,
} from "./style.js";

// Blocks alignment and indent apply to: anything holding a line of text.
const TEXT_BLOCKS = ["paragraph", "heading", "html_textblock"];

// One indent step, the same as the old editor's.
const INDENT_STEP = 40;

function canSplitLines(node, schema) {
    return node.type == schema.nodes.paragraph || node.type == schema.nodes.html_textblock;
}

function endOfSelectedLines(state, forList) {
    const { doc, schema, selection } = state;
    const { $from, $to } = selection;
    if (
        selection instanceof TextSelection && !selection.empty &&
        $to.parentOffset == 0 && $to.parent.isTextblock
    ) {
        // An endpoint in the first character position of a container's first
        // block leaves the entire container outside the selection.
        let depth = $to.depth;
        while (depth > 1 && $to.index(depth - 1) == 0) depth--;
        const $boundary = doc.resolve($to.before(depth));
        // Keep selected block nodes such as rules that have no text position.
        if (forList && !$boundary.nodeBefore?.isTextblock) return $boundary;
        const previous = Selection.findFrom($boundary, -1, true);
        if (previous && previous.to >= $from.pos) return previous.$to;
    }
    // Match a text selection ending before the final break's empty line.
    if (forList && selection instanceof AllSelection && canSplitLines(doc.lastChild, schema)) {
        const last = doc.lastChild.lastChild;
        if (last && last.type == schema.nodes.hard_break && !last.attrs.extra)
            return doc.resolve($to.pos - 2);
    }
    return $to;
}

// Isolate the affected lines in each selected text block. Leave the breaks within
// either unselected run alone. Alignment can keep its selected run together.
function splitSelectedLines(state, $end, listRange) {
    const { selection, schema } = state;
    const { $from } = selection;
    if (!(selection instanceof TextSelection || selection instanceof AllSelection)) return null;

    const blocks = [];
    state.doc.nodesBetween($from.pos, $end.pos, (node, pos, parent) => {
        // A list wraps its range's blocks as a whole, including any containers.
        if (!node.isTextblock) return !listRange || parent != listRange.parent;
        if (canSplitLines(node, schema)) blocks.push({ node, start: pos + 1 });
        return false;
    });

    let tr = null;
    // Work backwards so splits in later blocks don't move these offsets.
    for (const { node: block, start } of blocks.reverse()) {
        const first = Math.max(0, $from.pos - start);
        // Ending at the start of a line doesn't include that line.
        const last = Math.max(first, $end.pos - start - 1);
        const breaks = [];
        let before, after;
        block.forEach((node, offset) => {
            if (node.type != schema.nodes.hard_break) return;
            // The final break belongs to the preceding line, unless the
            // selection starts in the empty line after it.
            if (offset >= first && offset + node.nodeSize == block.content.size) return;
            const lineBreak = { node, offset };
            if (offset < first) before = lineBreak;
            else if (offset < last) {
                if (listRange) breaks.push(lineBreak);
            } else if (!after) after = lineBreak;
        });
        if (before) breaks.unshift(before);
        if (after) breaks.push(after);
        if (!breaks.length) continue;

        // Keep the block's anchor on its first piece.
        const extra = { ...block.attrs.extra };
        delete extra.id;
        const attrs = { ...block.attrs, extra: Object.keys(extra).length ? extra : null };
        tr = tr || closeHistory(state.tr);
        for (const { node, offset } of breaks.reverse()) {
            const pos = start + offset;
            tr.split(pos + 1, 1, [{ type: block.type, attrs }]);
            // The block boundary replaces a plain break. Keep breaks with
            // markup of their own, including an anchor mark on a break.
            if (!node.attrs.extra && !node.marks.length) tr.delete(pos, pos + 1);
        }
    }
    return tr;
}

function mapSelectedLines(tr, selection, $end) {
    const $from = tr.doc.resolve(tr.mapping.map(selection.from, 1));
    const $to = tr.doc.resolve(tr.mapping.map($end.pos, selection.empty ? 1 : -1));
    if (selection instanceof TextSelection) {
        const forward = selection.anchor <= selection.head;
        // A block boundary can end the wrapping range, but the visible text
        // selection must still end inside a textblock.
        const $textEnd = $to.parent.inlineContent
            ? $to
            : tr.doc.resolve(tr.mapping.map(selection.to, -1));
        tr.setSelection(new TextSelection(forward ? $from : $textEnd, forward ? $textEnd : $from));
    }
    return { $from, $to };
}

// ProseMirror won't nest the first block of the first list item. A break
// before the selection lets us wrap a later block within that same item.
function canSplitListStart(state, range) {
    const { schema, selection } = state;
    const { $from } = selection;
    if (
        !(selection instanceof TextSelection) || range.startIndex != 0 ||
        range.parent.type != schema.nodes.list_item || range.depth != $from.depth - 1 ||
        !canSplitLines($from.parent, schema)
    ) return false;
    for (let i = 0; i < $from.index(); i++) {
        if ($from.parent.child(i).type == schema.nodes.hard_break) return true;
    }
    return false;
}

// Wrapping moves whole blocks. A selection that starts or ends partway
// through a container would also move its unselected content.
function cutsThroughContainer($pos, depth, atStart) {
    if ($pos.depth <= depth || $pos.node(depth + 1).isTextblock) return false;
    for (let d = depth + 1; d < $pos.depth; d++) {
        const edge = atStart ? 0 : $pos.node(d).childCount - 1;
        if ($pos.index(d) != edge) return true;
    }
    const edge = atStart ? 0 : $pos.parent.content.size;
    return $pos.parentOffset != edge;
}

export function listSelectedLines(listType) {
    return (state, dispatch) => {
        const { selection } = state;
        const $end = endOfSelectedLines(state, true);
        const originalRange = selection.$from.blockRange($end);
        if (!originalRange) return false;
        const { $from, $to, depth: originalDepth } = originalRange;
        if (cutsThroughContainer($from, originalDepth, true) ||
            cutsThroughContainer($to, originalDepth, false)) return false;
        const canWrap = wrapRangeInList(null, originalRange, listType);
        if (!canWrap && !canSplitListStart(state, originalRange)) return false;
        if (canWrap && !dispatch) return true;

        const split = splitSelectedLines(state, $end, originalRange);
        if (!split && !canWrap) return false;
        const tr = split || state.tr;
        const mapped = split && mapSelectedLines(tr, selection, $end);
        const range = mapped ? mapped.$from.blockRange(mapped.$to) : originalRange;
        if (!range) return false;
        if (!dispatch) return wrapRangeInList(null, range, listType);
        const { depth, parent, startIndex, endIndex } = range;
        // ProseMirror's join to the previous list item would also move the
        // blocks after this range. Nest here when those blocks must stay put.
        if (
            split && startIndex == 0 && endIndex < parent.childCount && depth >= 2 &&
            range.$from.node(depth - 1).type.compatibleContent(listType)
        ) {
            tr.wrap(range, [{ type: listType }, { type: state.schema.nodes.list_item }]);
            let pos = range.end + 2;
            for (let i = endIndex - 1; i > startIndex; i--) {
                pos -= parent.child(i).nodeSize;
                tr.split(pos);
            }
        } else if (!wrapRangeInList(tr, range, listType)) return false;
        dispatch(tr.scrollIntoView());
        return true;
    };
}

// The text blocks in the selection. A selection of table cells has a range
// per cell.
function styledBlocks(state) {
    const found = [];
    const seen = new Set();
    state.selection.ranges.forEach((range) => {
        state.doc.nodesBetween(range.$from.pos, range.$to.pos, (node, pos) => {
            if (TEXT_BLOCKS.indexOf(node.type.name) < 0) return true;
            if (!seen.has(pos)) {
                seen.add(pos);
                found.push({ node, pos });
            }
            return false;
        });
    });
    return found;
}

// Rewrite a style property on every text block in the selection. update gets
// the block's current value and returns the new one (null to remove it, or
// undefined to leave that block alone).
function updateBlockStyle(tr, dispatch, prop, update, alsoRemove) {
    const blocks = styledBlocks(tr);
    let changed = false;
    blocks.forEach(({ node, pos }) => {
        const current = getStyleProp(styleOfExtra(node.attrs.extra), prop);
        const value = update(current, node, pos);
        if (value === undefined) return;
        const extra = extraWithStyle(node.attrs.extra, prop, value, alsoRemove);
        if (extra === undefined) return;
        tr.setNodeMarkup(pos, null, Object.assign({}, node.attrs, { extra }));
        changed = true;
    });
    if (!changed) return false;
    if (dispatch) dispatch(tr.scrollIntoView());
    return true;
}

// A node's own alignment: text-align in its style, an old align="..."
// attribute (which on a table places the table rather than its text), or
// <center>.
// Only the four the toolbar sets count; anything else (inherit, start, ...)
// leaves it to what's around. Right-to-left text starts on the right. A mixed
// wrapper reports what the editor shows for it.
function ownAlignment(node) {
    const extra = node.attrs.extra;
    if (node.type.name == "html_mixed")
        return (
            wrapperAlignment(wrapperAttrs(extra)) ||
            (node.attrs.tag == "center" ? "center" : null)
        );
    const candidates = [getStyleProp(styleOfExtra(extra), "text-align")];
    if (extra && node.type.name != "table") candidates.push(extra.align);
    if (node.attrs.tag == "center") candidates.push("center");
    for (const value of candidates) {
        const align = String(value || "").toLowerCase();
        if (ALIGNMENTS.indexOf(align) >= 0) return align;
    }
    if (extra && String(extra.dir || "").toLowerCase() == "rtl") return "right";
    return null;
}

// The alignment a block at pos inherits from what it sits in.
function inheritedAlignment(doc, pos) {
    const $pos = doc.resolve(pos);
    for (let d = $pos.depth; d > 0; d--) {
        const value = ownAlignment($pos.node(d));
        if (value) return value;
    }
    return "left";
}

// The alignment of the block the cursor is in.
export function blockAlignment(state) {
    const { $from } = state.selection;
    if (TEXT_BLOCKS.indexOf($from.parent.type.name) < 0) return null;
    return ownAlignment($from.parent) || inheritedAlignment(state.doc, $from.before());
}

// value: left, center, right or justify. Left is the default, so it removes
// the setting -- unless the block would then inherit another alignment, when
// it's set explicitly. An old align="..." attribute is replaced either way.
export function setAlignment(value) {
    return (state, dispatch) => {
        if (!styledBlocks(state).length) return false;
        if (!dispatch) return true;
        const $end = endOfSelectedLines(state);
        const split = splitSelectedLines(state, $end);
        const tr = split || state.tr;
        if (split || $end != state.selection.$to) mapSelectedLines(tr, state.selection, $end);
        updateBlockStyle(
            tr,
            dispatch,
            "text-align",
            (current, node, pos) => {
                if (value != "left") return value;
                // Left is the default unless something says otherwise.
                const extra = node.attrs.extra;
                const rtl = extra && String(extra.dir || "").toLowerCase() == "rtl";
                return rtl || inheritedAlignment(tr.doc, pos) != "left" ? "left" : null;
            },
            ["align"],
        );
        return true;
    };
}

function marginPx(value) {
    if (value == null) return 0;
    const m = /^(\d+(?:\.\d+)?)px$/i.exec(String(value).trim());
    return m ? +m[1] : null;
}

// Is the cursor in a list item, and not in a table inside one? (Indent and
// Tab act on whichever is nearer.)
export function inList(state, schema) {
    const { $from } = state.selection;
    for (let d = $from.depth; d > 0; d--) {
        const type = $from.node(d).type;
        if (type == schema.nodes.list_item) return true;
        if (type.spec.tableRole == "cell" || type.spec.tableRole == "header_cell") return false;
    }
    return false;
}

// In a list, indent nests the item. Elsewhere it adds a step of left margin
// to each block (a margin in some other unit is left as it is). noMargins()
// is true where margins can't be used (comments, whose cleaner strips them).
export function indent(schema, noMargins) {
    const sink = sinkListItem(schema.nodes.list_item);
    return (state, dispatch) => {
        if (inList(state, schema)) return sink(state, dispatch);
        if (noMargins && noMargins()) return false;
        return updateBlockStyle(state.tr, dispatch, "margin-left", (current) => {
            const px = marginPx(current);
            return px == null ? undefined : px + INDENT_STEP + "px";
        });
    };
}

// The reverse: un-nest a list item, take a step of margin off, or failing
// both, lift the block out of whatever wraps it (a quote, ...) -- but never out
// of a cut tag or collapsible section, which would put its hidden text on show.
export function outdent(schema, noMargins) {
    const liftItem = liftListItem(schema.nodes.list_item);
    const unmargin = (state, dispatch) =>
        updateBlockStyle(state.tr, dispatch, "margin-left", (current) => {
            const px = marginPx(current);
            if (!px) return undefined;
            return px - INDENT_STEP > 0 ? px - INDENT_STEP + "px" : null;
        });
    return (state, dispatch) => {
        if (inList(state, schema)) return liftItem(state, dispatch);
        if (!(noMargins && noMargins()) && unmargin(state, dispatch)) return true;
        const { $from, $to } = state.selection;
        const range = $from.blockRange($to);
        const type = range && range.parent.type;
        if (type == schema.nodes.cut || type == schema.nodes.details) return false;
        return lift(state, dispatch);
    };
}

// ---- Text colour, highlight, size ----------------------------------------

const NO_STYLE = { color: null, background: null, fontSize: null };

function hasStyle(attrs) {
    return !!(attrs.color || attrs.background || attrs.fontSize);
}

export function currentTextStyle(state, schema) {
    const type = schema.marks.text_style;
    const { $from, empty } = state.selection;
    const marks = empty
        ? state.storedMarks || $from.marks()
        : $from.marksAcross(state.selection.$to) || $from.marks();
    const mark = type.isInSet(marks || []);
    return mark ? mark.attrs : NO_STYLE;
}

// What each text-style attribute is in an old entry's own markup: the CSS
// property, and the attribute <font> uses for it.
const OLD_MARKUP = {
    color: { prop: "color", fontAttr: "color" },
    background: { prop: "background-color", fontAttr: null },
    fontSize: { prop: "font-size", fontAttr: "size" },
};

// An old entry's span or font may set the same thing the toolbar is setting,
// and one nested inside the new style would still win. Return the marks with
// that setting taken off such a span or font (one left with no attributes is
// dropped), in the same order.
function withoutOldSettings(marks, schema, changes) {
    const out = [];
    marks.forEach((mark) => {
        if (mark.type != schema.marks.html_mark && mark.type != schema.marks.html_mark_inner)
            return out.push(mark);
        let extra = mark.attrs.extra;
        Object.keys(changes).forEach((name) => {
            const old = OLD_MARKUP[name];
            if (!old || extra === undefined) return;
            extra = extraWithStyle(
                extra,
                old.prop,
                null,
                mark.attrs.tag == "font" && old.fontAttr ? [old.fontAttr] : [],
            );
        });
        if (extra === undefined || JSON.stringify(extra) == JSON.stringify(mark.attrs.extra))
            return out.push(mark);
        const tag = mark.attrs.tag;
        if (extra || (tag != "span" && tag != "font")) out.push(mark.type.create({ tag, extra }));
    });
    return out;
}

// The marks text should have once changes are applied to its text style.
function styledMarks(marks, schema, changes) {
    const type = schema.marks.text_style;
    const current = type.isInSet(marks);
    const attrs = Object.assign({}, NO_STYLE, current && current.attrs, changes);
    const rest = type.removeFromSet(withoutOldSettings(marks, schema, changes));
    return hasStyle(attrs) ? type.create(attrs).addToSet(rest) : rest;
}

// Set text-style attributes (color, background, fontSize) on the selection,
// keeping the others each piece of text already has. changes maps attribute
// names to values; a null value removes that one.
export function setTextStyle(schema, name, value) {
    return setTextStyles(schema, { [name]: value });
}

export function setTextStyles(schema, changes) {
    const type = schema.marks.text_style;
    return (state, dispatch) => {
        const { $from, empty } = state.selection;
        if (empty && $from.parent.type.spec.code) return false;
        if (!dispatch) return true;

        const tr = state.tr;
        if (empty) {
            tr.setStoredMarks(styledMarks(state.storedMarks || $from.marks(), schema, changes));
        } else {
            state.selection.ranges.forEach((range) => {
                const from = range.$from.pos;
                const to = range.$to.pos;
                state.doc.nodesBetween(from, to, (node, pos, parent) => {
                    if (!node.isText) return true;
                    if (!parent.type.allowsMarkType(type)) return false;
                    const start = Math.max(pos, from);
                    const end = Math.min(pos + node.nodeSize, to);
                    const marks = styledMarks(node.marks, schema, changes);
                    // Swapping the text for itself with the new marks keeps
                    // their order (removing and re-adding one would move it).
                    // The size is unchanged, so later positions still hold.
                    if (!Mark.sameSet(marks, node.marks))
                        tr.replaceWith(
                            start,
                            end,
                            schema.text(node.text.slice(start - pos, end - pos), marks),
                        );
                    return false;
                });
            });
        }
        dispatch(tr.scrollIntoView());
        return true;
    };
}

// ---- Tables --------------------------------------------------------------

// A new table gets visible borders; without them it doesn't show at all once
// posted. They're ordinary attributes, so they can be changed in HTML.
const NEW_TABLE = { border: "1", cellpadding: "4", style: "border-collapse: collapse;" };

export function insertTable(schema, rows, cols) {
    return (state, dispatch) => {
        const { $from } = state.selection;
        // Over selected cells it would replace their contents.
        if (state.selection instanceof CellSelection || $from.parent.type.spec.code) return false;
        if (!dispatch) return true;
        const { table, table_row, table_cell, paragraph } = schema.nodes;
        const rowNodes = [];
        for (let r = 0; r < rows; r++) {
            const cells = [];
            for (let c = 0; c < cols; c++) cells.push(table_cell.create(null, paragraph.create()));
            rowNodes.push(table_row.create(null, cells));
        }
        const tr = state.tr.replaceSelectionWith(table.create({ extra: NEW_TABLE }, rowNodes));
        // Put the cursor in the first cell of the table just inserted: the
        // first table starting at or after where the replacement began (any
        // table around the cursor starts before it).
        const start = tr.steps.length ? tr.steps[tr.steps.length - 1].from : $from.pos;
        let target = null;
        tr.doc.nodesBetween(start, tr.doc.content.size, (node, pos) => {
            if (target != null) return false;
            if (node.type == table && pos >= start) {
                target = pos + 4; // table > row > cell > paragraph
                return false;
            }
            return true;
        });
        if (target != null) tr.setSelection(TextSelection.create(tr.doc, target));
        dispatch(tr.scrollIntoView());
        return true;
    };
}

// ---- Cut tags ------------------------------------------------------------

// The Cut button. Inside a paragraph it starts the cut where the cursor is:
// the text before stays visible, with the cut joined to it ("lead"), and the
// text after goes behind the cut. With text selected in one paragraph, just
// that text goes behind it, and the rest of the paragraph after the cut is
// joined to it too ("tail"). Anywhere else -- an empty line, the start of a
// paragraph, a selection over several blocks -- the blocks are wrapped in a
// cut of their own, as before.
export function insertCut(schema) {
    const wrap = wrapIn(schema.nodes.cut);
    return (state, dispatch) => {
        const { $from, $to, empty } = state.selection;
        const para = $from.parent;
        const inOne =
            para.type == schema.nodes.paragraph && $from.sameParent($to) && para.content.size > 0;
        const start = $from.start();
        const end = $from.end();
        const lead = inOne && $from.pos > start;
        const tail = inOne && !empty && $to.pos < end;
        if (!lead) return wrap(state, dispatch);
        // A cut can only go where a block can.
        const $para = state.doc.resolve($from.before());
        if (!$para.parent.canReplaceWith($para.index(), $para.index(), schema.nodes.cut))
            return false;
        if (!dispatch) return true;

        const tr = state.tr;
        if (tail) tr.split($to.pos);
        tr.split($from.pos);
        // The middle piece is the paragraph now starting after $from.
        const $inside = tr.doc.resolve($from.pos + 2);
        const range = $inside.blockRange();
        // The hidden piece is plain text in the cut; the visible pieces keep
        // the paragraph's attributes, and rejoin around it when saved.
        tr.setNodeMarkup(range.start, schema.nodes.paragraph);
        tr.wrap(range, [{ type: schema.nodes.cut, attrs: { lead: true, tail } }]);
        tr.setSelection(TextSelection.create(tr.doc, $from.pos + 3));
        dispatch(tr.scrollIntoView());
        return true;
    };
}

// Put the selection in a collapsible section with a summary of `label`, left
// selected so that typing replaces it. A block selected partway is split, and a
// list too, so only what was selected is hidden; with just a cursor partway
// through a block, the rest of it is, as with a cut tag.
export function insertDetails(schema, label) {
    const { details, details_summary: summary, html_block, ordered_list } = schema.nodes;
    const splittable = ($pos) => $pos.parent.isTextblock && $pos.parent.type != html_block;
    return (state, dispatch) => {
        const { selection } = state;
        const { empty } = selection;
        let { $from, $to } = selection;
        if (selection instanceof CellSelection) return false;
        if ($from.parent.type == summary || $to.parent.type == summary) return false;
        // A selection that only reaches a block's edge takes nothing from it.
        if (!empty && $from.parent.isTextblock && $from.parentOffset == $from.parent.content.size) {
            const next = Selection.findFrom(state.doc.resolve($from.after()), 1, true);
            if (next && next.$from.pos <= $to.pos) $from = next.$from;
        }
        if (!empty && $to.parent.isTextblock && $to.parentOffset == 0) {
            const prev = Selection.findFrom(state.doc.resolve($to.before()), -1, true);
            if (prev && prev.$from.pos >= $from.pos) $to = prev.$from;
        }

        const tr = state.tr;
        let from = $from.pos;
        let to = $to.pos;
        if (!empty && splittable($to) && $to.parentOffset > 0 && to < $to.end()) tr.split(to);
        if (splittable($from) && $from.parentOffset > 0) {
            tr.split(from);
            from += 2;
            to = empty ? from : to + 2;
        }
        let $start = tr.doc.resolve(from);
        let $end = tr.doc.resolve(to);
        // The innermost level that can hold a section.
        let range = $start.blockRange($end);
        while (range && !range.parent.canReplaceWith(range.startIndex, range.endIndex, details)) {
            const { parent: list, startIndex, endIndex, depth } = range;
            // Some of a list's items: split them off as a list of their own.
            if (list.type.contentMatch.matchType(schema.nodes.list_item)) {
                const split = (pos, index) => {
                    tr.split(pos);
                    if (list.type == ordered_list)
                        tr.setNodeMarkup(pos + 1, null, {
                            ...list.attrs,
                            start: list.attrs.start + index,
                        });
                };
                if (endIndex < list.childCount) split(range.end, endIndex);
                if (startIndex > 0) {
                    split(range.start, startIndex);
                    from += 2;
                    to += 2;
                }
                $start = tr.doc.resolve(from);
                $end = tr.doc.resolve(to);
            }
            range = depth ? new NodeRange($start, $end, depth - 1) : null;
        }
        if (!range) return false;
        if (!dispatch) return true;

        const body = tr.doc.slice(range.start, range.end).content;
        const title = summary.create(null, label ? schema.text(label) : null);
        tr.replaceWith(range.start, range.end, details.create(null, [title].concat(body.content)));
        const text = range.start + 2;
        tr.setSelection(TextSelection.create(tr.doc, text, text + title.content.size));
        dispatch(tr.scrollIntoView());
        return true;
    };
}

// Enter in a section's summary moves on into its body.
export function leaveSummary(schema) {
    return (state, dispatch) => {
        const { $from } = state.selection;
        if ($from.parent.type != schema.nodes.details_summary) return false;
        if (dispatch) {
            const next = Selection.near(state.doc.resolve($from.after()), 1);
            dispatch(state.tr.setSelection(next).scrollIntoView());
        }
        return true;
    };
}

// Backspace around a summary. At the start of the body it goes back to the end
// of the summary; at the start of the summary it takes the section apart, as it
// does a cut tag, leaving the summary's text as a paragraph.
export function backspaceInDetails(schema) {
    const { details, details_summary: summary, paragraph } = schema.nodes;
    return (state, dispatch) => {
        const { $from, empty } = state.selection;
        if (!empty || $from.parentOffset > 0) return false;
        const depth = $from.depth - 1;
        const section = depth > 0 && $from.node(depth);
        if (!section || section.type != details || $from.index(depth) > 1) return false;
        if (!dispatch) return true;

        const start = $from.before(depth);
        const tr = state.tr;
        if ($from.parent.type == summary) {
            const nodes = section.content.content.slice(1);
            if ($from.parent.content.size)
                nodes.unshift(paragraph.create(null, $from.parent.content));
            tr.replaceWith(start, start + section.nodeSize, nodes);
            tr.setSelection(Selection.near(tr.doc.resolve(start), 1));
        } else {
            tr.setSelection(TextSelection.create(tr.doc, $from.before() - 1));
        }
        dispatch(tr.scrollIntoView());
        return true;
    };
}

// Delete at the end of a summary has nothing to join, so the key is taken
// rather than left to the browser.
export function deleteInSummary(schema) {
    return (state) => {
        const { $from, empty } = state.selection;
        return (
            empty &&
            $from.parent.type == schema.nodes.details_summary &&
            $from.parentOffset == $from.parent.content.size
        );
    };
}

// Backspace just after a section would move what follows into it, out of the
// reader's sight, so the cursor goes there instead; an empty line is removed.
export function backspaceAfterDetails(schema) {
    return (state, dispatch) => {
        const { $from, empty } = state.selection;
        if (!empty || $from.parentOffset > 0) return false;
        let depth = $from.depth;
        // Not out of a table cell, which nothing joins across.
        while (depth > 0 && $from.index(depth - 1) == 0) {
            if ($from.node(depth).type.spec.isolating) return false;
            depth--;
        }
        if (!depth) return false;
        const $cut = state.doc.resolve($from.before(depth));
        if ($cut.nodeBefore.type != schema.nodes.details) return false;
        if (!dispatch) return true;

        const tr = state.tr;
        // At the start of a list or quote there, come out of it as usual.
        const range = depth < $from.depth && $from.blockRange();
        const target = range ? liftTarget(range) : null;
        if (target != null) {
            tr.lift(range, target);
        } else {
            if (depth == $from.depth && !$from.parent.content.size)
                tr.delete($from.before(), $from.after());
            tr.setSelection(Selection.findFrom(tr.doc.resolve($cut.pos), -1));
        }
        dispatch(tr.scrollIntoView());
        return true;
    };
}

// The same from the other side: Delete at the end of a section only removes an
// empty line after it.
export function deleteAtDetailsEnd(schema) {
    return (state, dispatch) => {
        const { $from, empty } = state.selection;
        if (!empty || $from.parentOffset < $from.parent.content.size) return false;
        let depth = $from.depth;
        let inSection = false;
        while (depth > 0 && $from.index(depth - 1) == $from.node(depth - 1).childCount - 1) {
            if ($from.node(depth).type.spec.isolating) return false;
            if ($from.node(depth).type == schema.nodes.details) inSection = true;
            depth--;
        }
        if (!depth) return false;
        if ($from.node(depth).type == schema.nodes.details) inSection = true;
        if (!inSection) return false;

        const end = $from.after(depth);
        const next = state.doc.nodeAt(end);
        if (dispatch && next.isTextblock && !next.content.size)
            dispatch(state.tr.delete(end, end + next.nodeSize));
        return true;
    };
}

// Backspace at the start of what a cut is joined to undoes the join: at the
// start of the cut's text, it stops continuing the paragraph above; at the
// start of the paragraph after a tail-joined cut, that paragraph stands alone.
export function unjoinCut(schema) {
    const cutType = schema.nodes.cut;
    return (state, dispatch) => {
        const { $from, empty } = state.selection;
        if (!empty || $from.parentOffset > 0) return false;
        // The paragraph right after a tail-joined cut.
        const index = $from.index($from.depth - 1);
        const container = $from.node($from.depth - 1);
        const prev = index > 0 ? container.child(index - 1) : null;
        if (prev && prev.type == cutType && prev.attrs.tail) {
            if (dispatch) {
                const pos = $from.before() - prev.nodeSize;
                dispatch(state.tr.setNodeMarkup(pos, null, Object.assign({}, prev.attrs, { tail: false, tailSpace: false })));
            }
            return true;
        }
        // The first textblock of a lead-joined cut.
        for (let d = $from.depth - 1; d > 0; d--) {
            if ($from.index(d) != 0) return false;
            const node = $from.node(d);
            if (node.type == cutType) {
                if (!node.attrs.lead) return false;
                if (dispatch) {
                    const attrs = Object.assign({}, node.attrs, { lead: false, leadSpace: false });
                    dispatch(state.tr.setNodeMarkup($from.before(d), null, attrs));
                }
                return true;
            }
        }
        return false;
    };
}

// A cut can only be joined to a paragraph beside it. When editing takes that
// paragraph away (deletes it, turns it into a heading, moves the cut), the
// join is dropped.
export function cutJoins(schema) {
    const cutType = schema.nodes.cut;
    const para = schema.nodes.paragraph;
    return new Plugin({
        key: new PluginKey("cutJoins"),
        appendTransaction(transactions, oldState, newState) {
            if (!transactions.some((tr) => tr.docChanged)) return null;
            let tr = null;
            newState.doc.descendants((node, pos, parent, index) => {
                if (node.type != cutType || !(node.attrs.lead || node.attrs.tail)) return true;
                const before = index > 0 ? parent.child(index - 1) : null;
                const after = index + 1 < parent.childCount ? parent.child(index + 1) : null;
                const lead = node.attrs.lead && !!before && before.type == para;
                const tail = node.attrs.tail && !!after && after.type == para;
                if (lead != node.attrs.lead || tail != node.attrs.tail) {
                    tr = tr || newState.tr;
                    tr.setNodeMarkup(pos, null, Object.assign({}, node.attrs, {
                        lead,
                        tail,
                        leadSpace: lead && node.attrs.leadSpace,
                        tailSpace: tail && node.attrs.tailSpace,
                    }));
                }
                return true;
            });
            // Part of the edit that caused it, so undoing that brings the join back.
            return tr;
        },
    });
}

// Enter on a blank last line of a code or HTML block leaves the block: the
// blank line is dropped and a paragraph follows, as in most editors. Without
// it the only ways out are Mod-Enter and the arrow keys.
export function exitCodeOnBlankLine(schema) {
    return (state, dispatch) => {
        const { $head, empty } = state.selection;
        const block = $head.parent;
        if (!empty || !block.type.spec.code) return false;
        if ($head.parentOffset != block.content.size || !block.textContent.endsWith("\n")) return false;
        const above = $head.node(-1);
        const after = $head.indexAfter(-1);
        const paragraph = schema.nodes.paragraph;
        if (!above.canReplaceWith(after, after, paragraph)) return false;
        if (dispatch) {
            const tr = state.tr.delete($head.pos - 1, $head.pos);
            const pos = tr.mapping.map($head.after());
            tr.insert(pos, paragraph.create());
            tr.setSelection(Selection.near(tr.doc.resolve(pos + 1)));
            dispatch(tr.scrollIntoView());
        }
        return true;
    };
}
