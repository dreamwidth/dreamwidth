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
import { AllSelection, NodeSelection, TextSelection, Selection, Plugin, PluginKey } from "prosemirror-state";
import { Fragment, Mark } from "prosemirror-model";
import { CellSelection } from "prosemirror-tables";
import { shareElement, splitOffMark } from "./schema.js";
import { extraWithStyle, formatStyle, styleOfExtra, getStyleProp, parseStyle } from "./style.js";

// Blocks alignment and indent apply to: anything holding a line of text.
const TEXT_BLOCKS = ["paragraph", "heading", "html_textblock"];

// One indent step, the same as the old editor's.
const INDENT_STEP = 40;

function canSplitLines(node, schema) {
    // Keep a single direction context for the lines of an auto-direction block.
    return cssKeyword(node.attrs.extra?.dir) != "auto" && !keepsBoxTogether(node.attrs.extra) &&
        (node.type == schema.nodes.paragraph || node.type == schema.nodes.html_textblock);
}

function selectsInlineNode(selection) {
    return selection instanceof NodeSelection && selection.node.isInline;
}

function endOfSelectedLines(state, forList) {
    const { doc, selection } = state;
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
        if (forList && !$boundary.nodeBefore?.isTextblock) {
            // Descend only into containers that also hold the start. This keeps
            // a quote-local range intact and still includes selected rules.
            let $end = $boundary;
            let preceding = $end.nodeBefore;
            while (preceding && !preceding.isTextblock && $from.pos > $end.pos - preceding.nodeSize) {
                $end = doc.resolve($end.pos - 1);
                preceding = $end.nodeBefore;
            }
            return $end;
        }
        const previous = Selection.findFrom($boundary, -1, true);
        if (previous && previous.to >= $from.pos) return previous.$to;
    }
    return $to;
}

function splitInlineIdentifiers(tr, lineBreak, start) {
    let marks = lineBreak.marks
        .filter(({ attrs: { extra } }) => extra && (extra.id != null || extra.name != null))
        .map((before) => ({ before, after: splitOffMark(before) }))
        .filter(({ before, after }) => !after.eq(before));
    if (!marks.length) return;

    const parent = tr.doc.resolve(start).parent;
    const continuation = [];
    for (let i = 0; i < parent.childCount; i++) {
        const node = parent.child(i);
        marks = marks.filter(({ before }) => shareElement(lineBreak, node, before));
        if (!marks.length) break;
        continuation.push(node.mark(node.marks.map((mark) => {
            const change = marks.find(({ before }) => before.eq(mark));
            return change ? change.after : mark;
        })));
    }
    // Replace the prefix with its ordered marks intact, even if two of the
    // wrappers now have identical attributes.
    const content = Fragment.fromArray(continuation);
    if (content.size) tr.replaceWith(start, start + content.size, content);
}

function isInsideInlineBox(node) {
    return node.marks.some(({ attrs: { extra } }) => {
        const display = cssKeyword(preferredStyle(extra, "display"));
        return isFloated(extra) || (isInlineDisplay(display) && !isPlainInlineDisplay(display));
    });
}

function withoutMargin(extra, side) {
    const property = "margin-" + side;
    const declarations = styleOfExtra(extra);
    const value = declarations.some(([name, value]) =>
        (name == "margin" || name == property) && CSS_PRIORITY.test(value)
    ) ? "0px !important" : "0px";
    const rest = declarations.filter(([name]) => name != property);
    return { ...extra, style: formatStyle([...rest, [property, value]]) };
}

// Isolate the affected lines in each selected text block. Leave the breaks within
// either unselected run alone. Alignment can keep its selected run together.
function splitSelectedLines(state, $end, { listRange, tr = null, comment = false, needsSplit = () => true } = {}) {
    const { selection, schema } = state;
    const $from = listRange?.$from || selection.$from;
    if (!(selection instanceof TextSelection || selection instanceof AllSelection ||
        selectsInlineNode(selection))) return null;

    const blocks = [];
    state.doc.nodesBetween($from.pos, $end.pos, (node, pos, parent) => {
        // A list wraps its range's blocks as a whole, including any containers.
        if (!node.isTextblock) return !listRange || parent != listRange.parent;
        if (canSplitLines(node, schema) && needsSplit(node, pos)) blocks.push({ node, start: pos + 1 });
        return false;
    });

    const continuations = [];
    // Work backwards so splits in later blocks don't move these offsets.
    for (const { node: block, start: originalStart } of blocks.reverse()) {
        let start = originalStart;
        const first = Math.max(0, $from.pos - start);
        // Ending at the start of a line doesn't include that line.
        const last = Math.max(first, $end.pos - start - 1);
        const breaks = [];
        let before, after;
        block.forEach((node, offset) => {
            if (node.type != schema.nodes.hard_break) return;
            // A trailing break belongs with the line before it unless the
            // selection starts on the empty line that follows it.
            if (offset >= first && offset + node.nodeSize == block.content.size) return;
            const lineBreak = { node, offset };
            if (isInsideInlineBox(node)) return;
            if (offset < first) before = lineBreak;
            else if (offset < last) {
                if (listRange) breaks.push(lineBreak);
            } else if (!after) after = lineBreak;
        });
        if (before) breaks.unshift(before);
        if (after) breaks.push(after);
        if (!breaks.length) continue;

        const boxed = !listRange && block.type == schema.nodes.html_textblock &&
            styleOfExtra(block.attrs.extra).some(([name]) => /^(border|padding)(?:-|$)/.test(name));
        const container = schema.nodes.html_container;
        const range = boxed && (tr?.doc || state.doc).resolve(start).blockRange();
        if (boxed && !range.parent.canReplaceWith(range.startIndex, range.endIndex, container)) continue;

        tr = tr || closeHistory(state.tr);
        // Keep the visual box outside the lines so the border and padding are drawn once.
        let blockAttrs = block.attrs;
        if (boxed) {
            tr.wrap(range, [{ type: container, attrs: blockAttrs }]);
            start++;
            blockAttrs = { tag: "div", extra: null };
            tr.setNodeMarkup(start - 1, block.type, blockAttrs);
        }
        const paragraph = block.type == schema.nodes.paragraph;
        const useDiv = comment && paragraph;
        const type = useDiv ? schema.nodes.html_textblock : block.type;
        // The last comment line can keep the original paragraph's outer margin.
        let rightType = block.type;
        const extra = { ...blockAttrs.extra };
        const compact = !listRange && !comment && (
            paragraph || styleOfExtra(extra).some(([name]) => /^margin(?:$|-(?:top|bottom)$)/.test(name))
        );
        // Export rejoins a cut tail only if its paragraph attributes still match.
        const precedingBlock = state.doc.resolve(originalStart - 1).nodeBefore;
        const cutTail = precedingBlock?.type == schema.nodes.cut && precedingBlock.attrs.tail;
        const trimBottom = compact && !cutTail;
        if (trimBottom || useDiv) tr.setNodeMarkup(start - 1, type, {
            ...blockAttrs, extra: trimBottom ? withoutMargin(extra, "bottom") : blockAttrs.extra,
        });
        // Keep the block's anchor on its first piece.
        delete extra.id;
        const continuation = compact ? withoutMargin(extra, "top") : extra;
        let attrs = { ...blockAttrs, extra: Object.keys(continuation).length ? continuation : null };
        const contents = cssKeyword(preferredStyle(extra, "display")) == "contents";
        for (let i = breaks.length - 1; i >= 0; i--) {
            const { node, offset } = breaks[i];
            const pos = start + offset;
            tr.split(pos + 1, 1, [{ type: rightType, attrs }]);
            rightType = type;
            if (compact) attrs = { ...attrs, extra: withoutMargin(continuation, "bottom") };
            if (node.marks.length) continuations.push({ node, start: pos + 3, step: tr.steps.length });
            const previous = breaks[i - 1];
            const lineStart = previous ? previous.offset + previous.node.nodeSize : 0;
            const preceding = offset > lineStart ? block.childBefore(offset).node : null;
            // A block boundary replaces a break unless it carries authored
            // markup that the preceding content cannot keep.
            const authoredMark = node.marks.some((mark) =>
                ["link", "html_mark", "html_mark_inner"].includes(mark.type.name) &&
                (listRange || !preceding || !shareElement(preceding, node, mark))
            );
            const blankDiv = comment && type == schema.nodes.html_textblock && offset == lineStart;
            if (!contents && !node.attrs.extra && !authoredMark && !blankDiv) tr.delete(pos, pos + 1);
        }
    }
    if (!tr) return null;
    const mapped = mapSelectedLines(tr, selection, $end, $from);
    if (!continuations.length) return { tr, ...mapped };

    // Map the selection through the splits first. Replacing the marked text
    // keeps its length, but a replacement map loses offsets inside it.
    const bookmark = tr.selection.getBookmark();
    for (const { node, start, step } of continuations) {
        splitInlineIdentifiers(tr, node, tr.mapping.slice(step).map(start));
    }
    if (tr.doc == mapped.$from.doc) return { tr, ...mapped };
    tr.setSelection(bookmark.resolve(tr.doc));
    return { tr, $from: tr.doc.resolve(mapped.$from.pos), $to: tr.doc.resolve(mapped.$to.pos) };
}

function mapSelectedLines(tr, selection, $end, $start = selection.$from) {
    const $from = tr.doc.resolve(tr.mapping.map($start.pos, 1));
    const $to = tr.doc.resolve(tr.mapping.map($end.pos, selection.empty ? 1 : -1));
    if (selection instanceof TextSelection) {
        const forward = selection.anchor <= selection.head;
        // A block boundary can end the wrapping range, but the visible text
        // selection must still end inside a textblock.
        const $textEnd = $to.parent.inlineContent
            ? $to
            : tr.doc.resolve(tr.mapping.map(selection.to, -1));
        tr.setSelection(new TextSelection(forward ? $from : $textEnd, forward ? $textEnd : $from));
    } else if (selectsInlineNode(selection)) {
        tr.setSelection(NodeSelection.create(tr.doc, $from.pos));
    }
    return { $from, $to };
}

// ProseMirror won't nest the first block of the first list item. A break
// before the selection lets us wrap a later block within that same item.
function canSplitListStart(state, range) {
    const { schema, selection } = state;
    const { $from } = selection;
    if (
        !(selection instanceof TextSelection || selectsInlineNode(selection)) || range.startIndex != 0 ||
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

// In a quote-only entry, Select All targets the quoted lines. As on export,
// trailing empty paragraphs without attributes are only places to type.
function selectAllQuoteRanges(state) {
    const { doc, schema, selection } = state;
    if (!(selection instanceof AllSelection)) return null;
    let quoteCount = doc.childCount;
    while (quoteCount > 1) {
        const last = doc.child(quoteCount - 1);
        if (last.type != schema.nodes.paragraph || last.content.size || last.attrs.extra) break;
        quoteCount--;
    }

    const ranges = [];
    const addRange = (from, to) => {
        if (from < to) ranges.push(doc.resolve(from).blockRange(doc.resolve(to)));
    };
    const collect = (parent, start) => {
        let from = start;
        parent.forEach((node, offset) => {
            const pos = start + offset;
            if (node.type == schema.nodes.blockquote) {
                addRange(from, pos);
                collect(node, pos + 1);
                from = pos + node.nodeSize;
            }
        });
        addRange(from, start + parent.content.size);
    };
    let offset = 0;
    for (let i = 0; i < quoteCount; i++) {
        const quote = doc.child(i);
        if (quote.type != schema.nodes.blockquote) return null;
        collect(quote, offset + 1);
        offset += quote.nodeSize;
    }
    return ranges;
}

function listQuotedLines(state, dispatch, listType, ranges) {
    if (!ranges.every((range) => wrapRangeInList(null, range, listType))) return false;
    if (!dispatch) return true;

    const tr = closeHistory(state.tr);
    // Starting at the end keeps the source offsets valid as we split each range.
    for (const range of ranges.reverse()) {
        const { $from, $to } = splitSelectedLines(state, range.$to, { listRange: range, tr });
        if (!wrapRangeInList(tr, $from.blockRange($to), listType)) return false;
    }
    dispatch(tr.scrollIntoView());
    return true;
}

export function listSelectedLines(listType) {
    return (state, dispatch) => {
        const { selection } = state;
        const quotes = selectAllQuoteRanges(state);
        if (quotes) return listQuotedLines(state, dispatch, listType, quotes);
        const originalRange = selection.$from.blockRange(endOfSelectedLines(state, true));
        if (!originalRange) return false;
        const { $from, $to, depth: originalDepth } = originalRange;
        if (cutsThroughContainer($from, originalDepth, true) ||
            cutsThroughContainer($to, originalDepth, false)) return false;
        const canWrap = wrapRangeInList(null, originalRange, listType);
        if (!canWrap && !canSplitListStart(state, originalRange)) return false;
        if (canWrap && !dispatch) return true;

        const split = splitSelectedLines(state, $to, { listRange: originalRange });
        if (!split && !canWrap) return false;
        const tr = split ? split.tr : state.tr;
        const range = split ? split.$from.blockRange(split.$to) : originalRange;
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
// Keep explicit CSS values such as start and end distinct from inherited
// alignment, even though the toolbar offers only physical alignments.
const ALIGNMENTS = ["left", "center", "right", "justify"];

const CSS_PRIORITY = /\s*!\s*important$/i;

function cssKeyword(value) {
    return String(value || "").replace(CSS_PRIORITY, "").toLowerCase();
}

function preferredStyle(extra, property) {
    const declarations = styleOfExtra(extra);
    const important = declarations.filter(([, value]) => CSS_PRIORITY.test(value));
    return getStyleProp(important, property) || getStyleProp(declarations, property);
}

function ownAlignment(node) {
    const extra = node.attrs.extra;
    const style = preferredStyle(extra, "text-align");
    if (style) {
        const align = cssKeyword(style);
        return align == "inherit" || align == "unset" ? null : align;
    }
    const legacy = extra && node.type.name != "table" ? String(extra.align || "").toLowerCase() : "";
    if (ALIGNMENTS.includes(legacy)) return legacy;
    if (node.attrs.tag == "center") return "center";
    return null;
}

// The alignment a block at pos inherits from what it sits in.
function inheritedAlignment(doc, pos) {
    const $pos = doc.resolve(pos);
    for (let d = $pos.depth; d > 0; d--) {
        const node = $pos.node(d);
        const value = ownAlignment(node);
        if (value) return value;
        // A header can have its own browser alignment even when no style was
        // authored. null means unknown; undefined means no inherited setting.
        if (node.type.spec.tableRole == "header_cell") return null;
    }
    return undefined;
}

// Text direction sets the default edge only when no alignment applies.
function directionAlignment(doc, node, pos) {
    const directionOf = ({ attrs: { extra } }) => {
        const direction = preferredStyle(extra, "direction") || extra?.dir;
        const value = cssKeyword(direction);
        return value == "initial" ? "ltr" : value;
    };
    let direction = directionOf(node);
    const $pos = doc.resolve(pos);
    for (let d = $pos.depth; d > 0 && !["ltr", "rtl", "auto"].includes(direction); d--)
        direction = directionOf($pos.node(d));
    if (direction == "auto") return null;
    return direction == "rtl" ? "right" : "left";
}

function physicalAlignment(align, doc, node, pos) {
    if (align === null) return null;
    if (align && align != "initial" && align != "start" && align != "end") return align;
    const start = directionAlignment(doc, node, pos);
    if (!start) return null;
    return align == "end" ? (start == "left" ? "right" : "left") : start;
}

function defaultAlignment(doc, node, pos) {
    return physicalAlignment(inheritedAlignment(doc, pos), doc, node, pos);
}

function effectiveAlignment(doc, node, pos) {
    const align = ownAlignment(node) || inheritedAlignment(doc, pos);
    return physicalAlignment(align, doc, node, pos);
}

// The alignment of the block the cursor is in.
export function blockAlignment(state) {
    const { $from } = state.selection;
    if (TEXT_BLOCKS.indexOf($from.parent.type.name) < 0) return null;
    return effectiveAlignment(state.doc, $from.parent, $from.before());
}

function isInlineDisplay(display) {
    return /\binline\b/.test(display);
}

function isFloated(extra) {
    const float = cssKeyword(preferredStyle(extra, "float"));
    return ["left", "right", "inline-start", "inline-end"].includes(float);
}

function keepsBoxTogether(extra) {
    const display = cssKeyword(preferredStyle(extra, "display"));
    return isInlineDisplay(display) || isFloated(extra);
}

function isPlainInlineDisplay(display) {
    return ["inline", "inline flow", "flow inline"].includes(display);
}

function supportsAlignment(node) {
    const { extra } = node.attrs;
    const display = cssKeyword(preferredStyle(extra, "display"));
    if (display == "contents") return false;
    if (!isPlainInlineDisplay(display)) return true;
    // Floating an inline element gives it a block box that can align text.
    return isFloated(extra);
}

// value: left, center, right or justify. Left is the default, so it removes
// the setting unless the block would still align differently. An old
// align="..." attribute is dropped when the alignment changes.
export function setAlignment(value, comment = false) {
    return (state, dispatch) => {
        if (!styledBlocks(state).some(({ node }) => supportsAlignment(node))) return false;
        if (!dispatch) return true;
        const $end = endOfSelectedLines(state);
        const needsAlignment = (doc, node, pos) =>
            supportsAlignment(node) && effectiveAlignment(doc, node, pos) != value;
        const split = splitSelectedLines(state, $end, {
            comment,
            needsSplit: (node, pos) =>
                needsAlignment(state.doc, node, pos) &&
                parseStyle(node.attrs.extra?.style) !== null,
        });
        const tr = split ? split.tr : state.tr;
        if (!split && $end != state.selection.$to) mapSelectedLines(tr, state.selection, $end);
        updateBlockStyle(
            tr,
            dispatch,
            "text-align",
            (current, node, pos) => {
                if (!needsAlignment(tr.doc, node, pos)) return undefined;
                if (value != "left") return value;
                // Left is the default unless something says otherwise.
                return node.attrs.tag == "center" || defaultAlignment(tr.doc, node, pos) != "left"
                    ? "left"
                    : null;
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
// of a cut tag, which would put its hidden text on show.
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
        if (range && range.parent.type == schema.nodes.cut) return false;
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
        if (extra || (tag != "span" && tag != "font")) out.push(mark.type.create({ ...mark.attrs, extra }));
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
