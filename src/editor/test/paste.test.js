// src/editor/test/paste.test.js
//
// Pasting HTML into an entry keeps what opening that HTML as an entry keeps.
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
import { schema, exportHTML } from "./helpers.js";
import { importPastedHTML } from "../src/serialize.js";
import { DOMParser } from "prosemirror-model";

// What the editor makes of pasted markup, written back out as HTML.
function pasted(html) {
    const dom = document.createElement("div");
    dom.innerHTML = importPastedHTML(html);
    const slice = DOMParser.fromSchema(schema).parseSlice(dom, { preserveWhitespace: true });
    return exportHTML(schema, schema.topNodeType.create(null, slice.content));
}

test("a styled div keeps its style", () => {
    const out = pasted('<div style="border: 1px solid red">hi <b>there</b></div>');
    assert.match(out, /<div style="border: 1px solid red;">hi <strong>there<\/strong><\/div>/);
});

test("a styled div around paragraphs keeps its style", () => {
    const out = pasted('<div style="border: 1px solid;"><p>x</p><p>y</p></div>');
    assert.match(out, /<div style="border: 1px solid;"><p>x<\/p><p>y<\/p><\/div>/);
});

test("a styled block pasted into a paragraph stays a block", async () => {
    const { mount, unmount, getHTML } = await import("../src/index.js");
    const textarea = document.body.appendChild(document.createElement("textarea"));
    textarea.id = "paste-styled";
    textarea.value = "<p>before after</p>";
    const { view } = mount("paste-styled");
    const { TextSelection } = await import("prosemirror-state");
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 8)));
    view.pasteHTML('<meta charset="utf-8"><div style="border: 1px solid red">box</div>', {});
    const out = getHTML("paste-styled");
    unmount("paste-styled");
    textarea.remove();
    assert.match(out, /<div style="border: 1px solid red;?">box<\/div>/);
    assert.doesNotMatch(out, /beforebox|boxafter/);
});

test("only styled blocks are reshaped", () => {
    const meta = '<meta charset="utf-8"><b style="font-weight:normal"><p>a</p><p>b</p></b>';
    assert.equal(importPastedHTML(meta), meta);
    const bold = '<p style="font-weight: bold">hello</p>';
    assert.equal(importPastedHTML(bold), bold);
});

test("a div with only an id or class is left as pasted", () => {
    const html = '<div id="message" class="note">hello</div>';
    assert.equal(importPastedHTML(html), html);
});
