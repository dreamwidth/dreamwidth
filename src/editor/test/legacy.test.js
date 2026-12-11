// src/editor/test/legacy.test.js
//
// Old-editor master lists: they have to open as rich text, take a new title,
// and save without losing a link, line break or cut.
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
import { EditorState } from "prosemirror-state";
import { history, undo } from "prosemirror-history";
import { schema, importHTML, exportHTML, roundTrip } from "./helpers.js";

const { convertHtmlBlock } = await import("../src/nodeviews.js");
const { previewHTML } = await import("../src/serialize.js");

const LINKS = '<a href="http://example.com/1">One</a><br><a href="http://example.com/2">Two</a><br>';

function snippets(doc) {
    const found = [];
    doc.descendants((node) => {
        if (node.type.name == "html_block") found.push(node.textContent);
    });
    return found;
}

// Type "x" into the first title, then save.
function editTitle(html) {
    const doc = importHTML(schema, html);
    assert.deepEqual(snippets(doc), [], html);
    let at = null;
    doc.descendants((node, pos) => {
        if (at === null && node.isText && node.text.startsWith("One")) at = pos + 1;
    });
    return exportHTML(schema, EditorState.create({ doc }).tr.insertText("x", at).doc);
}

test("a title in a div or centered list can be edited, keeping everything else", () => {
    [
        '<div align="center">Titles<br><ul><li>first</li></ul><br>' + LINKS + "</div>",
        "<center><font color=\"red\">Titles</font><br><hr>" + LINKS + "</center>",
        "<div>" + LINKS + "<p>The end</p></div>",
        "<table><tbody><tr><td>" + LINKS + "<ul><li>more</li></ul></td></tr></tbody></table>",
    ].forEach((html) => {
        const saved = editTitle(html);
        assert.equal(saved, roundTrip(html).replace(">One<", ">Oxne<"));
        assert.equal(roundTrip(saved), saved, "reopens the same");
        assert.equal((saved.match(/<br>/g) || []).length, (html.match(/<br>/g) || []).length);
        assert.equal((saved.match(/<p[ >]/g) || []).length, (html.match(/<p[ >]/g) || []).length);
    });
});

test("formatting around a block moves onto it, under its own", () => {
    const saved = editTitle(
        '<font color="red" size="2"><div style="color: blue;">' + LINKS + "</div></font>"
    );
    assert.match(saved, /<div style="font-size: small; color: blue;">/);
    assert.doesNotMatch(saved, /<font/);
});

test("formatting around several blocks is written once, however long the list", () => {
    const items = "<p>b</p>".repeat(50);
    [
        "<b><p>One</p>" + items + "</b>",
        '<font face="Georgia"><p>One</p><br>' + items + "</font>",
        '<i><cut text="More"><p>One</p>' + items + "</cut></i>",
    ].forEach((html) => {
        const saved = editTitle(html);
        assert.equal((saved.match(/style=/g) || []).length, 1, html);
        assert.equal(roundTrip(saved), saved, "reopens the same");
    });
});

test("formatting that can't move without changing the look stays literal", () => {
    [
        '<span style="font-size: 150%;"><p style="font-size: 2em;">a</p></span>',
        '<font color="red"><h2>a</h2></font>',
        '<span style="background-color: red;"><p>a</p></span>',
        // White to <font>, but nothing as CSS.
        '<font color="FFFFFF"><p>a</p><p>b</p></font>',
        '<font color="FFFFFF"><p>a</p></font>',
        // A <div> in its place would break the line after "x".
        "x<b>y<p>a</p><p>b</p></b>",
        // One <div> couldn't be edited here, and a style per block adds up.
        "<blockquote><b>t<br><p>a</p><p>b</p></b></blockquote>",
        '<font color="red"><div style="white-space: pre-wrap;">a\n  b</div></font>',
        '<div>a <div style="display: inline;">b</div> c</div>',
        '<div>a <div class="display_none">b</div> c</div>',
        "<div>a<br><ul><li>b<ul><li>c</li></ul>d</li></ul></div>",
        '<font color="red"><div style="color: inherit;">a</div></font>',
        '<font color="red"><p>a<img src="http://example.com/a.png"></p></font>',
        '<div>a<br><ul><li><img src="http://example.com/a.png"></li></ul></div>',
        '<table><tbody><tr><td>a<p><img src="http://example.com/a.png"></p></td></tr></tbody></table>',
    ].forEach((html) => assert.equal(snippets(importHTML(schema, html)).length, 1, html));
});

// Run the HTML block's conversion on a live state, as the button does.
function convert(html) {
    let state = EditorState.create({ doc: importHTML(schema, html), plugins: [history()] });
    const view = {
        get state() {
            return state;
        },
        dispatch: (tr) => (state = state.apply(tr)),
    };
    assert.equal(state.doc.firstChild.type.name, "html_block", html);
    convertHtmlBlock(view, 0);
    return view;
}

test("converting a snippet keeps its text and links, and can be undone", () => {
    const source =
        "<table><caption>My list</caption><thead><tr><th>Head</th></tr></thead>" +
        '<tbody><tr><td><a href="/all"><div>Boxed</div><div><img src="/c.png"></div></a>' +
        LINKS +
        "</td></tr></tbody></table>";
    const view = convert(source);
    assert.deepEqual(snippets(view.state.doc), []);
    const saved = exportHTML(schema, view.state.doc);
    ["My list", "Head", "Boxed", "One", "Two"].forEach((text) => assert.match(saved, RegExp(text)));
    assert.equal((saved.match(/href="\/all"/g) || []).length, 2);
    assert.match(saved, /<a href="\/all"><img src="\/c\.png"/);
    assert.match(saved, /href="http:\/\/example\.com\/2"/);

    undo(view.state, view.dispatch);
    assert.equal(view.state.doc.firstChild.type.name, "html_block");
});

test("converting keeps a named anchor with nothing to see", () => {
    [
        '<a name="top" href="#top"> </a>',
        '<a name="top"> </a>',
        '<a name="top" href="#top"><b> </b></a>',
    ].forEach((anchor) => {
        const view = convert("<table><caption>c</caption><tr><td>" + anchor + "a</td></tr></table>");
        assert.ok(exportHTML(schema, view.state.doc).includes(anchor), anchor);
    });
});

test("a blank anchor in a line of loose text stays in that line", () => {
    const html = 'left<a name="top" href="#top"> </a>right';
    assert.equal(roundTrip(html), "<p>" + html + "</p>");
});

test("converting a table inside a link links the text in its cells", () => {
    const view = convert('<a href="/all"><table><tbody><tr><td>One</td></tr></tbody></table></a>');
    assert.deepEqual(snippets(view.state.doc), []);
    assert.match(exportHTML(schema, view.state.doc), /<td><a href="\/all">One<\/a><\/td>/);
});

test("converting leaves embeds, and tables hiding rows behind a cut, as snippets", () => {
    const embed = '<iframe src="https://example.com/v"></iframe>';
    const view = convert('<div><span class="x">a</span><p>b</p>' + embed + "</div>");
    assert.deepEqual(snippets(view.state.doc), [embed]);

    const hidden = "<table><cut><tr><td>secret</td></tr></cut></table>";
    assert.deepEqual(snippets(convert(hidden).state.doc), [hidden]);
});

test("a snippet's preview carries no URL, style or handler", () => {
    const picture = previewHTML(
        '<div style="background: url(/a)" onclick="x()"><a href="javascript:x()">Title</a>' +
            '<img src="/b" onerror="x()" alt="pic"><iframe src="/c"></iframe>' +
            "<script>x()</script><user name=someone> after</div>"
    );
    const box = document.createElement("div");
    box.appendChild(picture);
    assert.equal(box.querySelectorAll("img, iframe, script, a").length, 0);
    box.querySelectorAll("*").forEach((el) =>
        Array.from(el.attributes).forEach((a) => assert.equal(a.name, "class"))
    );
    assert.match(box.textContent, /Title.*pic.*someone after/);
    // Nothing to show but an embed: the source is more use.
    assert.equal(previewHTML('<iframe src="/c"></iframe>'), null);
});
