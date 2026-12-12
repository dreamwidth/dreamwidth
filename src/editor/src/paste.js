// src/editor/src/paste.js
//
// Pasting. A code or HTML block takes its clipboard as text, whatever else
// that holds. Elsewhere, in entries: a poll's code, copied from the poll
// creation page, or an embed's code is plain text that looks like HTML; pasted
// as text it would become escaped, literal characters. Recognize it and drop it
// in as an HTML block instead, which is how polls and embeds are carried.
//
// In comments there are no polls or embeds; instead, whatever is pasted or
// dropped in is cut down to what a comment can hold (pastefilter.js). Pasting
// and dropping also never put rich content into the page itself, which would
// load an anonymous commenter's images: where ProseMirror would go through the
// page, plain text is used instead. The same goes for an anonymous commenter's
// copy and cut.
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
import { Slice } from "prosemirror-model";
import { dropPoint } from "prosemirror-transform";
import { importPastedHTML, rawBlockFromText } from "./serialize.js";
import { extraWithStyle, styleOfExtra } from "./style.js";
import { sizePastedImages } from "./image.js";
import { filterPastedHTML, filterSlice, hasContent, isCommentProfile } from "./pastefilter.js";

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

// ProseMirror drops a <br> that ends a block it is pasting, unless something
// follows it. In a wrapper's bare line that break is part of the text. HTML
// with no such line is returned exactly as it came.
export function keepBareBreaks(html) {
    if (html.indexOf("data-dw-bare") < 0) return html;
    // Template content is inert: nothing in it loads or runs.
    const tpl = document.createElement("template");
    tpl.innerHTML = html;
    const ends = Array.from(tpl.content.querySelectorAll("p[data-dw-bare]")).filter(
        (p) => p.lastChild && p.lastChild.nodeName == "BR"
    );
    if (!ends.length) return html;
    ends.forEach((p) => p.appendChild(document.createElement("span")));
    return tpl.innerHTML;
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
// images and all, to the page. The browser takes what's selected in the
// textarea once this event is over, so a cut can be removed from the document
// right away, as ProseMirror does, while the selection is still what was cut.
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
    if (event.type == "cut")
        view.dispatch(view.state.tr.deleteSelection().setMeta("uiEvent", "cut"));
    setTimeout(() => {
        area.remove();
        view.focus();
    }, 50);
    return true;
}

// An HTML block's text is markup, unlike text anywhere else.
function isSource($pos) {
    return $pos.parent.type.name == "html_block";
}

// A slice as the text an HTML block would get from it.
function sliceText(slice) {
    return slice.content.textBetween(0, slice.content.size, "\n", (leaf) => {
        if (leaf.type.name == "hard_break") return "\n";
        return leaf.attrs.html || "";
    });
}

// Elements that start and end a line of their own.
const BLOCK_LEVEL = new Set(
    (
        "address article aside blockquote caption center cut dd details dialog dir div dl dt " +
        "fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr li lj-cut main " +
        "menu nav ol p pre section summary table tbody td tfoot th thead tr ul"
    ).split(" ")
);

// Elements with nothing in them that a reader sees.
const UNSEEN = new Set("base link meta noscript script style template title".split(" "));

const WHITE_SPACE = /^[ \t\r\n\f]*$/;

// White space which only lays out the source: it has a block element on one
// side, and a block element or nothing on the other.
function isLayout(node) {
    if (!WHITE_SPACE.test(node.data)) return false;
    const sides = ["previousSibling", "nextSibling"].map((step) => {
        let n = node[step];
        // Past comments, other white space and anything unseen.
        while (
            n &&
            (n.nodeType == 8 ||
                (n.nodeType == 3 && WHITE_SPACE.test(n.data)) ||
                UNSEEN.has(n.localName))
        )
            n = n[step];
        return n;
    });
    const isBlock = (n) => !!n && BLOCK_LEVEL.has(n.localName);
    return sides.some(isBlock) && sides.every((n) => !n || isBlock(n));
}

// The visible text of clipboard HTML, as written: a line to each block, empty
// if the block is, and a line break for each <br>. Line breaks made that way
// are dropped before the first text and after the last, so markup with no text
// gives "". Not read through the schema, which holds some elements as something
// other than their text and collapses white space. Nothing in a template's
// content gets loaded.
function htmlText(html) {
    const tpl = document.createElement("template");
    tpl.innerHTML = html;
    let out = "";
    let from = null; // where the first text begins
    let to = 0; // where the last one ends
    let lines = 0; // how many have ended
    let open = false; // whether one is being gathered
    const add = (str) => {
        if (!open && lines) out += "\n";
        open = true;
        out += str;
    };
    const endLine = () => {
        if (open) lines++;
        open = false;
    };
    const walk = (parent) =>
        parent.childNodes.forEach((node) => {
            if (node.nodeType == 3 && !isLayout(node)) {
                add(node.data);
                if (from === null) from = out.length - node.data.length;
                to = out.length;
            }
            if (node.nodeType != 1 || UNSEEN.has(node.localName)) return;
            if (node.localName == "br") return add("\n");
            if (!BLOCK_LEVEL.has(node.localName)) return walk(node);
            endLine();
            const before = lines;
            walk(node);
            endLine();
            if (lines == before) {
                add("");
                endLine();
            }
        });
    walk(tpl.content);
    return from === null ? "" : out.slice(from, to);
}

// Put a dropped slice where ProseMirror would have: at the nearest place to the
// pointer that it fits.
function insertDrop(view, event, slice, settings) {
    const coords = view.posAtCoords({ left: event.clientX, top: event.clientY });
    if (!coords) return;
    const { doc } = view.state;
    const place = (dropped) => {
        const at = dropPoint(doc, coords.pos, dropped);
        return at == null ? coords.pos : at;
    };

    // Bound for an HTML block, it's source and goes in as text, untouched;
    // anywhere else, it's content to be filtered.
    let dropped = slice;
    let at = place(dropped);
    if (!isSource(doc.resolve(at))) {
        dropped = filterSlice(slice, settings);
        if (dropped !== slice && !hasContent(dropped)) return;
        at = place(dropped);
    }

    const tr = view.state.tr;
    let node = null;
    if (isSource(doc.resolve(at))) {
        const text = sliceText(dropped);
        if (text) tr.insertText(text, at);
    } else if (dropped.content.size) {
        const { content, openStart, openEnd } = dropped;
        if (!openStart && !openEnd && content.childCount == 1) node = content.firstChild;
        if (node) tr.replaceRangeWith(at, at, node);
        else tr.replaceRange(at, at, dropped);
    }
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

const STYLED_BLOCKS = new Set(["html_textblock", "html_container", "html_mixed"]);

// ProseMirror opens a pasted block into the paragraph it lands in, which would
// merge its text and leave the style behind. Keep a styled block whole.
function closeStyledBlocks(slice) {
    const { content } = slice;
    const start = slice.openStart && content.firstChild && STYLED_BLOCKS.has(content.firstChild.type.name);
    const end = slice.openEnd && content.lastChild && STYLED_BLOCKS.has(content.lastChild.type.name);
    if (!start && !end) return slice;
    return new Slice(content, start ? 0 : slice.openStart, end ? 0 : slice.openEnd);
}

// A pasted paragraph or heading that is open at the start, as the first block
// of a paste is, merges its text into an empty destination block and drops its
// own style (its alignment). When the paste leaves the destination block with
// nothing else in it, make that block the pasted one.
function pasteIntoEmptyBlock(view, slice) {
    if (!slice.openStart) return false;
    const pasted = slice.content.firstChild;
    if (!pasted || !pasted.isTextblock || !pasted.attrs.extra) return false;
    const { $from, $to } = view.state.selection;
    const dest = $from.parent;
    if (dest.type.name != "paragraph" || !$from.sameParent($to)) return false;
    if ($to.parentOffset - $from.parentOffset != dest.content.size) return false;
    // Lay the pasted style over the destination's attributes, so its direction
    // and other styles stay.
    let extra = dest.attrs.extra;
    for (const [prop, value] of styleOfExtra(pasted.attrs.extra)) {
        extra = extraWithStyle(extra, prop, value);
        if (extra === undefined) return false;
    }
    const attrs =
        pasted.type == dest.type
            ? Object.assign({}, dest.attrs, { extra })
            : Object.assign({}, pasted.attrs, { extra });
    const tr = view.state.tr.replaceSelection(slice);
    const start = $from.before();
    const merged = tr.doc.nodeAt(start);
    if (!merged || !merged.isTextblock || !merged.textContent.startsWith(pasted.textContent))
        return false;
    tr.setNodeMarkup(start, pasted.type, attrs);
    view.dispatch(tr.scrollIntoView().setMeta("paste", true).setMeta("uiEvent", "paste"));
    return true;
}

export function pastePlugin(settings) {
    const comment = () => !!settings && isCommentProfile(settings.profile);
    // What ProseMirror itself would use: null means it goes through the page.
    const clipboard = (event) => (brokenClipboardAPI ? null : event.clipboardData);
    const copy = (view, event) => {
        if (!settings || settings.profile != "anon" || clipboard(event)) return false;
        return copyPlainText(view, event);
    };
    // Whether filtering took something out of the HTML being parsed, between
    // transformPastedHTML and the transformPasted that follows it.
    let removed = false;
    // Whether the HTML being parsed had styled blocks shaped for the schema.
    let shaped = false;

    return new Plugin({
        props: {
            handleDOMEvents: {
                // These run before ProseMirror's own clipboard handling, whose
                // fallbacks put rich content into the page.
                paste(view, event) {
                    const data = clipboard(event);
                    const html = data ? data.getData("text/html") : "";
                    const text = data
                        ? data.getData("text/plain") ||
                          data.getData("Text") ||
                          data.getData("text/uri-list")
                        : "";
                    // A code or HTML block, or a section's summary, only takes
                    // text, in any profile. Given blocks, ProseMirror would
                    // paste content and split it.
                    const into = view.state.selection.$from.parent.type;
                    const oneLine = into.name == "details_summary";
                    if ((into.spec.code || oneLine) && (text || html)) {
                        event.preventDefault();
                        const source = text || htmlText(html);
                        if (source)
                            view.dispatch(
                                view.state.tr
                                    .insertText(
                                        oneLine
                                            ? source.replace(/\s*[\r\n]\s*/g, " ")
                                            : source.replace(/\r\n?/g, "\n")
                                    )
                                    .scrollIntoView()
                                    .setMeta("paste", true)
                                    .setMeta("uiEvent", "paste")
                            );
                        return true;
                    }
                    if (!comment()) return false;
                    if (!data) {
                        capturePlainText(view, event);
                        return true;
                    }
                    // ProseMirror reads these without touching the page, except
                    // during composition, when it leaves it to the browser.
                    if ((html || text) && !view.composing) return false;
                    event.preventDefault();
                    if (html) view.pasteHTML(html, event);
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

            handlePaste(view, event, slice) {
                // Nothing left of a comment's paste: leave the selection be,
                // rather than replacing it with nothing.
                if (comment()) return !slice.content.size || pasteIntoEmptyBlock(view, slice);
                // A poll or embed is recognised from the plain text first, even
                // when the clipboard's HTML is an aligned paragraph.
                if (event.clipboardData) {
                    // Inside a code or HTML block, text is just text.
                    if (view.state.selection.$from.parent.type.spec.code) return false;
                    const raw = rawBlockFromText(event.clipboardData.getData("text/plain"));
                    if (raw) {
                        insertRawBlock(view, raw);
                        return true;
                    }
                }
                return pasteIntoEmptyBlock(view, slice);
            },

            transformPastedHTML(source) {
                // What was copied from the editor already has its images'
                // sizes as the editor writes them.
                const own = /data-pm-slice|data-dw-/.test(source);
                const html = own ? source : sizePastedImages(source);
                // Entries read pasted HTML as they read a saved entry, and have
                // loose lines to keep the breaks of. What was copied from the
                // editor is already in that form.
                if (!comment()) {
                    if (own) return keepBareBreaks(html);
                    const imported = importPastedHTML(html);
                    shaped = imported !== html;
                    return keepBareBreaks(imported);
                }
                const filtered = filterPastedHTML(html, settings);
                removed = filtered.removed;
                return filtered.html;
            },

            transformPasted(slice, view, plain) {
                const stripped = removed;
                removed = false;
                const closeBlocks = shaped;
                shaped = false;
                if (!comment() && closeBlocks) return closeStyledBlocks(slice);
                if (!comment() || plain) return slice;
                // A drag from within the editor comes through here before it's
                // known whether it moves or copies; handleDrop deals with it.
                if (view && view.dragging && view.dragging.slice == slice) return slice;
                const filtered = filterSlice(slice, settings);
                // Empty paragraphs and list items left over from what was
                // removed are nothing too.
                const emptied = (stripped || filtered !== slice) && !hasContent(filtered);
                return emptied ? Slice.empty : filtered;
            },

            // moved is ProseMirror's decision at the time of the drop. A move
            // only rearranges the document, so it's left alone. Anything else,
            // a copy within the editor or a drop from outside, is new content
            // like any paste, and is always put in here: left to ProseMirror,
            // it would insert the slice as it was before filtering.
            handleDrop(view, event, slice, moved) {
                if (!comment() || moved) return false;
                insertDrop(view, event, slice, settings);
                return true;
            },
        },
    });
}
