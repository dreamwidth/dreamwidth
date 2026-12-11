// src/editor/test/details.test.js
//
// Collapsible sections (<details>): saving them as they were written, and
// putting only what was selected inside one.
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
import { schema, importHTML, exportHTML, roundTrip, normalized } from "./helpers.js";
import { DOMParser } from "prosemirror-model";
import {
    insertDetails,
    outdent,
    backspaceInDetails,
    backspaceAfterDetails,
    deleteAtDetailsEnd,
} from "../src/commands.js";

test("editable collapsible sections save as they were written", () => {
    [
        "<details><summary>Spoiler</summary>The butler <em>did</em> it.</details>",
        '<details open="" class="x"><summary><strong>S</strong></summary><p>one</p><p>two</p></details>',
        "<details><summary>S</summary><p>one</p></details>",
        "<details><summary>S</summary><ul><li>one</li></ul></details>",
        "<details><summary>a</summary><details><summary>b</summary>c</details></details>",
        '<details><summary>S <user name="staff"></summary><a name="x"></a>y</details>',
        '<details><summary>S</summary><cut text="c"><p>y</p></cut></details>',
    ].forEach((html) => {
        const doc = importHTML(schema, html);
        assert.equal(doc.firstChild.type.name, "details", html);
        assert.equal(normalized(exportHTML(schema, doc)), normalized(html));
    });
});

test("a section the editor can't hold stays a literal block", () => {
    [
        "<details>no summary</details>",
        "<details>text first<summary>S</summary></details>",
        "<details><summary><h2>S</h2></summary>x</details>",
        "<details><summary>S</summary>text<ul><li>one</li></ul></details>",
    ].forEach((html) => {
        assert.equal(importHTML(schema, html).firstChild.type.name, "html_block", html);
        assert.equal(roundTrip(html), html);
    });
});

// The saved HTML after running a command with `from`..`to` selected; each is a
// marker string in the text.
function run(html, command, from, to) {
    const doc = importHTML(schema, html);
    const find = (text, end) => {
        let at = null;
        doc.descendants((node, pos) => {
            if (at === null && node.isText && node.text.includes(text))
                at = pos + node.text.indexOf(text) + (end ? text.length : 0);
        });
        return at;
    };
    let state = EditorState.create({
        doc,
        selection: TextSelection.create(doc, find(from), to ? find(to, true) : find(from)),
    });
    if (!command(state, (tr) => (state = state.apply(tr)))) return null;
    return normalized(exportHTML(schema, state.doc));
}

test("only the selected text goes into a new section", () => {
    const command = insertDetails(schema, "More");
    const section = (body) => "<details><summary>More</summary>" + body + "</details>";
    assert.equal(
        run("<p>spoiler, then public</p>", command, "spoiler", "spoiler"),
        section("spoiler") + "<p>, then public</p>"
    );
    assert.equal(
        run("<p>see: spoiler here</p>", command, "spoiler", "spoiler"),
        "<p>see: </p>" + section("spoiler") + "<p> here</p>"
    );
    assert.equal(
        run("<p>public one</p><p>two public</p>", command, "one", "two"),
        "<p>public </p>" + section("<p>one</p><p>two</p>") +
            "<p> public</p>"
    );
});

test("only the selected list items and heading text are hidden", () => {
    const command = insertDetails(schema, "More");
    assert.equal(
        run("<ol><li>aa</li><li>bb</li><li>cc</li><li>dd</li></ol>", command, "bb", "cc"),
        '<ol><li>aa</li></ol><details><summary>More</summary><ol start="2"><li>bb</li>' +
            '<li>cc</li></ol></details><ol start="4"><li>dd</li></ol>'
    );
    assert.equal(
        run("<h2>a word here</h2>", command, "word", "word"),
        "<h2>a </h2><details><summary>More</summary><h2>word</h2></details><h2> here</h2>"
    );
});

test("a pasted section keeps hidden text out of its summary", () => {
    const paste = (html) => {
        const dom = document.createElement("template");
        dom.innerHTML = html;
        const doc = DOMParser.fromSchema(schema).parse(dom.content);
        return normalized(exportHTML(schema, doc));
    };
    assert.equal(
        paste("<details>secret</details>"),
        "<details><summary></summary>secret</details>"
    );
    assert.equal(
        paste("<details><summary><h3>T</h3></summary>secret</details>"),
        "<details><summary>T</summary>secret</details>"
    );
});

test("backspace at the edges of a summary loses no text", () => {
    const html = "<details><summary>Title</summary><p>one</p><p>two</p></details>";
    const command = backspaceInDetails(schema);
    assert.equal(run(html, command, "one"), html);
    assert.equal(run(html, command, "Title"), "<p>Title</p><p>one</p><p>two</p>");
});

test("backspace and delete don't move text into a section", () => {
    const section = "<details><summary>S</summary>hidden</details>";
    const html = section + "<p>public</p>";
    assert.equal(run(html, backspaceAfterDetails(schema), "public"), html);
    // The cursor is at the end of the body.
    const atEnd = (state, dispatch) => {
        const at = state.selection.from + "hidden".length;
        const end = state.apply(state.tr.setSelection(TextSelection.create(state.doc, at)));
        return deleteAtDetailsEnd(schema)(end, dispatch) && (dispatch(end.tr), true);
    };
    assert.equal(run(html, atEnd, "hidden"), html);
    // A list there loses an item to the page, not to the section.
    assert.equal(
        run(section + "<ul><li>public</li></ul>", backspaceAfterDetails(schema), "public"),
        html
    );
});

test("backspace in a table cell stays in the table", () => {
    const html =
        "<details><summary>S</summary>x</details><table><tbody><tr><td>cell</td></tr></tbody></table>";
    assert.equal(run(html, backspaceAfterDetails(schema), "cell"), null);
});

test("outdent doesn't take text out of a section", () => {
    const html = "<details><summary>S</summary>hidden</details>";
    assert.equal(run(html, outdent(schema), "hidden"), null);
});
