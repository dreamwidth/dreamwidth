// src/editor/test/cuts.test.js
//
// Cut tags that start or end partway through a paragraph: loading them
// without letting hidden text out, saving them back as they were written,
// and making and unmaking them in the editor.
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
import { EditorState, TextSelection } from "prosemirror-state";
import { schema, importHTML, exportHTML, roundTrip } from "./helpers.js";
import { insertCut, unjoinCut, cutJoins } from "../src/commands.js";

// What's behind each cut in a document, as text.
function hidden(doc) {
    const out = [];
    doc.descendants((node) => {
        if (node.type.name == "cut") out.push(node.textContent);
        return true;
    });
    return out;
}

// Compared as exact text: these shapes aren't trees, so they can't be
// normalized by parsing them.
test("cuts starting or ending partway through a paragraph save as written", () => {
    [
        '<p>Visible, and then <cut text="More">hidden.</cut></p>',
        '<p>Visible <cut text="More">hidden</cut> visible again.</p>',
        '<p><cut text="More">hidden</cut> visible.</p>',
        '<p>Visible, and then <cut text="More">hidden.</p><p>Also hidden.</p></cut>',
        '<p>a <cut text="x">b</p><p>c</cut> d</p>',
        '<p>a <cut text="1">b <cut text="2">c</cut> d</cut> e</p>',
        '<p>a <cut text="x>y">b</cut></p>',
    ].forEach((html) => assert.equal(roundTrip(html), html));
});

test("hidden paragraphs after a cut's first paragraph stay hidden", () => {
    // A browser would end this cut at the first </p>.
    const doc = importHTML(
        schema,
        '<p>Visible <cut text="More">hidden one.</p><p>hidden two.</p></cut><p>Shown.</p>'
    );
    assert.deepEqual(hidden(doc), ["hidden one.hidden two."]);
    assert.equal(doc.lastChild.textContent, "Shown.");
});

test("a cut in loose text joins the text around it", () => {
    const html =
        'Visible, then <cut text="More">hidden.<br><br>Hidden too.</cut><br><br>Visible again.';
    const doc = importHTML(schema, html);
    assert.deepEqual(hidden(doc), ["hidden.Hidden too."]);
    assert.equal(
        exportHTML(schema, doc),
        '<p>Visible, then <cut text="More">hidden.<br><br>Hidden too.</cut><br><br>Visible again.</p>'
    );
});

test("a cut with no closing tag hides the rest, and a stray closing tag is dropped", () => {
    assert.deepEqual(hidden(importHTML(schema, "<p>a <cut>b</p><p>c</p>")), ["bc"]);
    assert.equal(hidden(importHTML(schema, "<p>a </cut> b</p>")).length, 0);
});

test("cut tags in comments and raw text are left alone", () => {
    const html = "<pre>&lt;cut&gt;</pre><textarea><cut>x</cut></textarea>";
    assert.equal(hidden(importHTML(schema, html)).length, 0);
});

function stateAt(html, text, length) {
    const state = EditorState.create({ doc: importHTML(schema, html), plugins: [cutJoins(schema)] });
    let at = null;
    state.doc.descendants((node, pos) => {
        if (at == null && node.isText && node.text.indexOf(text) >= 0) at = pos + node.text.indexOf(text);
    });
    return state.apply(state.tr.setSelection(TextSelection.create(state.doc, at, at + (length || 0))));
}

function run(state, command) {
    let next = state;
    assert.ok(command(state, (tr) => (next = next.applyTransaction(tr).state)), "command applies");
    return next;
}

test("the Cut button starts a cut where the cursor is", () => {
    const state = run(stateAt("<p>Visible part. Hidden part.</p>", "Hidden"), insertCut(schema));
    assert.equal(exportHTML(schema, state.doc), "<p>Visible part. <cut>Hidden part.</cut></p>");
    assert.deepEqual(hidden(state.doc), ["Hidden part."]);
});

test("the Cut button hides just the selected words of a paragraph", () => {
    const state = run(stateAt("<p>Before secret after.</p>", "secret", 6), insertCut(schema));
    assert.equal(exportHTML(schema, state.doc), "<p>Before <cut>secret</cut> after.</p>");
});

test("the Cut button wraps whole blocks from the start of a paragraph", () => {
    const state = run(stateAt("<p>All of this.</p>", "All"), insertCut(schema));
    assert.equal(exportHTML(schema, state.doc), "<cut><p>All of this.</p></cut>");
});

test("Backspace at the start of a joined cut separates it", () => {
    // At the start of the hidden text: it no longer continues "Shown".
    let state = run(stateAt('<p>Shown <cut text="x">secret</cut> rest</p>', "secret"), unjoinCut(schema));
    assert.equal(exportHTML(schema, state.doc), '<p>Shown</p>\n\n<p><cut text="x">secret</cut> rest</p>');
    // At the start of the text after it: that becomes its own paragraph.
    state = run(stateAt('<p>Shown <cut text="x">secret</cut> rest</p>', "rest"), unjoinCut(schema));
    assert.equal(exportHTML(schema, state.doc), '<p>Shown <cut text="x">secret</cut></p>\n\n<p>rest</p>');
});

test("a cut whose paragraph is changed stops being joined to it", () => {
    const state = stateAt('<p>first</p><p>visible <cut text="x">secret</cut></p>', "visible");
    const $at = state.selection.$from;
    const next = state.applyTransaction(
        state.tr.setBlockType($at.before(), $at.after(), schema.nodes.heading, { level: 2 })
    ).state;
    assert.equal(next.doc.child(2).attrs.lead, false);
    assert.match(exportHTML(schema, next.doc), /<h2>visible<\/h2>\s*<cut text="x"><p>secret<\/p><\/cut>/);
});

test("several cuts in an entry each save in their own place", () => {
    [
        "<p>a <cut>x</cut></p><p><cut>z</cut> w</p>",
        "<cut><p>x</p></cut><p>y</p><p><cut>z</cut> w</p>",
        '<p class="z">a <cut>b</cut> c</p>',
        "<p>a <cut>b</cut>&nbsp;</p>",
    ].forEach((html) => assert.equal(roundTrip(html).replace(/\n/g, ""), html));
});

test("cut tags written inside attribute values are only text", () => {
    [
        '<p><img src="x" title="<cut>"> a</p>',
        '<p>a <cut>b <a title="</cut>">c</a> d</cut> e</p>',
    ].forEach((html) => assert.equal(roundTrip(html), html));
});

test("a cut across list items keeps them in their kind of list", () => {
    const out = roundTrip("<ul><li>a <cut>b</li><li>c</cut> d</li></ul>");
    assert.match(out, /<cut><ul><li>b<\/li><li>c<\/li><\/ul><\/cut>/);
    assert.doesNotMatch(out, /<ol>/);
});

test("undoing the edit that dropped a cut's join brings the join back", async () => {
    const { history, undo } = await import("prosemirror-history");
    let state = EditorState.create({
        doc: importHTML(schema, '<p>Shown <cut text="x">secret</cut></p>'),
        plugins: [history(), cutJoins(schema)],
    });
    // Delete the visible paragraph the cut is joined to.
    state = state.applyTransaction(state.tr.delete(0, state.doc.child(0).nodeSize)).state;
    assert.equal(state.doc.child(0).attrs.lead, false);
    undo(state, (tr) => (state = state.applyTransaction(tr).state));
    assert.equal(exportHTML(schema, state.doc), '<p>Shown <cut text="x">secret</cut></p>');
});

test("a cut around table rows, or across cells, keeps the table as written", () => {
    // A browser would move these cuts out in front of the table, leaving the
    // rows and cells they hide out in the open.
    [
        '<table><tbody><tr><td>shown</td></tr><cut text="x"><tr><td>secret</td></tr></cut></tbody></table>',
        "<table><tr><td>a <cut>b</td><td>secret</cut></td></tr></table>",
    ].forEach((html) => {
        const doc = importHTML(schema, html);
        assert.equal(doc.firstChild.type.name, "html_block");
        assert.equal(exportHTML(schema, doc), html);
    });
    // Only that table: one inside a cell of an editable table stays inside it.
    const nested = "<table><tr><td><table><cut><tr><td>in</td></tr></cut></table></td></tr></table>";
    assert.equal(importHTML(schema, nested).firstChild.type.name, "table");
    assert.match(roundTrip(nested), /<table><cut><tr><td>in<\/td><\/tr><\/cut><\/table>/);
});

test("a cut with an attribute name the DOM won't take loads without it", () => {
    const doc = importHTML(schema, '<cut a"b="1" text="x"><p>secret</p></cut><p>shown</p>');
    assert.deepEqual(hidden(doc), ["secret"]);
    assert.equal(exportHTML(schema, doc), '<cut text="x"><p>secret</p></cut>\n\n<p>shown</p>');
});

// A cut across paragraphs, behind source that is easy to misread, and how it is
// saved when nothing is in the way.
const ACROSS = "<p>a <cut>hidden</p><p>more</cut></p>";
const SAVED = "<p>a <cut>hidden</p><p>more</p></cut>";

test("what a cut hides stays hidden after a comment closed with --!>", () => {
    // the later comment is what made the whole stretch look like one
    const doc = importHTML(schema, "<!-- n --!>" + ACROSS + "<!-- m -->");
    assert.deepEqual(hidden(doc), ["hiddenmore"]);
    assert.equal(exportHTML(schema, doc), SAVED);

    const table = "<table><cut><tr><td>secret</td></tr></cut></table>";
    assert.equal(roundTrip("<!-- n --!>" + table + "<!-- m -->"), table);
});

test("what a cut hides stays hidden after </xmp/>", () => {
    // a later </xmp> is what made the whole stretch look like raw text
    const doc = importHTML(schema, "<xmp>x</xmp/>" + ACROSS + "<xmp>y</xmp>");
    assert.deepEqual(hidden(doc), ["hiddenmore"]);
    assert.equal(exportHTML(schema, doc), `<xmp>x</xmp>\n\n${SAVED}\n\n<xmp>y</xmp>`);
});

test("a cut tag inside an attribute's value is not a cut", () => {
    const html = '<textarea title="</textarea><cut>">s</textarea>';
    assert.equal(roundTrip(html), html);
});

test("a cut doesn't repeat the attributes of the paragraph it starts in", () => {
    const titled = (html) => html.replace("<p>", '<p title="x">');
    const doc = importHTML(schema, titled(ACROSS));
    // hidden just as it is when the paragraph has no title
    assert.ok(doc.child(1).eq(importHTML(schema, ACROSS).child(1)));
    assert.equal(exportHTML(schema, doc), titled(SAVED));
    assert.equal(roundTrip(titled(SAVED)), titled(SAVED));
    assert.equal(roundTrip(titled("<p>a <cut>hidden</p></cut>")), titled("<p>a <cut>hidden</cut></p>"));
});

test("a cut doesn't repeat the attributes of the paragraph it ends in", () => {
    for (const html of [
        '<p>a <cut>hidden</p><p title="y">more</cut> rest</p>',
        '<p title="x">a <cut>hidden</p><p title="a>b">more</cut> rest</p>',
    ])
        assert.equal(roundTrip(html), html);
});
