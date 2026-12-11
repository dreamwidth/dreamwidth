// src/codemirror/test/highlight.test.js
//
// What gets colored in entry HTML.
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
import { highlightTree } from "@lezer/highlight";

import { highlighter } from "../src/common.js";
import { language } from "../src/html.js";

// [ kind, source text ] for each colored run, adjacent runs of a kind joined.
function colored(source) {
    const runs = [];
    highlightTree(language.parser.parse(source), highlighter, (from, to, classes) => {
        const kind = classes.replace("dw-tok-", "");
        const last = runs[runs.length - 1];
        if (last && last.kind === kind && last.to === from) last.to = to;
        else runs.push({ kind, from, to });
    });
    return runs.map((run) => [run.kind, source.slice(run.from, run.to)]);
}

const of = (source, kind) => colored(source).filter((run) => run[0] === kind).map((run) => run[1]);

test("tags, attributes and values, including Dreamwidth's own tags", () => {
    const source =
        '<p class="a">x</p><cut text=\'Read more\'><lj user="news"> <user name=staff site=dreamwidth.org></cut>';
    assert.deepEqual(of(source, "tag"), ["<p", ">", "</p><cut", "><lj", ">", "<user", "></cut>"]);
    assert.deepEqual(of(source, "attr"), ["class", "text", "user", "name", "site"]);
    assert.deepEqual(of(source, "value"), ['"a"', "'Read more'", '"news"', "staff", "dreamwidth.org"]);
});

test("a literal angle bracket in prose is not a tag", () => {
    assert.deepEqual(colored("I <3 this, and a < b, and 1 > 0"), []);
    assert.deepEqual(of("I <3 <b>this</b>", "tag"), ["<b>", "</b>"]);
});

test("attributes and comments that span lines", () => {
    assert.deepEqual(of('<img alt="two\nlines > here"\nsrc="x">', "value"), [
        '"two\nlines > here"',
        '"x"',
    ]);
    assert.deepEqual(colored("<!-- one\n<b>two</b>\n-->plain"), [
        ["comment", "<!-- one\n<b>two</b>\n-->"],
    ]);
});

test("inline CSS and JavaScript are colored as HTML attribute values", () => {
    const source = '<p style="color: red" onclick="return false">ordinary text</p>';
    assert.deepEqual(of(source, "value"), ['"color: red"', '"return false"']);
});
