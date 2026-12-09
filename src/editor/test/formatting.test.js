// src/editor/test/formatting.test.js
//
// Tables, alignment, indent, and text color/size: old entries' markup for
// these loads as editable content without changing what it renders as, and
// the toolbar commands write markup the cleaner keeps.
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
import { history, undo } from "prosemirror-history";
import { wrapInList } from "prosemirror-schema-list";
import { AllSelection, EditorState, NodeSelection, TextSelection } from "prosemirror-state";
import { addRowAfter, mergeCells, CellSelection } from "prosemirror-tables";
import { DOMParser as PMDOMParser } from "prosemirror-model";
import { schema, importHTML, exportHTML, roundTrip, normalized } from "./helpers.js";
import { appendTrailingParagraph, trailingNode } from "../src/trailingnode.js";
import {
    setAlignment,
    listSelectedLines,
    indent,
    outdent,
    setTextStyle,
    setTextStyles,
    insertTable,
    blockAlignment,
    exitCodeOnBlankLine,
} from "../src/commands.js";

function assertSurvives(html, message) {
    assert.equal(normalized(roundTrip(html)), normalized(html), message);
}

function stateFor(html) {
    return EditorState.create({ doc: importHTML(schema, html) });
}

function run(state, command) {
    let next = state;
    const applied = command(state, (tr) => {
        next = state.apply(tr);
    });
    assert.ok(applied, "command applies");
    return next;
}

function html(state) {
    return normalized(exportHTML(schema, state.doc));
}

// Select the text of the first occurrence of `text`.
function select(state, text) {
    let found = null;
    state.doc.descendants((node, pos) => {
        if (found == null && node.isText && node.text.indexOf(text) >= 0)
            found = pos + node.text.indexOf(text);
    });
    assert.ok(found != null, "found " + text);
    return state.apply(
        state.tr.setSelection(TextSelection.create(state.doc, found, found + text.length)),
    );
}

test("a plain table loads as an editable table and comes back the same", () => {
    const doc = importHTML(schema, "<table><tbody><tr><td>a</td><td>b</td></tr></tbody></table>");
    assert.equal(doc.firstChild.type.name, "table");
    assertSurvives(
        '<table border="1" cellpadding="4" style="width: 50%;"><tbody>' +
            '<tr class="r"><th>h1</th><th colspan="2" bgcolor="#eee">h2</th></tr>' +
            '<tr><td rowspan="2" valign="top">a <strong>b</strong></td><td>c</td><td>d</td></tr>' +
            "<tr><td>e</td><td><p>one</p><p>two</p></td></tr>" +
            "</tbody></table>",
    );
});

test("tables the editor can't hold exactly stay as HTML blocks", () => {
    [
        "<table><caption>c</caption><tr><td>x</td></tr></table>",
        "<table><thead><tr><th>h</th></tr></thead><tbody><tr><td>x</td></tr></tbody></table>",
        "<table><colgroup><col></colgroup><tr><td>x</td></tr></table>",
        // ragged rows, overlapping spans, a span past the end
        "<table><tr><td>a</td><td>b</td></tr><tr><td>c</td></tr></table>",
        '<table><tr><td rowspan="2">a</td><td>b</td></tr><tr><td colspan="2">c</td></tr></table>',
        '<table><tr><td rowspan="3">a</td></tr><tr></tr></table>',
        // a cell mixing running text and blocks
        "<table><tr><td>text<p>para</p></td></tr></table>",
    ].forEach((table) => {
        const doc = importHTML(schema, table);
        assert.equal(doc.firstChild.type.name, "html_block", table);
        assert.equal(normalized(exportHTML(schema, doc)), normalized(doc.firstChild.textContent));
    });
});

test("tables nest, and user tags in cells stay user tags", () => {
    assertSurvives(
        "<table><tbody><tr><td><table><tbody><tr><td>in</td></tr></tbody></table></td></tr></tbody></table>",
    );
    assert.match(
        roundTrip('<table><tr><td><user name="carol"> hi</td></tr></table>'),
        /<td><user name="carol"> hi<\/td>/,
    );
});

test("rows added to a table come out as plain cells", () => {
    let state = stateFor("<table><tr><td>a</td><td>b</td></tr></table>");
    state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, 4)));
    state = run(state, addRowAfter);
    assert.equal(
        html(state),
        normalized(
            "<table><tbody><tr><td>a</td><td>b</td></tr><tr><td></td><td></td></tr></tbody></table>",
        ),
    );
});

test("merging cells writes a colspan", () => {
    let state = stateFor("<table><tr><td>a</td><td>b</td></tr></table>");
    const cells = [];
    state.doc.descendants((node, pos) => {
        if (node.type.name == "table_cell") cells.push(pos);
    });
    state = state.apply(state.tr.setSelection(CellSelection.create(state.doc, cells[0], cells[1])));
    state = run(state, mergeCells);
    assert.equal(
        html(state),
        normalized('<table><tbody><tr><td colspan="2"><p>a</p><p>b</p></td></tr></tbody></table>'),
    );
});

test("inserting a table puts the cursor in its first cell", () => {
    let state = stateFor("<p>before</p>");
    state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, 7)));
    state = run(state, insertTable(schema, 2, 2));
    assert.equal(state.selection.$from.node(-1).type.name, "table_cell");
    assert.match(
        exportHTML(schema, state.doc),
        /<table border="1" cellpadding="4" style="border-collapse: collapse;"><tbody><tr><td><\/td><td><\/td><\/tr><tr><td><\/td><td><\/td><\/tr><\/tbody><\/table>/,
    );
});

test("alignment sets text-align and keeps the block's other styles", () => {
    let state = select(
        stateFor('<p style="border: 1px solid red;" align="right">text</p>'),
        "text",
    );
    state = run(state, setAlignment("center"));
    assert.equal(
        html(state),
        normalized('<p style="border: 1px solid red; text-align: center;">text</p>'),
    );
    state = run(state, setAlignment("left"));
    assert.equal(html(state), normalized('<p style="border: 1px solid red;">text</p>'));
});

test("aligning a line at the cursor keeps the surrounding hard breaks and markup", () => {
    const source = '<p id="prompt" lang="en">Intro<br>Preface<br><em>Prompt</em><br>Reply<br>End</p>';
    let state = cursorAfter(
        EditorState.create({ doc: importHTML(schema, source), plugins: [history()] }),
        "Prom",
    );
    const before = state;
    state = run(state, setAlignment("center"));
    assert.equal(
        html(state),
        normalized(
            '<p id="prompt" lang="en" style="margin-bottom: 0px;">Intro<br>Preface</p>' +
            '<p lang="en" style="margin-top: 0px; margin-bottom: 0px; text-align: center;"><em>Prompt</em></p>' +
            '<p lang="en" style="margin-top: 0px;">Reply<br>End</p>',
        ),
    );
    assert.equal(state.selection.$from.parent.textContent, "Prompt");
    assert.equal(state.selection.$from.parentOffset, 4);
    state = run(state, undo);
    assert.ok(state.doc.eq(before.doc));
    assert.ok(state.selection.eq(before.selection));
});

test("alignment preserves the outside margins and closes the gaps between split lines", () => {
    const state = select(stateFor(
        '<p style="margin-top: 1em; margin-bottom: 2em;">First<br>Second<br>Third</p>',
    ), "Second");
    const result = run(state, setAlignment("center"));
    const rendered = document.createElement("div");
    rendered.innerHTML = html(result);
    const [first, middle, last] = rendered.children;
    assert.equal(first.style.marginTop, "1em");
    assert.equal(first.style.marginBottom, "0px");
    assert.equal(middle.style.marginTop, "0px");
    assert.equal(middle.style.marginBottom, "0px");
    assert.equal(last.style.marginTop, "0px");
    assert.equal(last.style.marginBottom, "2em");
});

test("alignment keeps one inline box around the lines it contains", () => {
    const source = '<p><span style="display: inline-block; border: 1px solid;">First<br>Second</span></p>';
    const state = select(stateFor(source), "Second");
    const result = run(state, setAlignment("center"));
    assert.equal(result.doc.childCount, 1);
    assert.equal(html(result), source.replace("<p>", '<p style="text-align: center;">'));
});

test("a break in an ordinary inline span separates lines for alignment and lists", () => {
    const initial = stateFor('<p><span style="display: inline;">First<br>Second<br>Third</span></p>');
    const state = select(initial, "Second");
    const centered = run(state, setAlignment("center"));
    assert.equal(centered.doc.childCount, 3);
    assert.equal(centered.doc.child(1).textContent, "Second");
    assert.equal(blockAlignment(centered), "center");
    const numbered = run(state, listSelectedLines(schema.nodes.ordered_list));
    assert.equal(numbered.doc.childCount, 3);
    assert.equal(numbered.doc.child(1).type.name, "ordered_list");
    assert.equal(numbered.doc.child(1).textContent, "Second");
});

test("aligning one line preserves a single outer border and padding", () => {
    const source = '<div id="box" style="border: 1px solid; padding: 1em;">First<br>Second<br>Third</div>';
    const initial = EditorState.create({ doc: importHTML(schema, source), plugins: [history()] });
    const state = select(initial, "Second");
    const result = run(state, setAlignment("center"));
    assert.equal(html(result), normalized(
        '<div id="box" style="border: 1px solid; padding: 1em;">' +
        '<div>First</div><div style="text-align: center;">Second</div><div>Third</div></div>',
    ));
    const restored = run(result, undo);
    assert.ok(restored.doc.eq(state.doc));
    assert.ok(restored.selection.eq(state.selection));
});

test("formatting keeps the break at the end of an inline box inside the same outer line", () => {
    const source = '<p><span style="display: inline-block;">Box<br></span>After</p>';
    const state = select(stateFor(source), "After");
    assert.equal(html(run(state, setAlignment("center"))), normalized(
        source.replace("<p>", '<p style="text-align: center;">'),
    ));
});

test("numbering an inline box leaves the lines before and after it alone", () => {
    const box = '<span style="display: inline-block;">First<br>Second</span>';
    const initial = stateFor(`<p>Before<br>${box}<br>After</p>`);
    const state = initial.apply(initial.tr.setSelection(TextSelection.create(
        initial.doc, select(initial, "First").selection.from, select(initial, "Second").selection.to,
    )));
    assert.equal(html(run(state, listSelectedLines(schema.nodes.ordered_list))),
        normalized(`<p>Before</p><ol><li>${box}</li></ol><p>After</p>`));
});

test("alignment removes a hard break carrying only bold formatting", () => {
    const state = select(stateFor("<p><strong>First<br>Second</strong></p>"), "Second");
    assert.equal(html(run(state, setAlignment("center"))), normalized(
        '<p style="margin-bottom: 0px;"><strong>First</strong></p>' +
        '<p style="margin-top: 0px; text-align: center;"><strong>Second</strong></p>',
    ));
});

test("alignment leaves the preceding text joined to its inline cut", () => {
    const state = select(stateFor("<p>Before<cut>Hidden</cut>After<br>Prompt</p>"), "Prompt");
    assert.equal(html(run(state, setAlignment("center"))), normalized(
        '<p>Before<cut>Hidden</cut>After</p><p style="margin-top: 0px; text-align: center;">Prompt</p>',
    ));
});

test("alignment removes a linked break when the link already contains the preceding text", () => {
    const state = select(stateFor('<p><a href="/example">First<br>Second</a></p>'), "Second");
    assert.equal(html(run(state, setAlignment("center"))), normalized(
        '<p style="margin-bottom: 0px;"><a href="/example">First</a></p>' +
        '<p style="margin-top: 0px; text-align: center;"><a href="/example">Second</a></p>',
    ));
});

test("comment line alignment uses blocks that need no margin styles", () => {
    const state = select(stateFor("<p>First<br>Second<br>Third</p><p>Next paragraph</p>"), "Second");
    const result = run(state, setAlignment("center", true));
    assert.equal(html(result), normalized(
        '<div>First</div><div style="text-align: center;">Second</div><p>Third</p><p>Next paragraph</p>',
    ));
});

test("centering a blank comment line preserves its break in the saved HTML", () => {
    const initial = stateFor("<p>First<br><br>Third</p>");
    const gap = select(initial, "First").selection.to + 1;
    const state = initial.apply(initial.tr.setSelection(TextSelection.create(initial.doc, gap)));
    const result = run(state, setAlignment("center", true));
    assert.equal(html(result), normalized(
        '<div>First</div><div style="text-align: center;"><br></div><p>Third</p>',
    ));
});

test("numbering a line inside a styled box wraps the entire box as one item", () => {
    for (const style of ["display: inline-block;", "float: left; width: 12em;"]) {
        const box = `<div style="${style}">One<br>Two</div>`;
        const state = select(stateFor(box), "Two");
        assert.equal(html(run(state, listSelectedLines(schema.nodes.ordered_list))),
            normalized(`<ol><li>${box}</li></ol>`));
    }
});

test("aligned div lines retain their outer margins and close the internal gaps", () => {
    const state = select(stateFor('<div style="margin: 1em 0;">First<br>Second<br>Third</div>'), "Second");
    const rendered = document.createElement("div");
    rendered.innerHTML = html(run(state, setAlignment("center")));
    const [first, middle, last] = rendered.children;
    assert.equal(first.style.marginTop, "1em");
    assert.equal(first.style.marginBottom, "0px");
    assert.equal(middle.style.marginTop, "0px");
    assert.equal(middle.style.marginBottom, "0px");
    assert.equal(last.style.marginTop, "0px");
    assert.equal(last.style.marginBottom, "1em");
});

for (const [type, tag] of [["ordered_list", "ol"], ["bullet_list", "ul"]]) {
    test(`a ${tag} list uses the selected hard-break lines and restores them with one undo`, () => {
        const source = '<p>Intro<br><strong>First</strong><br>Second<br>End<br>Postscript</p>';
        let state = EditorState.create({ doc: importHTML(schema, source), plugins: [history()] });
        const insideFirst = cursorAfter(state, "Fi").selection.from;
        const startOfEnd = select(state, "End").selection.from;
        // A backwards selection ending at the start of End excludes that line.
        state = state.apply(state.tr.setSelection(
            TextSelection.create(state.doc, startOfEnd, insideFirst),
        ));
        const before = state;
        state = run(state, listSelectedLines(schema.nodes[type]));
        assert.equal(
            html(state),
            normalized(
                `<p>Intro</p><${tag}><li><strong>First</strong></li><li>Second</li></${tag}>` +
                "<p>End<br>Postscript</p>",
            ),
        );
        assert.equal(state.selection.$anchor.parent.textContent, "Second");
        assert.equal(state.selection.$head.parentOffset, 2);
        state = run(state, undo);
        assert.ok(state.doc.eq(before.doc));
        assert.ok(state.selection.eq(before.selection));
    });
}

test("list wrapping in ordinary paragraphs matches the standard command", () => {
    let state = stateFor("<p>Intro</p><p>First</p><p>Second</p><p>End</p>");
    state = state.apply(state.tr.setSelection(TextSelection.create(
        state.doc,
        select(state, "First").selection.from,
        select(state, "Second").selection.to,
    )));
    const listType = schema.nodes.ordered_list;
    const localized = run(state, listSelectedLines(listType));
    const standard = run(state, wrapInList(listType));
    assert.ok(localized.doc.eq(standard.doc));
    assert.ok(localized.selection.eq(standard.selection));
});

for (const [format, command, expected] of [
    [
        "numbering",
        listSelectedLines(schema.nodes.ordered_list),
        "<p>Preface</p><ol><li><strong>First</strong></li><li>Second</li>" +
            "<li><em>Third</em></li><li>Fourth</li></ol><p>Closing</p>",
    ],
    [
        "centering",
        setAlignment("center"),
        '<p style="margin-bottom: 0px;">Preface</p><p style="margin-top: 0px; text-align: center;"><strong>First</strong><br>Second</p>' +
            '<p style="margin-bottom: 0px; text-align: center;"><em>Third</em><br>Fourth</p><p style="margin-top: 0px;">Closing</p>',
    ],
]) {
    test(`${format} across two paragraphs affects only the selected lines`, () => {
        const source = "<p>Preface<br><strong>First</strong><br>Second</p>" +
            "<p><em>Third</em><br>Fourth<br>Closing</p>";
        let state = EditorState.create({ doc: importHTML(schema, source), plugins: [history()] });
        state = state.apply(state.tr.setSelection(TextSelection.create(
            state.doc,
            cursorAfter(state, "Fi").selection.from,
            cursorAfter(state, "Fou").selection.from,
        )));
        const formatted = run(state, command);
        assert.equal(html(formatted), normalized(expected));
        const restored = run(formatted, undo);
        assert.ok(restored.doc.eq(state.doc));
        assert.ok(restored.selection.eq(state.selection));
    });
}

test("a selection ending at the start of the next paragraph leaves that paragraph alone", () => {
    const source = "<p>Intro<br>Chosen</p><p>Next<br>Also next</p>";
    let state = EditorState.create({ doc: importHTML(schema, source), plugins: [history()] });
    state = state.apply(state.tr.setSelection(TextSelection.create(
        state.doc,
        select(state, "Chosen").selection.from,
        select(state, "Next").selection.from,
    )));
    for (const [command, expected] of [
        [listSelectedLines(schema.nodes.ordered_list), "<p>Intro</p><ol><li>Chosen</li></ol>"],
        [setAlignment("center"), '<p style="margin-bottom: 0px;">Intro</p>' +
            '<p style="margin-top: 0px; text-align: center;">Chosen</p>'],
    ]) {
        const result = run(state, command);
        assert.equal(html(result), normalized(expected + "<p>Next<br>Also next</p>"));
        const restored = run(result, undo);
        assert.ok(restored.doc.eq(state.doc));
        assert.ok(restored.selection.eq(state.selection));
    }
});

test("a selection ending at the start of a heading leaves the heading alone", () => {
    let state = stateFor("<p>Intro<br>Chosen</p><h2>Heading</h2>");
    state = state.apply(state.tr.setSelection(TextSelection.create(
        state.doc,
        select(state, "Chosen").selection.from,
        select(state, "Heading").selection.from,
    )));
    for (const [command, expected] of [
        [listSelectedLines(schema.nodes.ordered_list), "<p>Intro</p><ol><li>Chosen</li></ol>"],
        [setAlignment("center"), '<p style="margin-bottom: 0px;">Intro</p>' +
            '<p style="margin-top: 0px; text-align: center;">Chosen</p>'],
    ]) {
        const result = run(state, command);
        assert.equal(html(result), normalized(expected + "<h2>Heading</h2>"));
    }
});

test("formatting a line in a modeled HTML text block preserves its tag and attributes", () => {
    const source = '<section id="prompt" class="legacy">Intro<br><em>Chosen</em><br>End</section>';
    const state = select(
        EditorState.create({ doc: importHTML(schema, source), plugins: [history()] }),
        "Chosen",
    );
    assert.equal(state.doc.firstChild.type, schema.nodes.html_textblock);
    for (const [command, selected] of [
        [listSelectedLines(schema.nodes.ordered_list), '<ol><li><section class="legacy"><em>Chosen</em></section></li></ol>'],
        [setAlignment("center"), '<section class="legacy" style="text-align: center;"><em>Chosen</em></section>'],
    ]) {
        const result = run(state, command);
        assert.equal(html(result), normalized(
            '<section id="prompt" class="legacy">Intro</section>' + selected +
            '<section class="legacy">End</section>',
        ));
        const restored = run(result, undo);
        assert.ok(restored.doc.eq(state.doc));
        assert.ok(restored.selection.eq(state.selection));
    }
});

test("list buttons work when the selection ends just before a quote's first character", () => {
    const quote = "<blockquote><p>Quoted<br>Other</p></blockquote>";
    for (const rule of ["", "<hr>"]) {
        const source = "<p>Intro<br>Chosen</p>" + rule + quote;
        let state = EditorState.create({ doc: importHTML(schema, source), plugins: [history()] });
        state = state.apply(state.tr.setSelection(TextSelection.create(
            state.doc,
            select(state, "Chosen").selection.from,
            select(state, "Quoted").selection.from,
        )));
        for (const [type, tag] of [["ordered_list", "ol"], ["bullet_list", "ul"]]) {
            const command = listSelectedLines(schema.nodes[type]);
            assert.equal(command(state), true);
            const result = run(state, command);
            const ruleItem = rule ? "<li><hr></li>" : "";
            assert.equal(html(result), normalized(
                `<p>Intro</p><${tag}><li>Chosen</li>${ruleItem}</${tag}>` + quote,
            ));
            const restored = run(result, undo);
            assert.ok(restored.doc.eq(state.doc));
            assert.ok(restored.selection.eq(state.selection));
        }
    }
});

test("isolating a line preserves an anchor carried by the preceding hard break", () => {
    const source = '<p>First<a name="jump"><br></a>Second</p>';
    const state = select(
        EditorState.create({ doc: importHTML(schema, source), plugins: [history()] }),
        "Second",
    );
    const originalBreak = state.doc.firstChild.child(1);
    assert.equal(originalBreak.marks[0].attrs.extra.name, "jump");
    for (const [command, expected] of [
        [listSelectedLines(schema.nodes.ordered_list), '<p>First<a name="jump"><br></a></p><ol><li>Second</li></ol>'],
        [setAlignment("center"), '<p style="margin-bottom: 0px;">First<a name="jump"><br></a></p>' +
            '<p style="margin-top: 0px; text-align: center;">Second</p>'],
    ]) {
        const result = run(state, command);
        assert.ok(result.doc.firstChild.child(1).eq(originalBreak));
        assert.equal(html(result), normalized(expected));
        const restored = run(result, undo);
        assert.ok(restored.doc.eq(state.doc));
        assert.ok(restored.selection.eq(state.selection));
    }
});

test("splitting a marked line keeps its identifiers on the first piece only", () => {
    const source = '<p><a name="jump" class="anchor">First<br><em>Second</em></a><br>' +
        '<a href="/destination" id="link" title="Destination">Third<br>Fourth</a></p>';
    const initial = EditorState.create({ doc: importHTML(schema, source), plugins: [history()] });
    for (const [line, before, after] of [
        ["Second", '<p><a name="jump" class="anchor">First</a></p>',
            '<a class="anchor"><em>Second</em></a>'],
        ["Fourth", '<p><a name="jump" class="anchor">First<br><em>Second</em></a><br>' +
            '<a href="/destination" title="Destination" id="link">Third</a></p>',
            '<a href="/destination" title="Destination">Fourth</a>'],
    ]) {
        const state = select(initial, line);
        const result = run(state, setAlignment("center"));
        const rest = line == "Second"
            ? '<p style="margin-top: 0px;"><a href="/destination" title="Destination" id="link">Third<br>Fourth</a></p>'
            : "";
        const aligned = rest
            ? '<p style="margin-top: 0px; margin-bottom: 0px; text-align: center;">'
            : '<p style="margin-top: 0px; text-align: center;">';
        assert.equal(html(result), normalized(
            before.replace("<p>", '<p style="margin-bottom: 0px;">') + aligned + after + "</p>" + rest,
        ));
        assert.equal(result.doc.textBetween(result.selection.from, result.selection.to), line);
        const restored = run(result, undo);
        assert.ok(restored.doc.eq(state.doc));
        assert.ok(restored.selection.eq(state.selection));
    }
});

for (const [kind, left, remaining, closing] of [
    ["ordered spans", '<span class="outer"><span id="jump">', '<span class="outer"><span>', "</span></span>"],
    ["identical small tags", '<small id="outer"><small id="inner">', "<small><small>", "</small></small>"],
]) {
    test(`alignment and undo preserve nested wrappers for ${kind}`, () => {
        const source = `<p>${left}First<br>Second${closing}</p>`;
        let state = EditorState.create({ doc: importHTML(schema, source), plugins: [history()] });
        state = state.apply(state.tr.setSelection(TextSelection.create(
            state.doc,
            cursorAfter(state, "Se").selection.from,
            cursorAfter(state, "Seco").selection.from,
        )));
        const result = run(state, setAlignment("center"));
        assert.equal(html(result), normalized(
            `<p style="margin-bottom: 0px;">${left}First${closing}</p>` +
            `<p style="margin-top: 0px; text-align: center;">${remaining}Second${closing}</p>`,
        ));
        result.doc.check();
        const reopened = importHTML(schema, html(result));
        assert.equal(reopened.child(1).textContent, "Second", "the saved line is still editable");
        assert.equal(normalized(exportHTML(schema, reopened)), normalized(html(result)));
        assert.equal(result.doc.textBetween(result.selection.from, result.selection.to), "co");
        const restored = run(result, undo);
        assert.equal(html(restored), normalized(source));
        assert.ok(restored.doc.eq(state.doc));
        assert.ok(restored.selection.eq(state.selection));
    });
}

test("a middle line split inside identical wrappers stays editable after reopening", () => {
    const source = '<p><small id="outer"><small id="inner">One<br>Two<br>Three</small></small></p>';
    const state = select(stateFor(source), "Two");
    const saved = html(run(state, setAlignment("center")));
    const reopened = stateFor(saved);
    assert.equal(reopened.doc.child(1).textContent, "Two");
    assert.equal(reopened.doc.child(1).lastChild.type.name, "text");
    assert.equal(html(reopened), saved);

    const bothLines = state.apply(state.tr.setSelection(TextSelection.create(
        state.doc, state.selection.from, select(state, "Three").selection.to,
    )));
    const centered = html(run(bothLines, setAlignment("center")));
    const reopenedBoth = stateFor(centered);
    assert.equal(reopenedBoth.doc.child(1).textContent, "TwoThree");
    assert.equal(reopenedBoth.doc.child(1).child(1).type.name, "hard_break");
    assert.equal(html(reopenedBoth), centered);
});

test("an emphasized split line in identical wrappers stays editable after reopening", () => {
    const source = '<p><small id="outer"><small id="inner">One<br><em>Two</em></small></small></p>';
    const state = select(stateFor(source), "Two");
    const saved = html(run(state, setAlignment("center")));
    const reopened = stateFor(saved);
    const line = reopened.doc.child(1);
    assert.equal(line.textContent, "Two");
    assert.ok(line.firstChild.marks.some((mark) => mark.type == schema.marks.em));
    assert.equal(html(reopened), saved);
});

test("numbering includes a selected horizontal rule before the next paragraph", () => {
    const source = '<p>Intro<br>Chosen</p><hr class="rule"><p>Next<br>Also next</p>';
    let state = EditorState.create({ doc: importHTML(schema, source), plugins: [history()] });
    state = state.apply(state.tr.setSelection(TextSelection.create(
        state.doc,
        select(state, "Chosen").selection.from,
        select(state, "Next").selection.from,
    )));
    const result = run(state, listSelectedLines(schema.nodes.ordered_list));
    assert.equal(html(result), normalized(
        '<p>Intro</p><ol><li>Chosen</li><li><hr class="rule"></li></ol><p>Next<br>Also next</p>',
    ));
    const restored = run(result, undo);
    assert.ok(restored.doc.eq(state.doc));
    assert.ok(restored.selection.eq(state.selection));
});

test("numbering across a quote boundary requires the whole quote to be selected", () => {
    const source = "<p>Before</p><blockquote><p>First<br>Second</p></blockquote><p>After</p>";
    const state = stateFor(source);
    const command = listSelectedLines(schema.nodes.ordered_list);
    const range = (first, last) => state.apply(state.tr.setSelection(TextSelection.create(
        state.doc,
        select(state, first).selection.from,
        select(state, last).selection.to,
    )));
    for (const selection of [range("Second", "After"), range("Before", "First")]) {
        assert.equal(command(selection), false);
        assert.equal(command(selection, () => assert.fail("reformatted an unselected line")), false);
    }
    assert.equal(html(run(range("First", "After"), command)), normalized(
        "<p>Before</p><ol><li><blockquote><p>First<br>Second</p></blockquote></li><li>After</li></ol>",
    ));
});

test("list buttons keep a quote-local selection inside the quote", () => {
    const source = "<blockquote><p>Intro<br>Chosen<br>Also chosen</p></blockquote><p>Outside</p>";
    let state = EditorState.create({ doc: importHTML(schema, source), plugins: [history()] });
    state = state.apply(state.tr.setSelection(TextSelection.create(
        state.doc,
        select(state, "Chosen").selection.from,
        select(state, "Outside").selection.from,
    )));
    for (const [type, tag] of [["ordered_list", "ol"], ["bullet_list", "ul"]]) {
        const command = listSelectedLines(schema.nodes[type]);
        assert.equal(command(state), true);
        const result = run(state, command);
        assert.equal(html(result), normalized(
            `<blockquote><p>Intro</p><${tag}><li>Chosen</li><li>Also chosen</li></${tag}></blockquote>` +
            "<p>Outside</p>",
        ));
        const restored = run(result, undo);
        assert.ok(restored.doc.eq(state.doc));
        assert.ok(restored.selection.eq(state.selection));
    }
});

test("numbering a selection ending at the following paragraph stays inside the nested quote", () => {
    const source = "<blockquote><p>Intro</p><blockquote><p>First<br>Second<br>Third</p>" +
        "</blockquote></blockquote><p>Outside</p>";
    let state = EditorState.create({ doc: importHTML(schema, source), plugins: [history()] });
    state = state.apply(state.tr.setSelection(TextSelection.create(
        state.doc,
        select(state, "Second").selection.from,
        select(state, "Outside").selection.from,
    )));
    const result = run(state, listSelectedLines(schema.nodes.ordered_list));
    assert.equal(html(result), normalized(
        "<blockquote><p>Intro</p><blockquote><p>First</p><ol><li>Second</li><li>Third</li></ol>" +
        "</blockquote></blockquote><p>Outside</p>",
    ));
    const restored = run(result, undo);
    assert.ok(restored.doc.eq(state.doc));
    assert.ok(restored.selection.eq(state.selection));
});

test("numbering after Select All gives each hard-break line its own item", () => {
    let state = EditorState.create({
        doc: importHTML(schema, "<p><strong>First</strong><br>Second</p>"),
        plugins: [history()],
    });
    state = state.apply(state.tr.setSelection(new AllSelection(state.doc)));
    const formatted = run(state, listSelectedLines(schema.nodes.ordered_list));
    assert.equal(html(formatted), "<ol><li><strong>First</strong></li><li>Second</li></ol>");
    const restored = run(formatted, undo);
    assert.ok(restored.doc.eq(state.doc));
    assert.ok(restored.selection.eq(state.selection));
});

for (const [kind, lineBreak] of [
    ["plain", "<br>"],
    ["attributed", '<br id="jump">'],
    ["marked", '<a name="jump"><br></a>'],
]) {
    test(`numbering across paragraphs keeps a trailing ${kind} break in the preceding item`, () => {
        let state = EditorState.create({
            doc: importHTML(schema, `<p>First${lineBreak}</p><p>Second</p>`),
            plugins: [history()],
        });
        state = state.apply(state.tr.setSelection(TextSelection.create(
            state.doc,
            select(state, "First").selection.from,
            select(state, "Second").selection.to,
        )));
        const result = run(state, listSelectedLines(schema.nodes.ordered_list));
        assert.equal(html(result), `<ol><li>First${lineBreak}</li><li>Second</li></ol>`);
        const restored = run(result, undo);
        assert.ok(restored.doc.eq(state.doc));
        assert.ok(restored.selection.eq(state.selection));
    });
}

test("formatting before the next paragraph leaves the trailing break in place", () => {
    const doc = importHTML(schema, "<p>First<br></p><p>Next</p>");
    const initial = EditorState.create({ doc, plugins: [history()] });
    const state = initial.apply(initial.tr.setSelection(TextSelection.create(
        doc,
        select(initial, "First").selection.from,
        select(initial, "Next").selection.from,
    )));
    for (const [command, expected] of [
        [listSelectedLines(schema.nodes.ordered_list), "<ol><li>First<br></li></ol>"],
        [setAlignment("center"), '<p style="text-align: center;">First<br></p>'],
    ]) {
        const result = run(state, command);
        assert.equal(html(result), normalized(expected + "<p>Next</p>"));
        const restored = run(result, undo);
        assert.ok(restored.doc.eq(state.doc));
        assert.ok(restored.selection.eq(state.selection));
    }
});

for (const depth of [1, 2]) {
    const quote = content => "<blockquote>".repeat(depth) + content + "</blockquote>".repeat(depth);
    test(`numbering after Select All wraps the lines inside a quote-only entry at depth ${depth}`, () => {
        let state = EditorState.create({
            doc: importHTML(schema, quote("<p><strong>First</strong><br>Second</p>")),
            plugins: [history(), trailingNode()],
        });
        state = state.apply(appendTrailingParagraph(state).setMeta("addToHistory", false));
        state = state.apply(state.tr.setSelection(new AllSelection(state.doc)));
        const command = listSelectedLines(schema.nodes.ordered_list);
        const result = run(state, command);
        const mouse = state.apply(state.tr.setSelection(TextSelection.create(
            state.doc,
            select(state, "First").selection.from,
            select(state, "Second").selection.to,
        )));
        assert.ok(result.doc.eq(run(mouse, command).doc));
        assert.equal(html(result), normalized(
            quote("<ol><li><strong>First</strong></li><li>Second</li></ol>"),
        ));
        const restored = run(result, undo);
        assert.ok(restored.doc.eq(state.doc));
        assert.ok(restored.selection.eq(state.selection));
    });
}

test("numbering a quote with multiple trailing empty paragraphs skips blank items", () => {
    const initial = stateFor("<blockquote><p>First<br>Second</p></blockquote><p><br></p><p><br></p>");
    const state = initial.apply(initial.tr.setSelection(new AllSelection(initial.doc)));
    assert.equal(html(run(state, listSelectedLines(schema.nodes.ordered_list))), normalized(
        "<blockquote><ol><li>First</li><li>Second</li></ol></blockquote>",
    ));
});

test("numbering after Select All skips the empty line after a trailing hard break", () => {
    let state = EditorState.create({
        doc: importHTML(schema, "<p>First<br>Second<br></p>"),
        plugins: [history()],
    });
    state = state.apply(state.tr.setSelection(new AllSelection(state.doc)));
    const command = listSelectedLines(schema.nodes.ordered_list);
    const result = run(state, command);
    let mouse = state.apply(state.tr.setSelection(TextSelection.create(
        state.doc,
        select(state, "First").selection.from,
        select(state, "Second").selection.to,
    )));
    mouse = run(mouse, command);
    assert.ok(result.doc.eq(mouse.doc));
    assert.equal(result.doc.firstChild.childCount, 2);
    const restored = run(result, undo);
    assert.ok(restored.doc.eq(state.doc));
    assert.ok(restored.selection.eq(state.selection));
});

for (const [kind, content] of [
    ["hard breaks", "<p>First<br>Second</p>"],
    ["paragraphs", "<p>First</p><p>Second</p>"],
]) {
    test(`numbering after Select All keeps introductory and nested ${kind} at their quote levels`, () => {
        const source = `<blockquote><p>Intro</p><blockquote>${content}</blockquote></blockquote>`;
        let state = EditorState.create({ doc: importHTML(schema, source), plugins: [history(), trailingNode()] });
        state = state.apply(appendTrailingParagraph(state).setMeta("addToHistory", false));
        state = state.apply(state.tr.setSelection(new AllSelection(state.doc)));
        const result = run(state, listSelectedLines(schema.nodes.ordered_list));
        assert.equal(html(result), normalized(
            "<blockquote><ol><li>Intro</li></ol><blockquote><ol><li>First</li><li>Second</li></ol>" +
            "</blockquote></blockquote>",
        ));
        const restored = run(result, undo);
        assert.ok(restored.doc.eq(state.doc));
        assert.ok(restored.selection.eq(state.selection));
    });
}

test("numbering after Select All stays inside sibling quotes", () => {
    const source = "<blockquote><p>First<br>Second</p></blockquote>" +
        "<blockquote><p>Third<br>Fourth</p></blockquote>";
    let state = EditorState.create({ doc: importHTML(schema, source), plugins: [history(), trailingNode()] });
    state = state.apply(appendTrailingParagraph(state).setMeta("addToHistory", false));
    state = state.apply(state.tr.setSelection(new AllSelection(state.doc)));
    const result = run(state, listSelectedLines(schema.nodes.ordered_list));
    assert.equal(html(result), normalized(
        "<blockquote><ol><li>First</li><li>Second</li></ol></blockquote>" +
        "<blockquote><ol><li>Third</li><li>Fourth</li></ol></blockquote>",
    ));
    const restored = run(result, undo);
    assert.ok(restored.doc.eq(state.doc));
    assert.ok(restored.selection.eq(state.selection));
});

test("numbering after Select All includes a blank line between consecutive breaks", () => {
    const initial = stateFor("<p>First<br><br></p>");
    const state = initial.apply(initial.tr.setSelection(new AllSelection(initial.doc)));
    const result = run(state, listSelectedLines(schema.nodes.ordered_list));
    assert.equal(html(result), normalized("<ol><li>First</li><li><br></li></ol>"));
});

test("list wrapping is available on the second hard-break line of the first list item", () => {
    const source = "<ul><li>First<br><strong>Second</strong></li><li>Third</li></ul>";
    let state = EditorState.create({ doc: importHTML(schema, source), plugins: [history()] });
    state = select(state, "Second");
    for (const [type, tag] of [["ordered_list", "ol"], ["bullet_list", "ul"]]) {
        const command = listSelectedLines(schema.nodes[type]);
        assert.equal(command(state), true);
        const result = run(state, command);
        assert.equal(html(result), normalized(
            `<ul><li>First<${tag}><li><strong>Second</strong></li></${tag}></li><li>Third</li></ul>`,
        ));
        const restored = run(result, undo);
        assert.ok(restored.doc.eq(state.doc));
        assert.ok(restored.selection.eq(state.selection));
    }
});

test("a nested list keeps unselected hard-break lines in their original item", () => {
    const source = "<ol><li>First<br>Other</li><li>Second<br>Third<br>End</li></ol>";
    let state = select(stateFor(source), "First");
    const command = listSelectedLines(schema.nodes.ordered_list);
    assert.equal(command(state), false, "cannot nest the first list item");

    state = state.apply(state.tr.setSelection(TextSelection.create(
        state.doc,
        select(state, "Second").selection.from,
        select(state, "Third").selection.to,
    )));
    state = run(state, command);
    assert.equal(
        html(state),
        "<ol><li>First<br>Other</li><li><ol><li>Second</li><li>Third</li></ol><p>End</p></li></ol>",
    );
});

test("indent steps the left margin, and outdent takes it back off", () => {
    let state = select(stateFor("<p>text</p>"), "text");
    state = run(state, indent(schema));
    state = run(state, indent(schema));
    assert.equal(html(state), normalized('<p style="margin-left: 80px;">text</p>'));
    state = run(state, outdent(schema));
    state = run(state, outdent(schema));
    assert.equal(html(state), normalized("<p>text</p>"));
});

test("indent in a list nests the item instead", () => {
    let state = select(stateFor("<ul><li>a</li><li>b</li></ul>"), "b");
    state = run(state, indent(schema));
    assert.equal(html(state), normalized("<ul><li>a<ul><li>b</li></ul></li></ul>"));
});

test("a color/size span loads as editable text style; other spans stay generic", () => {
    const doc = importHTML(schema, '<p><span style="color: #ff0000; font-size: 20px">x</span></p>');
    assert.equal(doc.firstChild.firstChild.marks[0].type.name, "text_style");
    assert.deepEqual(
        { ...doc.firstChild.firstChild.marks[0].attrs },
        {
            color: "#ff0000",
            background: null,
            fontSize: "20px",
        },
    );
    [
        '<p><span style="color: red; border: 1px solid;">x</span></p>',
        '<p><span class="c" style="color: red;">x</span></p>',
    ].forEach((source) => {
        assert.equal(
            importHTML(schema, source).firstChild.firstChild.marks[0].type.name,
            "html_mark",
        );
    });
});

test("a color span keeps its place relative to links and other marks", () => {
    // Color inside a link shows; outside it, the link's own color wins. Both
    // must come back the way they were.
    assertSurvives('<p><a href="/x"><span style="color: blue;">in</span></a></p>');
    assertSurvives('<p><span style="color: blue;"><a href="/x">out</a></span></p>');
    assertSurvives('<p><strong><span style="font-size: 20px;">s</span></strong></p>');
    assertSurvives(
        '<p><span style="font-size: 2em;"><span style="font-size: 2em;">big</span></span></p>',
    );
});

test("setting a color keeps the text's size, and removing both leaves plain text", () => {
    let state = select(stateFor('<p>a <span style="font-size: 20px;">sized</span> b</p>'), "sized");
    state = run(state, setTextStyle(schema, "color", "#00ff00"));
    assert.match(
        exportHTML(schema, state.doc), // jsdom writes the color as rgb(); a browser keeps it as set.
        /<span style="color: (#00ff00|rgb\(0, 255, 0\)); font-size: 20px;">sized<\/span>/,
    );
    state = run(state, setTextStyles(schema, { color: null, background: null }));
    state = run(state, setTextStyle(schema, "fontSize", null));
    assert.equal(html(state), normalized("<p>a sized b</p>"));
});

function cellSelection(state) {
    const cells = [];
    state.doc.descendants((node, pos) => {
        if (node.type.name == "table_cell") cells.push(pos);
    });
    return state.apply(
        state.tr.setSelection(CellSelection.create(state.doc, cells[0], cells[cells.length - 1])),
    );
}

test("a table that keeps its whitespace stays an HTML block", () => {
    const doc = importHTML(
        schema,
        '<table><tr><td style="white-space: pre-wrap;">a   b\nc</td></tr></table>',
    );
    assert.equal(doc.firstChild.type.name, "html_block");
});

test("formatting the editor wrote survives being copied and pasted back in", () => {
    // Pasted markup is parsed directly, without the import pre-pass.
    const source =
        '<table border="1" cellpadding="4"><tbody><tr><td style="width: 5em;">x</td></tr></tbody></table>' +
        '<p style="text-align: center; margin-left: 40px;">' +
        '<span style="color: red; font-size: 20px;">styled</span></p>';
    const tpl = document.createElement("template");
    tpl.innerHTML = source;
    const doc = PMDOMParser.fromSchema(schema).parse(tpl.content);
    assert.equal(normalized(exportHTML(schema, doc)), normalized(source));
});

test("a span whose CSS relies on priority or repeats stays as it was", () => {
    [
        '<p><span style="color: red !important; color: blue;">X</span></p>',
        '<p><span style="color: red; color: blue;">X</span></p>',
    ].forEach((source) => {
        const doc = importHTML(schema, source);
        const mark = doc.firstChild.firstChild.marks[0];
        assert.equal(mark.type.name, "html_mark", source);
        // (Checked on the stored attribute: jsdom, unlike a browser, rewrites
        // a style attribute set from script.)
        assert.equal(mark.attrs.extra.style, /style="([^"]*)"/.exec(source)[1]);
    });
});

test("recoloring text inside an old colored span replaces the old color", () => {
    let state = select(stateFor('<p><strong><span style="color: red;">X</span></strong></p>'), "X");
    state = run(state, setTextStyle(schema, "color", "#00ff00"));
    assert.doesNotMatch(exportHTML(schema, state.doc), /red/);
    state = run(state, setTextStyles(schema, { color: null, background: null }));
    assert.equal(html(state), normalized("<p><strong>X</strong></p>"));

    state = select(stateFor('<p><font color="red" face="serif">Y</font></p>'), "Y");
    state = run(state, setTextStyles(schema, { color: null, background: null }));
    assert.equal(html(state), normalized('<p><font face="serif">Y</font></p>'));
});

test("alignment and indent apply to every selected cell", () => {
    let state = cellSelection(
        stateFor("<table><tr><td>a</td><td>b</td></tr><tr><td>c</td><td>d</td></tr></table>"),
    );
    state = run(state, setAlignment("center"));
    assert.equal((exportHTML(schema, state.doc).match(/text-align: center/g) || []).length, 4);
});

test("a table can't be inserted over selected cells", () => {
    const state = cellSelection(stateFor("<table><tr><td>a</td><td>b</td></tr></table>"));
    assert.equal(insertTable(schema, 1, 1)(state), false);
});

test("unindent never lifts text out of a cut tag", () => {
    const state = select(stateFor('<cut text="Spoilers"><p>secret</p></cut>'), "secret");
    assert.equal(
        outdent(schema)(state, () => assert.fail("dispatched")),
        false,
    );
});

test("alignment sets the requested edge in a table header with no explicit alignment", () => {
    const source = '<table><tr><th dir="rtl">Header</th></tr></table>';
    const state = select(stateFor(source), "Header");
    for (const edge of ["right", "left"]) {
        const result = run(state, setAlignment(edge));
        assert.equal(blockAlignment(result), edge);
        assert.match(html(result), new RegExp(`text-align: ${edge};`));
    }
});

test("left alignment does not split a block that is already left aligned", () => {
    const initial = stateFor('<p>First<br>Already</p><p align="center">Change<br>Last</p>');
    const already = select(initial, "Already");
    assert.ok(run(already, setAlignment("left")).doc.eq(initial.doc));

    const mixed = initial.apply(initial.tr.setSelection(TextSelection.create(
        initial.doc, already.selection.from, select(initial, "Change").selection.to,
    )));
    assert.equal(html(run(mixed, setAlignment("left"))), normalized(
        '<p>First<br>Already</p><p style="margin-bottom: 0px;">Change</p><p align="center" style="margin-top: 0px;">Last</p>',
    ));
});

test("align left overrides logical alignment on the selected line", () => {
    const initial = stateFor('<p style="text-align: end;">First<br>Second</p>');
    const state = select(initial, "First");
    assert.equal(html(run(state, setAlignment("left"))),
        normalized('<p style="margin-bottom: 0px;">First</p><p style="text-align: end; margin-top: 0px;">Second</p>'));
});

test("align right overrides inherited centering on a right-to-left line", () => {
    const initial = stateFor('<blockquote style="text-align: center;"><p dir="rtl">First<br>Second</p></blockquote>');
    const state = select(initial, "Second");
    assert.equal(html(run(state, setAlignment("right"))), normalized(
        '<blockquote style="text-align: center;"><p dir="rtl" style="margin-bottom: 0px;">First</p>' +
        '<p dir="rtl" style="margin-top: 0px; text-align: right;">Second</p></blockquote>',
    ));
});

test("right alignment overrides an automatic direction with logical alignment", () => {
    const source = '<p dir="auto" style="text-align: end;">שלום</p>';
    const state = select(stateFor(source), "שלום");
    const result = run(state, setAlignment("right"));
    assert.equal(html(result), normalized('<p dir="auto" style="text-align: right;">שלום</p>'));
});

test("the alignment toolbar resolves logical values using text direction", () => {
    for (const [logical, physical] of [["start", "right"], ["end", "left"]]) {
        const state = select(stateFor('<p dir="rtl" style="text-align: ' + logical + ';">Text</p>'), "Text");
        assert.equal(blockAlignment(state), physical);
    }
});

test("align left overrides centering when CSS sets direction with priority", () => {
    const source = '<p dir="rtl" style="direction: rtl !important; text-align: center;">Text</p>';
    const state = select(stateFor(source), "Text");
    assert.equal(html(run(state, setAlignment("left"))), normalized(
        '<p dir="rtl" style="direction: rtl !important; text-align: left;">Text</p>',
    ));
});

test("the checked alignment leaves a logically aligned line alone", () => {
    const state = select(stateFor('<p style="text-align: start;">First<br>Second</p>'), "Second");
    assert.equal(blockAlignment(state), "left");
    assert.ok(run(state, setAlignment("left")).doc.eq(state.doc));
});

test("initial alignment follows the paragraph direction", () => {
    for (const [dir, edge] of [["ltr", "left"], ["rtl", "right"]]) {
        const state = select(stateFor(
            `<p dir="${dir}" style="text-align: initial;">First<br>Second</p>`,
        ), "Second");
        assert.equal(blockAlignment(state), edge);
        assert.ok(run(state, setAlignment(edge)).doc.eq(state.doc));
    }
});

test("align left overrides a center tag on the selected line only", () => {
    const state = select(stateFor("<center>First<br>Second</center>"), "Second");
    assert.equal(html(run(state, setAlignment("left"))), normalized(
        '<center>First</center><center style="text-align: left;">Second</center>',
    ));
});

test("alignment respects priority before deciding a line already matches", () => {
    const source = '<p style="text-align: right !important; text-align: center;">First<br>Second</p>';
    const state = select(stateFor(source), "Second");
    const result = run(state, setAlignment("center"));
    assert.equal(result.doc.childCount, 2);
    assert.equal(result.doc.firstChild.textContent, "First");
    assert.equal(result.doc.firstChild.attrs.extra.style,
        "text-align: right !important; text-align: center; margin-bottom: 0px;");
    assert.equal(result.doc.lastChild.textContent, "Second");
    assert.equal(result.doc.lastChild.attrs.extra.style, "text-align: center; margin-top: 0px;");
});

test("alignment leaves a block intact when its style cannot be rewritten", () => {
    const source = '<p style="/* layout */ color: red;">First<br>Keep</p><p>Center<br>Last</p>';
    const initial = stateFor(source);
    const state = initial.apply(initial.tr.setSelection(TextSelection.create(
        initial.doc, select(initial, "Keep").selection.from, select(initial, "Center").selection.to,
    )));
    const result = run(state, setAlignment("center"));
    assert.equal(result.doc.childCount, 3);
    assert.ok(result.doc.firstChild.eq(initial.doc.firstChild));
    assert.equal(result.doc.child(1).textContent, "Center");
    assert.equal(result.doc.child(1).attrs.extra.style, "margin-bottom: 0px; text-align: center;");
    assert.equal(result.doc.lastChild.textContent, "Last");
});

test("an inline image selection formats only the image's line", () => {
    const image = '<img src="https://example.com/image.png" alt="Image">';
    const initial = EditorState.create({
        doc: importHTML(schema, `<p>First<br>${image}<br>Last</p>`),
        plugins: [history()],
    });
    const imagePos = select(initial, "First").selection.to + 1;
    const state = initial.apply(initial.tr.setSelection(NodeSelection.create(initial.doc, imagePos)));
    assert.ok(state.selection.node.isInline);
    for (const [command, expected] of [
        [setAlignment("center"), '<p style="margin-bottom: 0px;">First</p>' +
            `<p style="margin-top: 0px; margin-bottom: 0px; text-align: center;">${image}</p>` +
            '<p style="margin-top: 0px;">Last</p>'],
        [listSelectedLines(schema.nodes.ordered_list), `<p>First</p><ol><li>${image}</li></ol><p>Last</p>`],
    ]) {
        const result = run(state, command);
        assert.equal(html(result), normalized(expected));
        assert.ok(result.selection instanceof NodeSelection);
        assert.ok(result.selection.node.eq(state.selection.node));
        const restored = run(result, undo);
        assert.ok(restored.doc.eq(state.doc));
        assert.ok(restored.selection.eq(state.selection));
    }
});

test("formatting keeps the lines in an auto-direction paragraph together", () => {
    const state = select(stateFor('<p dir="auto">שלום<br>English</p>'), "שלום");
    assert.equal(html(run(state, setAlignment("center"))), normalized(
        '<p dir="auto" style="text-align: center;">שלום<br>English</p>',
    ));
    assert.equal(html(run(state, listSelectedLines(schema.nodes.ordered_list))), normalized(
        '<ol><li><p dir="auto">שלום<br>English</p></li></ol>',
    ));
});

test("alignment leaves inline HTML boxes intact", () => {
    const state = select(stateFor('<div style="display: inline;">First<br>Second<br>Third</div>'), "Second");
    assert.equal(setAlignment("center")(state, () => assert.fail("no change expected")), false);
});

test("alignment keeps an inline-block and its line breaks together", () => {
    const state = select(stateFor('<div style="display: inline-block;">One<br>Two</div>'), "Two");
    assert.equal(html(run(state, setAlignment("center"))), normalized(
        '<div style="display: inline-block; text-align: center;">One<br>Two</div>',
    ));
});

test("alignment keeps a floated box and its line breaks together", () => {
    for (const style of ["display: inline; float: left; width: 12em;", "float: left; width: 12em;"]) {
        const state = select(stateFor(`<div style="${style}">One<br>Two</div>`), "Two");
        const center = setAlignment("center");
        assert.equal(center(state), true);
        assert.equal(html(run(state, center)), normalized(
            `<div style="${style} text-align: center;">One<br>Two</div>`,
        ));
    }
});

test("direction initial resets the alignment default inside an RTL container", () => {
    const state = select(stateFor('<blockquote dir="rtl"><p style="direction: initial;">Text</p></blockquote>'), "Text");
    assert.equal(blockAlignment(state), "left");
    assert.equal(blockAlignment(run(state, setAlignment("right"))), "right");
});

test("align left inside a centered block sets left explicitly", () => {
    let state = select(stateFor('<div style="text-align: center;"><p>X</p></div>'), "X");
    assert.equal(blockAlignment(state), "center");
    state = run(state, setAlignment("left"));
    assert.match(exportHTML(schema, state.doc), /<p style="text-align: left;">X<\/p>/);
    assert.equal(blockAlignment(state), "left");
});

function pasteParse(source) {
    const tpl = document.createElement("template");
    tpl.innerHTML = source;
    return PMDOMParser.fromSchema(schema).parse(tpl.content);
}

test("pasting a formatted comment keeps the alignment of its split div", () => {
    const state = select(stateFor("<p>First<br>Second<br>Third</p>"), "Second");
    const doc = pasteParse(html(run(state, setAlignment("center", true))));
    assert.equal(doc.child(1).textContent, "Second");
    assert.equal(doc.child(1).attrs.extra?.style, "text-align: center;");
});

test("a table inside something that keeps whitespace stays an HTML block", () => {
    const doc = importHTML(
        schema,
        '<div style="white-space: pre-wrap;"><table><tr><td>a   b\nc</td></tr></table></div>',
    );
    let found = null;
    doc.descendants((node) => {
        if (!found && (node.type.name == "table" || node.type.name == "html_block"))
            found = node.type.name;
    });
    assert.equal(found, "html_block");
    // nowrap collapses spaces anyway, so it doesn't stop a table being editable.
    const nowrap = importHTML(
        schema,
        '<table style="white-space: nowrap;"><tr><td>x</td></tr></table>',
    );
    assert.equal(nowrap.firstChild.type.name, "table");
});

test("pasted nested spans keep the color they inherited, and tables their class", () => {
    const doc = pasteParse(
        '<p><span style="color: red;">outer <span style="font-size: 20px;">both</span></span></p>',
    );
    const both = doc.firstChild.lastChild;
    assert.equal(both.text, "both");
    assert.equal(both.marks[0].attrs.color, "red");
    assert.equal(both.marks[0].attrs.fontSize, "20px");

    const table = pasteParse(
        '<table class="table" summary="S" border="1"><tr><td>x</td></tr></table>',
    );
    assert.deepEqual(
        { ...table.firstChild.attrs.extra },
        { class: "table", summary: "S", border: "1" },
    );
});

test("recoloring keeps the order of the old spans around the text", () => {
    let state = select(
        stateFor(
            '<p><span class="outer" style="font-size: 20px; color: red;"><span style="font-size: 2em;">X</span></span></p>',
        ),
        "X",
    );
    state = run(state, setTextStyle(schema, "color", "#0000ff"));
    assert.match(
        exportHTML(schema, state.doc),
        /<span class="outer" style="font-size: 20px;"><span style="font-size: 2em;"><span style="color: (#0000ff|rgb\(0, 0, 255\));">X<\/span><\/span><\/span>/,
    );
});

test("recoloring text preserves identical nested small wrappers", () => {
    const source = '<p><small style="color: red;"><small style="color: red;">X</small></small></p>';
    const state = select(stateFor(source), "X");
    const result = run(state, setTextStyle(schema, "color", "#0000ff"));
    assert.match(html(result), /<small><small><span style="color: (?:#0000ff|rgb\(0, 0, 255\));">X<\/span><\/small><\/small>/);
    const wrappers = result.doc.firstChild.firstChild.marks.filter(mark => mark.attrs.tag == "small");
    assert.equal(wrappers.length, 2);
    assert.ok(!wrappers[0].eq(wrappers[1]), "the editor can still distinguish the two wrappers");
});

test("a color chosen at the caret isn't overridden by an old font for the next text", () => {
    let state = stateFor('<p><strong><font color="red" face="serif">ABC</font></strong></p>');
    let posB = null;
    state.doc.descendants((node, pos) => {
        if (node.isText) posB = pos + 1;
    });
    state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, posB)));
    state = run(state, setTextStyle(schema, "color", "#0000ff"));
    state = state.apply(state.tr.insertText("new"));
    const out = exportHTML(schema, state.doc);
    assert.match(out, /<font face="serif">(<span[^>]*>)?new/);
    assert.match(out, /<font color="red" face="serif">A<\/font>/);
});

test("align left on right-to-left text sets left explicitly", () => {
    let state = select(stateFor('<div dir="rtl"><p style="text-align: center;">X</p></div>'), "X");
    state = run(state, setAlignment("left"));
    assert.match(exportHTML(schema, state.doc), /<p style="text-align: left;">X<\/p>/);
    state = select(
        stateFor('<center><div style="text-align: inherit;"><p>Y</p></div></center>'),
        "Y",
    );
    assert.equal(blockAlignment(state), "center");
});

test("an embed added inside a cut stays inside it", async () => {
    const { rawBlockTransaction } = await import("../src/paste.js");
    let state = select(stateFor('<cut text="More"><p>hidden</p></cut>'), "hidden");
    state = state.apply(
        rawBlockTransaction(state, '<iframe src="https://example.com/v"></iframe>'),
    );
    assert.match(
        exportHTML(schema, state.doc),
        /<cut text="More"><p>hidden<\/p><iframe[^>]*><\/iframe><\/cut>/,
    );
});

test("Markdown-style shortcuts leave text inside inline code alone", async () => {
    const { EditorView } = await import("prosemirror-view");
    const { buildInputRules } = await import("../src/inputrules.js");
    const place = document.createElement("div");
    let state = EditorState.create({
        doc: importHTML(schema, "<p><code>*ptr</code></p>"),
        plugins: [buildInputRules(schema)],
    });
    state = state.apply(state.tr.setSelection(TextSelection.atEnd(state.doc)));
    const view = new EditorView(place, { state });
    const { from } = view.state.selection;
    const handled = view.someProp("handleTextInput", (f) => f(view, from, from, "*"));
    assert.ok(!handled, "the emphasis rule didn't fire");
    view.destroy();
});

// Put the cursor at the end of the first occurrence of `text`.
function cursorAfter(state, text) {
    let at = null;
    state.doc.descendants((node, pos) => {
        if (at == null && node.isText && node.text.indexOf(text) >= 0) at = pos + node.text.indexOf(text) + text.length;
    });
    assert.ok(at != null, "found " + text);
    return state.apply(state.tr.setSelection(TextSelection.create(state.doc, at)));
}

test("Enter on a blank last line leaves a code block", () => {
    let state = cursorAfter(stateFor("<pre>code\n</pre><p>after</p>"), "code\n");
    state = run(state, exitCodeOnBlankLine(schema));
    assert.equal(html(state), normalized("<pre><code>code</code></pre><p><br></p><p>after</p>"));
    assert.equal(state.selection.$head.parent.type.name, "paragraph");
    // The new paragraph is where typing goes.
    state = state.apply(state.tr.insertText("next"));
    assert.equal(html(state), normalized("<pre><code>code</code></pre><p>next</p><p>after</p>"));
});

test("Enter elsewhere in a code block still adds a line", () => {
    const command = exitCodeOnBlankLine(schema);
    assert.equal(command(cursorAfter(stateFor("<pre>code</pre>"), "code")), false, "no blank line");
    assert.equal(command(cursorAfter(stateFor("<pre>a\n\nb</pre>"), "a\n")), false, "not the last line");
    assert.equal(command(cursorAfter(stateFor("<p>text\n</p>"), "text")), false, "not a code block");
});
