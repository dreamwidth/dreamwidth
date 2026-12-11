// src/codemirror/test/code.test.js
//
// What the S2 and custom CSS editors replace when they complete, and where the
// CSS or markup inside S2 triple quotes ends.
//
// Authors:
//     Mark Smith <mark@dreamwidth.org>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself.  For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

import assert from "node:assert/strict";
import test from "node:test";

import { tokenAt } from "../src/code.js";
import { hint, parser as css } from "../src/css.js";
import { parser as s2 } from "../src/s2.js";

// The text, with | for the cursor.
function at(parser, source) {
    const before = source.slice(0, source.indexOf("|")).split("\n");
    const lines = source.replace("|", "").split("\n");
    const cursor = { line: before.length - 1, ch: before[before.length - 1].length };
    const token = tokenAt(parser, lines, cursor.line, cursor.ch);
    return { cursor, token, getCursor: () => cursor, getTokenAt: () => token };
}

// A completion replaces the token, so it must be all of it: stopping at the
// cursor would leave the rest of the old word behind the new one.
test("the token at the cursor is the whole token", () => {
    const { token } = at(s2, "var string x;\nprint $fo|obar;");
    assert.equal(token.string, "foobar");
    assert.equal(token.type, "variable-2");
});

test("CSS offers properties, values and pseudo-classes by where the cursor is", () => {
    assert.deepEqual(hint(at(css, "a { background-col|")).list, ["background-color"]);
    assert.ok(hint(at(css, "a { color: re|")).list.includes("red"));
    assert.deepEqual(hint(at(css, "a:ho|")).list, ["hover"]);
    assert.deepEqual(hint(at(css, "a { color: red !imp|")).list, ["!important"]);
});

test("triple quotes close even where the CSS or markup inside would swallow them", () => {
    for (const source of ['""" a {} /* open """;\nvar int |n;', '"""<!-- open """;\nvar int |n;']) {
        assert.equal(at(s2, source).token.state.mode, null, source);
    }
    assert.equal(at(s2, '""" a {\n colo|r').token.state.mode, "css");
    assert.equal(at(s2, '"""<p cla|ss').token.state.mode, "xml");
});
