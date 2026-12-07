// src/editor/src/index.js
//
// Public API for the Dreamwidth rich text editor, exposed as window.DWEditor.
//
// The editor mounts over an existing <textarea>, which stays in the form as
// the canonical field: the document is serialized back into it (debounced
// while typing, synchronously on submit), so drafts, preview, and the no-JS
// fallback all keep working unchanged.
//
//   DWEditor.mount("entry-body", { circleUrl, strings, onInput, ... })
//   DWEditor.unmount("entry-body", { toFormat })  // serializes back, restores the textarea
//   DWEditor.isActive("entry-body")
//   DWEditor.getHTML("entry-body")
//   DWEditor.flush("entry-body")      // write the document to the textarea now
//   DWEditor.isDirty("entry-body")    // edited since mount (or markClean)?
//   DWEditor.insertImage("entry-body", { src, alt, width, height })  // sizes optional
//   DWEditor.imageSizeFields(widthInput, heightInput, invalidMessage)  // for image dialogs
//   DWEditor.insertHTMLBlock("entry-body", html)
//   DWEditor.focus("entry-body")
//
// Comments pass mount() a profile -- "comment", or "anon" for a logged-out
// commenter (the default is "entry") -- with allowedTags, the tags the comment
// cleaner allows. autolink: false leaves bare URLs unlinked when converting
// casual HTML, for commenters whose URLs the server wouldn't link; textarea
// gives the element itself, where the page's ids can't be relied on.
//
//   DWEditor.setProfile("body", "anon")    // toolbar etc.; the document is kept
//   DWEditor.appendQuote("body", text)     // text, quoted, at the end
//   DWEditor.reset("body")                 // empty document and undo history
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
import { EditorState, NodeSelection, Selection } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { history } from "prosemirror-history";
import { dropCursor } from "prosemirror-dropcursor";
import { gapCursor } from "prosemirror-gapcursor";
import { tableEditing } from "prosemirror-tables";

import { schema } from "./schema.js";
import { importHTML, exportHTML } from "./serialize.js";
import { buildViews, activeHtmlBlock, cutChips } from "./nodeviews.js";
import { cutJoins } from "./commands.js";
import { mentionsPlugin } from "./mentions.js";
import { buildInputRules } from "./inputrules.js";
import { buildKeymap } from "./keymap.js";
import { buildToolbar } from "./menu.js";
import { trailingNode, appendTrailingParagraph } from "./trailingnode.js";
import { pastePlugin, insertRawBlock } from "./paste.js";
import { isCommentProfile } from "./pastefilter.js";
import { newImage } from "./image.js";
import { imageResize } from "./imageresize.js";

export { imageSizeFields } from "./image.js";

const SYNC_DELAY = 400; // ms of typing quiet before syncing to the textarea

const DEFAULT_STRINGS = {
    toolbarLabel: "Formatting",
    undo: "Undo",
    redo: "Redo",
    blockLabel: "Paragraph style",
    blockParagraph: "Paragraph",
    blockHeading: "Heading",
    blockCode: "Code block",
    blockHtml: "HTML snippet",
    bold: "Bold",
    italic: "Italic",
    underline: "Underline",
    strike: "Strikethrough",
    codeMark: "Monospace",
    link: "Link",
    image: "Image",
    user: "User or community",
    bulletList: "Bulleted list",
    orderedList: "Numbered list",
    blockquote: "Quote",
    cut: "Cut tag",
    hr: "Horizontal line",
    outdent: "Unindent",
    indent: "Indent",
    more: "More",
    alignLabel: "Alignment",
    alignLeft: "Align left",
    alignCenter: "Center",
    alignRight: "Align right",
    alignJustify: "Justify",
    textColor: "Text color",
    highlight: "Highlight color",
    removeColor: "Remove text and highlight color",
    fontSize: "Text size",
    fontSizeCustom: "Other size...",
    fontSizeDefault: "Default size",
    fontSizeCustomTitle: "Text size (for example 18px, 1.5em or large)",
    fontSizeInvalid:
        "That isn't a text size the editor understands. Try something like 18px, 1.5em or large.",
    table: "Insert table...",
    tableTitle: "Insert table",
    tableRows: "Rows",
    tableCols: "Columns",
    tableMenu: "Table",
    tableRowBefore: "Insert row above",
    tableRowAfter: "Insert row below",
    tableColBefore: "Insert column left",
    tableColAfter: "Insert column right",
    tableDeleteRow: "Delete row",
    tableDeleteCol: "Delete column",
    tableMerge: "Merge cells",
    tableSplit: "Split cell",
    tableHeaderRow: "Toggle header row",
    tableHeaderCol: "Toggle header column",
    tableDelete: "Delete table",
    cutCaption: "Cut text",
    cutDefault: "Read more",
    htmlBlockLabel: "HTML snippet \u00b7 added to your entry as-is",
    htmlBlockPlaceholder:
        "Paste HTML here, such as an embed code. To show code as text, use Code block instead.",
    pollLabel: "Poll",
    pollPosted: "Poll #[[id]]",
    pollView: "View poll",
    pollEditHTML: "Edit HTML",
    cancel: "Cancel",
    ok: "OK",
    linkTitle: "Add link",
    linkUrl: "URL",
    imageTitle: "Add image",
    imageUrl: "Image URL",
    imageAlt: "Alt text",
    imageEditTitle: "Edit image",
    imageWidth: "Width (pixels)",
    imageHeight: "Height (pixels)",
    imageSizeHint: "Optional. Leave one or both blank to size them automatically.",
    imageSizeInvalid: "Enter a whole number of pixels, or leave it blank.",
    userTitle: "Link a user or community",
    userName: "Username",
    userSite: "Site",
    userSiteHint: "leave blank for this site",
    mentionLiteral: "use as typed",
    mentionCommunity: "community",
    poll: "Create a poll",
    embed: "Embed media",
    embedTitle: "Embed media",
    embedCode: "Paste the embed code",
};

const instances = {};

// Formats whose source the server auto-formats. Casual HTML turns newlines
// into <br /> and links bare URLs, and it and Markdown turn @name into a user
// tag. rte1 does none of that, so converting one of these to rich text has to
// do it up front (see serialize.js), and converting back has to leave only
// the newlines meant as line breaks, since the server turns every one into
// a <br />. (The retired rte0
// format is converted by the server before the editor ever sees it.)
const CASUAL_FORMATS = { html_casual1: 1, html_casual0: 1 };
const MENTION_FORMATS = { html_casual1: 1, markdown0: 1 };
const NEWLINE_FORMATS = { html_casual1: 1, html_casual0: 1, markdown0: 1 };

function casualOptions(fromFormat, sites, autolink) {
    if (!NEWLINE_FORMATS[fromFormat]) return null;
    return {
        links: !!CASUAL_FORMATS[fromFormat] && autolink !== false,
        mentions: !!MENTION_FORMATS[fromFormat],
        sites: sites,
    };
}

// Put an inline node (an image) at the selection, or after the current block
// if the selection is somewhere inline content can't go (a code block).
function insertInline(view, node) {
    const { $from } = view.state.selection;
    if ($from.parent.type.spec.code) {
        const para = view.state.schema.nodes.paragraph.create(null, node);
        view.dispatch(view.state.tr.insert($from.after(), para).scrollIntoView());
    } else {
        view.dispatch(view.state.tr.replaceSelectionWith(node, false).scrollIntoView());
    }
    view.focus();
}

export function mount(id, opts) {
    if (instances[id]) return instances[id];
    opts = opts || {};

    const textarea = opts.textarea || document.getElementById(id);
    if (!textarea) return null;

    const strings = Object.assign({}, DEFAULT_STRINGS, opts.strings || {});
    const sites = opts.icons && opts.icons.sites ? Object.keys(opts.icons.sites) : [];

    // Converting out of a casual format rewrites the source, so the textarea
    // can no longer be trusted to mean the same thing until we write it back.
    const casual = casualOptions(opts.fromFormat, sites, opts.autolink);

    // Read by the paste plugin and keymap each time, so setProfile reaches them.
    const settings = {
        profile: opts.profile || "entry",
        allowedTags: opts.allowedTags ? new Set(opts.allowedTags) : null,
    };
    const comment = isCommentProfile(settings.profile);
    const makeToolbar = () =>
        buildToolbar(schema, strings, {
            onImage: opts.onImage,
            pollUrl: opts.pollUrl,
            canEmbed: !!opts.canEmbed,
            profile: settings.profile,
        });
    const makeViews = () =>
        buildViews({ strings: strings, icons: opts.icons, profile: settings.profile });
    let toolbar = makeToolbar();

    // The text area is as tall as the text box it replaces, if that's on
    // the page to measure; otherwise the stylesheet's height.
    const boxHeight = textarea.offsetHeight;

    // Nothing in the page changes until the editor is built, and the text box
    // is only hidden once all of that has worked: text the editor can't read
    // stays where the poster can see it and send it.
    const wrapper = document.createElement("div");
    wrapper.className = "dw-editor" + (comment ? " dw-editor-comment" : "");
    wrapper.appendChild(toolbar.dom);

    const state = EditorState.create({
        doc: importHTML(schema, textarea.value, { casual: casual }),
        plugins: [
            // Mentions first: its handleKeyDown must see Enter/Tab/arrows
            // before the keymaps do. A logged-out commenter has no circle to
            // suggest from.
            ...(comment && !opts.circleUrl
                ? []
                : [
                      mentionsPlugin({
                          circleUrl: opts.circleUrl,
                          strings: strings,
                          sites: sites,
                      }),
                  ]),
            buildInputRules(schema),
            ...buildKeymap(schema, toolbar.commands, () => isCommentProfile(settings.profile)),
            history(),
            dropCursor(),
            gapCursor(),
            trailingNode(),
            pastePlugin(settings),
            tableEditing(),
            activeHtmlBlock(),
            cutJoins(schema),
            cutChips(strings),
            imageResize(),
        ],
    });

    let syncTimer = null;
    const instance = {
        view: null,
        textarea: textarea,
        wrapper: wrapper,
        fromFormat: opts.fromFormat || "",
        // edited: the poster changed the document. stale: the textarea
        // doesn't reflect the document (we converted it, or they edited).
        edited: false,
        stale: !!casual,
        // Write the document into the textarea. Skipped while the textarea
        // already says the same thing, so an entry opened and saved without
        // edits is stored byte-for-byte as it was.
        sync(force, exportOpts) {
            if (syncTimer) {
                clearTimeout(syncTimer);
                syncTimer = null;
            }
            let doc = instance.view.state.doc;
            const tableless = settings.profile == "anon" && hasTable(doc);
            if (!instance.stale && !force && !tableless) return;
            if (tableless) doc = doc.copy(withoutTables(doc.content));
            textarea.value = exportHTML(schema, doc, exportOpts);
            instance.stale = false;
        },
        onSubmit: () => instance.sync(),
        setProfile(profile) {
            if (profile == settings.profile) return;
            settings.profile = profile;
            instance.stale = true; // tables are written out differently (see sync)
            const next = makeToolbar();
            toolbar.dom.replaceWith(next.dom);
            toolbar = next;
            instance.view.setProps(makeViews());
            toolbar.update(instance.view);
        },
        reset() {
            if (syncTimer) clearTimeout(syncTimer);
            syncTimer = null;
            const plugins = instance.view.state.plugins;
            instance.view.updateState(EditorState.create({ schema, plugins }));
            textarea.value = "";
            instance.edited = false;
            instance.stale = false;
            toolbar.update(instance.view);
        },
    };

    // The profile's node views go in from the start: an anonymous comment's
    // image must never be drawn as an image, even for a moment.
    instance.view = new EditorView(wrapper, {
        state: state,
        ...makeViews(),
        dispatchTransaction(tr) {
            const view = instance.view;
            view.updateState(view.state.apply(tr));
            toolbar.update(view);
            if (tr.docChanged && !tr.getMeta("dwSeed")) {
                instance.edited = true;
                instance.stale = true;

                // Serializing the whole document is the expensive part, so
                // that's what waits for a pause. The draft scheduler gets
                // told about every change (it does its own debouncing, and
                // reads the document on demand via getHTML), otherwise
                // continuous typing would starve autosave.
                if (syncTimer) clearTimeout(syncTimer);
                syncTimer = setTimeout(() => instance.sync(), SYNC_DELAY);
                if (opts.onInput) opts.onInput();
            }
        },
        handleDoubleClickOn(view, pos, node, nodePos, event, direct) {
            if (!direct || node.type != schema.nodes.image) return false;
            view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, nodePos)));
            return toolbar.commands.editImage(view.state, view.dispatch, view);
        },
        handleDOMEvents: {
            focus: () => {
                noNativeTableControls();
                return false;
            },
        },
    });
    textarea.parentNode.insertBefore(wrapper, textarea);
    try {
        toolbar.update(instance.view);
        if (boxHeight > 0) instance.view.dom.style.height = boxHeight + "px";

        // If the imported entry already ends in a cut (or other non-paragraph
        // block), seed the trailing paragraph now -- the plugin above only runs
        // on edits, so without this you'd be unable to click below it.
        const seed = appendTrailingParagraph(instance.view.state);
        if (seed) {
            seed.setMeta("addToHistory", false);
            seed.setMeta("dwSeed", true);
            instance.view.dispatch(seed);
        }
    } catch (e) {
        instance.view.destroy();
        wrapper.remove();
        throw e;
    }
    textarea.style.display = "none";

    // Make sure the textarea is current before the form leaves the page. The
    // submit event covers the buttons; the preview and login-modal paths call
    // form.submit() directly, which fires no event, so that is wrapped too.
    const form = textarea.form;
    if (form) {
        form.addEventListener("submit", instance.onSubmit, true);
        if (typeof form.submit == "function") {
            const nativeSubmit = form.submit;
            form.submit = function () {
                instance.sync();
                return nativeSubmit.apply(form, arguments);
            };
            instance.restoreSubmit = () => {
                delete form.submit;
            };
        }
    }

    instances[id] = instance;
    return instance;
}

// Older Gecko browsers (Pale Moon, SeaMonkey, Firefox before 63) put their
// own resize handles and row/column buttons on a table in an editable area.
// Those change the DOM behind the editor's back, take the clicks meant for
// the cells, and draw the buttons wherever the page's positioning lands them.
// The setting belongs to the document's editor, which exists once something
// editable has focus, so it is turned off then. Other browsers ignore it.
function noNativeTableControls() {
    try {
        document.execCommand("enableObjectResizing", false, "false");
        document.execCommand("enableInlineTableEditing", false, "false");
    } catch (e) {
        // Not supported: there is nothing to turn off.
    }
}

// The cleaner removes an anonymous comment's tables with everything in them,
// so what's posted has each table's cells in its place, in reading order. The
// draft keeps its tables, for switching back to an identity that may use them.
function hasTable(doc) {
    let found = false;
    doc.descendants((node) => {
        if (node.type == schema.nodes.table) found = true;
        return !found;
    });
    return found;
}

function withoutTables(content) {
    const out = [];
    content.forEach((node) => {
        if (node.type == schema.nodes.table)
            node.forEach((row) =>
                row.forEach((cell) => withoutTables(cell.content).forEach((n) => out.push(n)))
            );
        else if (node.isTextblock || node.isLeaf) out.push(node);
        else out.push(node.copy(withoutTables(node.content)));
    });
    return Fragment.from(out);
}

// opts.toFormat: the format the entry is switching to. Leaving for casual HTML
// needs source written for it (see exportHTML), which unedited source may not
// have, so that always rewrites the textarea. Any other destination reads the
// same explicit HTML, so unedited text is left exactly as it was.
export function unmount(id, opts) {
    const instance = instances[id];
    if (!instance) return;

    opts = opts || {};
    const flatten = !!CASUAL_FORMATS[opts.toFormat];
    instance.sync(flatten, { flatten: flatten });
    if (instance.textarea.form) {
        instance.textarea.form.removeEventListener("submit", instance.onSubmit, true);
        if (instance.restoreSubmit) instance.restoreSubmit();
    }
    instance.view.destroy();
    instance.wrapper.remove();
    instance.textarea.style.display = "";
    delete instances[id];
}

export function isActive(id) {
    return !!instances[id];
}

// Write the document to its textarea right now (used before any programmatic
// form submission).
export function flush(id) {
    const instance = instances[id];
    if (instance) instance.sync();
}

export function isDirty(id) {
    const instance = instances[id];
    return !!instance && instance.edited;
}

export function insertImage(id, values) {
    const instance = instances[id];
    if (!instance || !values || !values.src) return false;
    insertInline(instance.view, newImage(schema, values));
    return true;
}

export function insertHTMLBlock(id, html) {
    const instance = instances[id];
    if (!instance) return false;
    insertRawBlock(instance.view, html || "");
    return true;
}

export function focus(id) {
    const instance = instances[id];
    if (instance) instance.view.focus();
}

export function setProfile(id, profile) {
    const instance = instances[id];
    if (instance) instance.setProfile(profile);
}

export function reset(id) {
    const instance = instances[id];
    if (instance) instance.reset();
}

// Add text, quoted, at the end of the document: one line as an inline quote,
// more as a quote block. It's only ever text, whatever characters are in it.
export function appendQuote(id, text) {
    const instance = instances[id];
    if (!instance) return false;
    const view = instance.view;
    if (!text) {
        view.focus();
        return true;
    }

    const { paragraph, blockquote, hard_break } = schema.nodes;
    const lines = String(text).split(/\r\n?|\n/);
    let nodes;
    if (lines.length == 1) {
        const q = schema.marks.html_mark.create({ tag: "q" });
        nodes = [paragraph.create(null, schema.text(lines[0], [q]))];
    } else {
        const inline = [];
        lines.forEach((line, i) => {
            if (i) inline.push(hard_break.create());
            if (line) inline.push(schema.text(line));
        });
        // With an empty line under the quote to carry on writing in.
        nodes = [blockquote.create(null, paragraph.create(null, inline)), paragraph.create()];
    }

    const { doc, tr } = view.state;
    const last = doc.lastChild;
    const blank = last.type == paragraph && !last.content.size && !last.attrs.extra;
    tr.replaceWith(doc.content.size - (blank ? last.nodeSize : 0), doc.content.size, nodes);
    tr.setSelection(Selection.atEnd(tr.doc));
    // Whatever is typed next isn't part of the quote.
    tr.setStoredMarks([]);
    view.dispatch(tr.scrollIntoView());
    view.focus();
    return true;
}

export function getHTML(id) {
    const instance = instances[id];
    if (!instance) return null;
    return exportHTML(schema, instance.view.state.doc);
}
