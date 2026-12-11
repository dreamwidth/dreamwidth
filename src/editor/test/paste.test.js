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

test("a span's other styles are kept", () => {
    const out = pasted('<span style="text-decoration:underline">z</span>');
    assert.match(out, /<span style="text-decoration: underline;?">z<\/span>/);
});
