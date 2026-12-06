// src/editor/src/paste.js
//
// Pasting. In entries: a poll's code, copied from the poll creation page, or an
// embed's code is plain text that looks like HTML; pasted as text it would
// become escaped, literal characters. Recognize it and drop it in as an HTML
// block instead, which is how polls and embeds are carried.
//
// In comments there are no polls or embeds; instead, whatever is pasted or
// dropped in is cut down to what a comment can hold (pastefilter.js). Rich
// content is also never allowed into the page by way of the clipboard or a
// drop, which would load an anonymous commenter's images: where ProseMirror
// would go through the page, plain text is used instead.
//
// Authors:
//     Mark Smith <mark@qq.is>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself.  For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

import { NodeSelection, Plugin, TextSelection } from "prosemirror-state";
import { dropPoint } from "prosemirror-transform";
import { rawBlockFromText } from "./serialize.js";
import { filterPastedHTML, filterSlice, isCommentProfile } from "./pastefilter.js";

// Insert a literal-HTML block after the block holding the cursor (replacing it
// if it is an empty paragraph), staying inside whatever holds that block -- a
// poll or embed added inside a cut tag, list or table cell stays there.
export function rawBlockTransaction(state, html) {
    const type = state.schema.nodes.html_block;
    const node = type.create(null, html ? state.schema.text(html) : null);
    const $from = state.selection.$from;
    for (let d = $from.depth; d > 0; d--) {
        const block = $from.node(d);
        const parent = $from.node(d - 1);
        const index = $from.index(d - 1);
        if (block.type.name == "paragraph" && block.content.size == 0) {
            if (parent.canReplaceWith(index, index + 1, type))
                return state.tr.replaceWith($from.before(d), $from.after(d), node);
        } else if (parent.canReplaceWith(index + 1, index + 1, type)) {
            return state.tr.insert($from.after(d), node);
        }
    }
    return state.tr.insert($from.depth ? $from.after(1) : $from.pos, node);
}

export function insertRawBlock(view, html) {
    view.dispatch(rawBlockTransaction(view.state, html).scrollIntoView());
    view.focus();
}

// ProseMirror's own test for a clipboard API that is there but doesn't work
// (old IE, Edge and iOS), on which it ignores event.clipboardData and copies
// and pastes through the page. It doesn't export the test, so it is repeated
// here, and like there it is made once.
const brokenClipboardAPI = (() => {
    const nav = typeof navigator != "undefined" ? navigator : null;
    const agent = (nav && nav.userAgent) || "";
    const edge = /Edge\/(\d+)/.exec(agent);
    const msie = /MSIE \d/.exec(agent);
    const trident = /Trident\/(?:[7-9]|\d{2,})\..*rv:(\d+)/.exec(agent);
    if (msie || trident || edge) {
        const version = msie ? document.documentMode : trident ? +trident[1] : +edge[1];
        return version < 15;
    }
    const ios =
        !!nav &&
        /Apple Computer/.test(nav.vendor) &&
        (/Mobile\/\w+/.test(agent) || nav.maxTouchPoints > 2);
    const webkit =
        typeof document != "undefined" && "webkitFontSmoothing" in document.documentElement.style;
    const version = webkit ? +(/\bAppleWebKit\/(\d+)/.exec(agent) || [0, 0])[1] : 0;
    return ios && version < 604;
})();

function offscreenTextarea(view) {
    const area = view.dom.parentNode.appendChild(document.createElement("textarea"));
    area.style.cssText = "position: fixed; left: -10000px; top: 10px";
    return area;
}

// With no working clipboard API there is only the browser's own paste. Aim it
// at a textarea, so it arrives as plain text.
function capturePlainText(view, event) {
    const area = offscreenTextarea(view);
    area.focus();
    setTimeout(() => {
        const text = area.value;
        area.remove();
        view.focus();
        if (text) view.pasteText(text, event);
    }, 50);
}

// The same for copy and cut: ProseMirror's fallback attaches the copied markup,
// images and all, to the page.
function copyPlainText(view, event) {
    const { selection } = view.state;
    if (selection.empty) return false;
    const { content } = selection.content();
    const area = offscreenTextarea(view);
    area.value = content.textBetween(0, content.size, "\n\n", (leaf) => {
        if (leaf.type.name == "hard_break") return "\n";
        return leaf.attrs.src || leaf.attrs.name || leaf.attrs.html || "";
    });
    view.dom.blur();
    area.focus();
    area.select();
    area.setSelectionRange(0, area.value.length); // iOS ignores select()
    const cut = event.type == "cut";
    setTimeout(() => {
        area.remove();
        view.focus();
        if (cut) view.dispatch(view.state.tr.deleteSelection().setMeta("uiEvent", "cut"));
    }, 50);
    return true;
}

// Put a dropped slice where ProseMirror would have: at the nearest place to the
// pointer that it fits.
function insertDrop(view, event, slice) {
    const coords = view.posAtCoords({ left: event.clientX, top: event.clientY });
    if (!coords || !slice.content.size) return;
    let at = dropPoint(view.state.doc, coords.pos, slice);
    if (at == null) at = coords.pos;

    const tr = view.state.tr;
    const { content, openStart, openEnd } = slice;
    const node = !openStart && !openEnd && content.childCount == 1 ? content.firstChild : null;
    if (node) tr.replaceRangeWith(at, at, node);
    else tr.replaceRange(at, at, slice);
    if (!tr.docChanged) return;

    const $at = tr.doc.resolve(at);
    const selectable = node && NodeSelection.isSelectable(node);
    if (selectable && $at.nodeAfter && $at.nodeAfter.sameMarkup(node)) {
        tr.setSelection(new NodeSelection($at));
    } else {
        let end = tr.mapping.map(at);
        tr.mapping.maps[tr.mapping.maps.length - 1].forEach((from, to, newFrom, newTo) => {
            end = newTo;
        });
        tr.setSelection(TextSelection.between($at, tr.doc.resolve(end)));
    }
    view.focus();
    view.dispatch(tr.setMeta("uiEvent", "drop"));
}

export function pastePlugin(settings) {
    const comment = () => !!settings && isCommentProfile(settings.profile);
    // What ProseMirror itself would use: null means it goes through the page.
    const clipboard = (event) => (brokenClipboardAPI ? null : event.clipboardData);
    const copy = (view, event) => {
        if (!comment() || clipboard(event)) return false;
        return copyPlainText(view, event);
    };

    return new Plugin({
        props: {
            handleDOMEvents: {
                // These run before ProseMirror's own clipboard handling, whose
                // fallbacks put rich content into the page.
                paste(view, event) {
                    if (!comment()) return false;
                    const data = clipboard(event);
                    if (!data) {
                        capturePlainText(view, event);
                        return true;
                    }
                    const html = data.getData("text/html");
                    const text =
                        data.getData("text/plain") ||
                        data.getData("Text") ||
                        data.getData("text/uri-list");
                    // ProseMirror reads these without touching the page, except
                    // during composition, when it leaves it to the browser.
                    if ((html || text) && !view.composing) return false;
                    event.preventDefault();
                    if (html && !view.state.selection.$from.parent.type.spec.code)
                        view.pasteHTML(html, event);
                    else if (text) view.pasteText(text, event);
                    return true;
                },
                copy,
                cut: copy,
                // Where ProseMirror can't tell where a drop landed, it leaves
                // it to the browser, which would insert it as it is.
                drop(view, event) {
                    if (!comment()) return false;
                    if (view.posAtCoords({ left: event.clientX, top: event.clientY }))
                        return false;
                    event.preventDefault();
                    return true;
                },
            },

            handlePaste(view, event) {
                if (comment() || !event.clipboardData) return false;
                // Inside a code or HTML block, text is just text.
                if (view.state.selection.$from.parent.type.spec.code) return false;
                const raw = rawBlockFromText(event.clipboardData.getData("text/plain"));
                if (!raw) return false;
                insertRawBlock(view, raw);
                return true;
            },

            transformPastedHTML(html) {
                return comment() ? filterPastedHTML(html, settings) : html;
            },

            transformPasted(slice, view, plain) {
                if (!comment() || plain) return slice;
                // A drag from within the editor comes through here before it's
                // known whether it moves or copies; handleDrop deals with it.
                if (view && view.dragging && view.dragging.slice == slice) return slice;
                return filterSlice(slice, settings);
            },

            // moved is ProseMirror's decision at the time of the drop. A move
            // only rearranges the document, so it's left alone. Anything else,
            // a copy within the editor or a drop from outside, is new content
            // like any paste, and is always put in here: left to ProseMirror,
            // it would insert the slice as it was before filtering.
            handleDrop(view, event, slice, moved) {
                if (!comment() || moved) return false;
                insertDrop(view, event, filterSlice(slice, settings));
                return true;
            },
        },
    });
}
