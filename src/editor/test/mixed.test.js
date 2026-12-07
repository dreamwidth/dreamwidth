// src/editor/test/mixed.test.js
//
// An old-editor <div> mixing lines of text with a cut tag: its text is
// editable, an edit elsewhere must not change what it says, and what the
// toolbar writes in it has to open as rich text again.
//
// Authors:
//     Mark Smith <mark@qq.is>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself.  For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

import test from "node:test";
import assert from "node:assert/strict";
import { EditorState, NodeSelection, Selection, TextSelection } from "prosemirror-state";
import { splitBlock, setBlockType } from "prosemirror-commands";
import { wrapInList } from "prosemirror-schema-list";
import { schema, importHTML, exportHTML, roundTrip } from "./helpers.js";

const { mount, unmount, getHTML } = await import("../src/index.js");
const { setAlignment } = await import("../src/commands.js");
const { keepBareBreaks } = await import("../src/paste.js");

const LINKS =
    '<a href="http://example.com/1">One</a><br>' +
    '<a href="http://example.com/2" title="second">Two</a><br>';
const CUT = '<cut text="Drabbles">' + LINKS + "</cut>";
const CUT_LIST =
    '<div style="text-align:center; *zoom:1" class="ml"><strong>Master List</strong><br>' +
    CUT + "</div>";
// A style the browser writes back unchanged, for edits that end with the
// <div> read as an ordinary container.
const PLAIN =
    '<div style="text-align: center;"><strong>Master List</strong><br>' + CUT + "</div>";

function snippets(doc) {
    const found = [];
    doc.descendants((node) => {
        if (node.type.name == "html_block") found.push(node.textContent);
    });
    return found;
}

// Position just inside the first occurrence of `text`.
function find(doc, text) {
    let at = null;
    doc.descendants((node, pos) => {
        if (at === null && node.isText && node.text.indexOf(text) >= 0)
            at = pos + node.text.indexOf(text);
    });
    return at;
}

// Run editor commands, each on a selection starting at some text.
function edit(html, ...steps) {
    const doc = importHTML(schema, html);
    let state = EditorState.create({ doc });
    steps.forEach(([text, length, command]) => {
        const from = find(state.doc, text);
        state = state.apply(
            state.tr.setSelection(TextSelection.create(state.doc, from, from + length))
        );
        assert.ok(command(state, (tr) => (state = state.apply(tr))), "command applies");
    });
    return exportHTML(schema, state.doc);
}

const enter = splitBlock;
const color = (state, dispatch) => {
    const { from, to } = state.selection;
    const mark = schema.marks.text_style.create({ color: "rgb(255, 0, 0)" });
    dispatch(state.tr.addMark(from, to, mark));
    return true;
};
const remove = (state, dispatch) => {
    dispatch(state.tr.deleteSelection());
    return true;
};
const type = (text) => (state, dispatch) => {
    dispatch(state.tr.insertText(text));
    return true;
};

test("lines above a cut of links in a div are editable and saved as written", () => {
    assert.deepEqual(snippets(importHTML(schema, CUT_LIST)), []);
    assert.equal(roundTrip(CUT_LIST), CUT_LIST);
    assert.equal(edit(CUT_LIST, ["wo", 0, type("x")]), CUT_LIST.replace(">Two<", ">Txwo<"));
});

test("what the toolbar writes in the div opens as rich text again", () => {
    const loose = /<cut text="Drabbles"><a [^>]*>One<\/a><br>/;
    const cases = {
        "Enter in the heading": [[["ster", 0, enter]], /<p><strong>Ma<\/strong><\/p>/, loose],
        "Enter in the cut": [[["Two", 0, enter]], /<cut [^>]*><p>/],
        "Enter in both": [[["ster", 0, enter], ["Two", 0, enter]], /<cut [^>]*><p>/],
        "text color on the heading": [
            [["Master", 6, color]],
            /<span style="color: rgb\(255, 0, 0\);"><strong>Master<\/strong><\/span>/,
            loose,
        ],
        "text color on a link in the cut": [
            [["Two", 3, color]],
            /<a [^>]*><span style="color[^>]*>Two<\/span><\/a><br><\/cut>/,
            loose,
        ],
        "alignment": [[["Master", 0, setAlignment("right")]], /<p style="text-align: right;">/, loose],
        "a heading": [[["Master", 0, setBlockType(schema.nodes.heading, { level: 2 })]], /<h2>/, loose],
        // The line break between the heading and the cut.
        "deleting a line break": [[[" List", 6, remove]], /<p><strong>Master<\/strong><\/p><cut/, loose],
        // Not something the loose form holds: the lines become paragraphs.
        "a list": [[["Master", 0, wrapInList(schema.nodes.bullet_list)]], /<ul><li>/, /<cut [^>]*><p>/],
    };
    Object.entries(cases).forEach(([name, [steps, ...expected]]) => {
        const out = edit(PLAIN, ...steps);
        expected.forEach((pattern) => assert.match(out, pattern, name));
        assert.deepEqual(snippets(importHTML(schema, out)), [], name + ": reopens");
        assert.equal(roundTrip(out), out, name + ": stable");
        assert.equal(out.match(/<div /g).length, 1, name);
    });
});

// Color over bold inside a link comes back as a verbatim piece of the line,
// which must not turn the other lines into paragraphs at the next edit.
test("a piece kept verbatim in a line leaves the lines loose", () => {
    const source = PLAIN.replace(">Two<", "><strong>Part</strong> two<");
    const out = edit(source, ["Part", 5, color]);
    const doc = importHTML(schema, out);
    assert.deepEqual(snippets(doc), []);
    assert.equal(exportHTML(schema, doc), out);
    assert.match(out, /<cut text="Drabbles"><a [^>]*>One/);
});

test("anything else in the div leaves all of it literal", () => {
    const cut = "<br><cut>x</cut>";
    [
        // A list, with or without line breaks between its items.
        "<div>Before<br><ul><br><!-- keep </user> --><li>x</li></ul>After</div>",
        "<div>a<br><ul><li>x</li></ul>" + cut + "</div>",
        // Text and blocks with no cut.
        "<div>loose text<p>and a paragraph</p></div>",
        // A cut that doesn't start and end at a line break, or crosses elements.
        "<div>see <cut>hidden</cut> after</div>",
        "<div>a<br><cut><b>b<br></cut></b></div>",
        // Anchors, comments, other attributes, unsafe values, kept whitespace.
        '<div id="top">a' + cut + "</div>",
        '<div><a name="top"></a>a' + cut + "</div>",
        "<div><!-- note -->a" + cut + "</div>",
        '<div><span class="x">a</span>' + cut + "</div>",
        '<div><p class="x">a</p>b' + cut + "</div>",
        '<div><a href="javascript:alert(1)">a</a>' + cut + "</div>",
        '<div><a href="http://example.com/" target="_blank">a</a>' + cut + "</div>",
        '<div onclick="alert(1)">a' + cut + "</div>",
        '<div style="white-space: pre;">a' + cut + "</div>",
        // Not a top-level <div>.
        "<center>a" + cut + "</center>",
        "<blockquote><div>a" + cut + "</div></blockquote>",
    ].forEach((html) => {
        const found = snippets(importHTML(schema, html));
        assert.equal(found.length, 1, html);
        assert.match(found[0], /^<(?:div|center)/, html);
    });
});

test("unsupported tags and nested superscripts stay literal in a legacy cut list", () => {
    for (const title of [
        '<constructor title="example">Two</constructor>',
        'Two<sup><sup>2</sup></sup>',
        'Two<sup><sub>2</sub></sup>',
    ]) {
        const source = PLAIN.replace(">Two<", ">" + title + "<");
        const doc = importHTML(schema, source);
        assert.deepEqual(snippets(doc), [source], title);
        assert.equal(exportHTML(schema, doc), source, title);
    }
});

test("explicitly empty image and link attributes survive full export", () => {
    for (const line of [
        '<img src="/pic.png" alt="">Caption',
        '<a href="/chapter" title="">Chapter</a>',
    ]) {
        const source = '<div title="List">Heading<br><cut>' + line + '</cut></div>';
        assert.equal(roundTrip(source), source, line);
    }
});

test("converting casual HTML leaves wrappers literal", () => {
    const found = snippets(importHTML(schema, CUT_LIST, { casual: {} }));
    assert.equal(found.length, 1);
});

// Mount, copy a selection through ProseMirror's clipboard code, and paste it
// at another one.
function copyPaste(source, select, target) {
    const textarea = document.body.appendChild(document.createElement("textarea"));
    textarea.id = "mixed-paste";
    textarea.value = source;
    const { view } = mount("mixed-paste");
    view.dispatch(view.state.tr.setSelection(select(view.state.doc)));
    const copied = view.serializeForClipboard(view.state.selection.content()).dom.innerHTML;
    view.dispatch(view.state.tr.setSelection(target(view.state.doc)));
    view.pasteHTML(copied, {}); // jsdom has no ClipboardEvent
    const out = getHTML("mixed-paste");
    unmount("mixed-paste");
    textarea.remove();
    return out;
}

test("a copied wrapper, or part of one, pastes with its line breaks", () => {
    const whole = copyPaste(CUT_LIST, (doc) => NodeSelection.create(doc, 0), Selection.atEnd);
    assert.deepEqual(whole.split("\n\n"), [CUT_LIST, CUT_LIST]);

    // "List" and the line break after it, pasted back into the same line.
    const part = copyPaste(
        CUT_LIST,
        (doc) => TextSelection.create(doc, find(doc, "List"), find(doc, "List") + 5),
        (doc) => TextSelection.create(doc, find(doc, "Master"))
    );
    assert.match(part, /^<div [^>]*><strong>List<\/strong><br><strong>Master List<\/strong><br><cut/);
});

test("a wrapper pasted inside another still opens as rich text", () => {
    const out = copyPaste(
        PLAIN,
        (doc) => NodeSelection.create(doc, 0),
        (doc) => TextSelection.create(doc, find(doc, "ster"))
    );
    assert.equal(out.match(/<div /g).length, 2);
    assert.deepEqual(snippets(importHTML(schema, out)), []);
});

test("pasting other HTML is left alone", () => {
    [
        // The marker's spelling inside an attribute value or text.
        "<p title='a data-dw-bare=\"1\"'>x<br></p>",
        "<p>data-dw-bare=\"1\"<br></p>",
        "<p>x<br></p>",
        // A bare line that doesn't end in a break.
        "<p data-dw-bare=\"1\">a<br>b</p>",
    ].forEach((html) => assert.equal(keepBareBreaks(html), html));
    assert.equal(
        keepBareBreaks('<p data-dw-bare="1">a<br></p>'),
        '<p data-dw-bare="1">a<br><span></span></p>'
    );
});
