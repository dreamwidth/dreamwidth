// src/editor/test/linkbulk.test.js
//
// Link changes over as much as an entry can hold: one step and work in
// proportion to the size, with undo, selections and outside edits intact.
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
import { Node } from "prosemirror-model";
import { EditorState, NodeSelection, TextSelection } from "prosemirror-state";
import { Step } from "prosemirror-transform";
import { closeHistory, history, redo, undo } from "prosemirror-history";
import { CellSelection } from "prosemirror-tables";
import { schema, importHTML, exportHTML } from "./helpers.js";

const { changeLinks, linkSelection, selectedLinks } = await import("../src/link.js");

const OLD = "https://old.example/";
const NEW = "https://new.example/";
const THIRD = "https://third.example/";
const MANY = 8000; // about as many links as an entry has room for

const to = (href, text) => '<a href="' + href + '">' + text + "</a>";
const paragraphs = (n, inner) => Array(n).fill("<p>" + inner + "</p>").join("\n\n");
const load = (html) => EditorState.create({ doc: importHTML(schema, html), plugins: [history()] });
const html = (state) => exportHTML(schema, state.doc);
const choose = (state, selection) => state.apply(state.tr.setSelection(selection));
const text = (state, anchor, head) => choose(state, TextSelection.create(state.doc, anchor, head));
const everything = (state) => text(state, 1, state.doc.content.size - 1);
const change = (state, href) => state.apply(changeLinks(state, selectedLinks(state), href));

function run(state, command) {
    let next = null;
    command(state, (tr) => (next = state.apply(tr)));
    return next;
}

// A table of rows of two cells, with the cells' positions.
function table(rows) {
    const state = load(
        "<table><tbody>" +
            rows.map(([a, b]) => "<tr><td>" + a + "</td><td>" + b + "</td></tr>").join("") +
            "</tbody></table>"
    );
    const cells = [];
    state.doc.descendants((node, pos) => {
        if (node.type.name == "table_cell") cells.push(pos);
    });
    return { state, cells };
}

test("thousands of adjacent links change or come off in one step, and back", () => {
    const original = "<p>" + to(OLD, "x").repeat(MANY) + "</p>";
    const state = everything(load(original));
    assert.equal(html(state), original);

    for (const [href, expected] of [
        [NEW, "<p>" + to(NEW, "x").repeat(MANY) + "</p>"],
        [false, "<p>" + "x".repeat(MANY) + "</p>"],
    ]) {
        const tr = changeLinks(state, selectedLinks(state), href);
        assert.equal(tr.steps.length, 1);
        const changed = state.apply(tr);
        assert.equal(html(changed), expected);
        const restored = Step.fromJSON(schema, tr.steps[0].toJSON()).apply(state.doc).doc;
        assert.ok(restored.eq(changed.doc), "the step survives JSON");

        const back = run(changed, undo);
        assert.ok(back.doc.eq(state.doc), "one undo, and every link is itself again");
        assert.ok(run(back, redo).doc.eq(changed.doc), "redo");
    }
});

test("thousands of blocks are linked, retargeted and unlinked in a step each", () => {
    const plain = everything(load(paragraphs(MANY, "x")));
    const states = [plain];
    const steps = [
        [(state) => linkSelection(state, OLD), paragraphs(MANY, to(OLD, "x"))],
        [(state) => changeLinks(state, selectedLinks(state), NEW), paragraphs(MANY, to(NEW, "x"))],
        [(state) => changeLinks(state, selectedLinks(state), false), paragraphs(MANY, "x")],
    ];
    for (const [make, expected] of steps) {
        const tr = make(states[states.length - 1]);
        assert.equal(tr.steps.length, 1);
        states.push(states[states.length - 1].apply(tr));
        assert.equal(html(states[states.length - 1]), expected);
    }
    let state = states.pop();
    while (states.length) {
        state = run(state, undo);
        assert.ok(state.doc.eq(states.pop().doc));
    }
});

// How many times a node's size is read while act runs: every walk along a
// node's children, and every copy of them, reads each one's.
function sizesRead(act) {
    const prototypes = [Node.prototype, Object.getPrototypeOf(schema.text("x"))];
    const originals = prototypes.map((p) => Object.getOwnPropertyDescriptor(p, "nodeSize"));
    let count = 0;
    prototypes.forEach((p, i) =>
        Object.defineProperty(p, "nodeSize", {
            configurable: true,
            get() {
                count++;
                return originals[i].get.call(this);
            },
        })
    );
    try {
        act();
    } finally {
        prototypes.forEach((p, i) => Object.defineProperty(p, "nodeSize", originals[i]));
    }
    return count;
}

test("the work grows with what's selected, not with its square", () => {
    const retarget = (state) => changeLinks(state, selectedLinks(state), NEW);
    const cases = {
        "adjacent links": [
            (n) => everything(load("<p>" + to(OLD, "x").repeat(n) + "</p>")),
            retarget,
        ],
        "a link a paragraph": [(n) => everything(load(paragraphs(n, to(OLD, "x")))), retarget],
        "a new link over paragraphs": [
            (n) => everything(load(paragraphs(n, "x"))),
            (state) => linkSelection(state, NEW),
        ],
        "a new link round anchors": [
            (n) => everything(load("<p>" + 'a<a name="n">b</a>'.repeat(n) + "c</p>")),
            (state) => linkSelection(state, NEW),
        ],
        "a table column": [
            (n) => {
                const { state, cells } = table(Array(n).fill([to(OLD, "x"), "y"]));
                return choose(
                    state,
                    CellSelection.create(state.doc, cells[0], cells[cells.length - 2])
                );
            },
            retarget,
        ],
    };
    for (const [name, [setup, make]] of Object.entries(cases)) {
        const [small, large] = [500, 2000].map((n) => {
            const state = setup(n);
            return sizesRead(() => {
                const tr = make(state);
                assert.equal(tr.steps.length, 1, name);
                tr.steps[0].invert(state.doc).apply(tr.doc);
            });
        });
        // Four times the content: about four times the reading, not sixteen.
        assert.ok(large < small * 6, name + ": " + small + " then " + large);
    }
});

test("undo and redo leave edits made outside history in place", () => {
    let state = change(everything(load("<p>" + to(OLD, "abcd") + to(OLD, "efgh") + "</p>")), NEW);
    const aside = (tr) => (state = state.apply(tr.setMeta("addToHistory", false)));
    const other = schema.marks.link.create({ href: THIRD, identity: "other" });

    // A paragraph before; then inside the changed links, text typed into one,
    // another link, and plain text.
    aside(state.tr.insert(0, schema.node("paragraph", null, schema.text("before"))));
    aside(state.tr.insertText("T", 11));
    aside(state.tr.insert(10, schema.text("o", [other])));
    aside(state.tr.insert(17, schema.text("plain")));

    const lines = (href) =>
        "<p>before</p>\n\n<p>" + to(href, "a") + to(THIRD, "o") + to(href, "bTcd") +
        to(href, "ef") + "plain" + to(href, "gh") + "</p>";
    assert.equal(html(state), lines(NEW));
    const changed = state.doc;
    state = run(state, undo);
    assert.equal(html(state), lines(OLD));
    state = run(state, redo);
    assert.ok(state.doc.eq(changed));
});

test("undoing an unlink keeps a link added inside it outside history", () => {
    let state = change(text(load("<p>" + to(OLD, "abcd") + "</p>"), 2, 3), false);
    assert.equal(html(state), "<p>abcd</p>");
    const other = schema.marks.link.create({ href: THIRD, identity: "other" });
    const insert = state.tr.insert(3, schema.text("o", [other]));
    state = state.apply(insert.setMeta("addToHistory", false));
    assert.equal(
        html(run(state, undo)),
        "<p>" + to(OLD, "ab") + to(THIRD, "o") + to(OLD, "cd") + "</p>"
    );
});

test("undo copes with content removed outside history", () => {
    const before = "<p>x " + to(OLD, "abcd") + to(OLD, "efgh") + " y</p>";
    let state = change(text(load(before), 3, 11), NEW); // the two links
    // The end of one changed link and all of the next.
    state = state.apply(state.tr.delete(5, 11).setMeta("addToHistory", false));
    assert.equal(html(state), "<p>x " + to(NEW, "ab") + " y</p>");
    state = run(state, undo);
    assert.equal(html(state), "<p>x " + to(OLD, "ab") + " y</p>");
    assert.equal(html(run(state, redo)), "<p>x " + to(NEW, "ab") + " y</p>");
});

test("a bulk change leaves the selection as it was, whatever its kind", () => {
    const two = load("<p>" + to(OLD, "one") + "</p><p>" + to(OLD, "two") + "</p>");
    const image = load('<p><a href="' + OLD + '"><img src="https://example.com/a.png"> a</a></p>');
    const cells = table([
        [to(OLD, "a"), "b"],
        [to(OLD, "c"), "d"],
    ]);
    const states = {
        backward: text(two, two.doc.content.size - 1, 2),
        image: choose(image, NodeSelection.create(image.doc, 1)),
        // From the last cell to the first, which lists the head's cell first.
        cells: choose(
            cells.state,
            CellSelection.create(cells.state.doc, cells.cells[3], cells.cells[0])
        ),
    };
    for (const [name, state] of Object.entries(states)) {
        const selection = state.selection.toJSON();
        const tr = changeLinks(state, selectedLinks(state), NEW);
        assert.equal(tr.steps.length, 1, name);
        const changed = state.apply(tr);
        assert.ok(!changed.doc.eq(state.doc), name);
        assert.deepEqual(changed.selection.toJSON(), selection, name);
        const back = run(changed, undo);
        assert.ok(back.doc.eq(state.doc), name);
        assert.deepEqual(back.selection.toJSON(), selection, name + ": after undo");
        assert.deepEqual(run(back, redo).selection.toJSON(), selection, name + ": after redo");
    }
});

test("cells are linked in document order, whichever the selection lists first", () => {
    const { state, cells } = table([
        ["a", "b"],
        ["c", "d"],
    ]);
    const chosen = choose(state, CellSelection.create(state.doc, cells[2], cells[0]));
    const tr = linkSelection(chosen, NEW);
    assert.equal(tr.steps.length, 1);
    assert.equal(
        html(chosen.apply(tr)),
        "<table><tbody><tr><td>" + to(NEW, "a") + "</td><td>b</td></tr><tr><td>" + to(NEW, "c") +
            "</td><td>d</td></tr></tbody></table>"
    );
});

// An edit that history leaves alone.
const outside = (state, make) => state.apply(make(state.tr).setMeta("addToHistory", false));
const linkTo = (href) => schema.marks.link.create({ href, identity: "other" });
const anchor = () => schema.marks.html_mark.create({ tag: "a", extra: { name: "n" } });

// Undo and redo, twice over: undo gives expected, and redo exactly what it undid.
function undoRedo(state, expected, message) {
    const found = state.doc;
    for (let i = 0; i < 2; i++) {
        state = run(state, undo);
        assert.equal(html(state), expected, message);
        state = run(state, redo);
        assert.ok(state.doc.eq(found), message + ": redo");
    }
}

test("undo reaches what's left when both ends of a change are removed or replaced", () => {
    const changed = change(text(load("<p>" + to(OLD, "abcdef") + "</p>"), 2, 3), NEW);
    const made = changed.doc.nodeAt(1).marks;

    const removed = outside(changed, (tr) => tr.delete(1, 2).delete(5, 6));
    assert.equal(html(removed), "<p>" + to(NEW, "bcde") + "</p>");
    undoRedo(removed, "<p>" + to(OLD, "bcde") + "</p>", "ends removed");

    const replaced = outside(changed, (tr) =>
        tr.replaceWith(1, 2, schema.text("A", made)).replaceWith(6, 7, schema.text("F", made))
    );
    undoRedo(replaced, "<p>" + to(OLD, "AbcdeF") + "</p>", "ends retyped");
});

test("undo leaves alone what has wholly replaced the content it changed", () => {
    const changed = change(text(load("<p>x" + to(OLD, "abcdef") + "y</p>"), 3, 4), NEW);
    // Each replacement carries the very link the change made.
    const made = changed.doc.nodeAt(2).marks;
    const typed = (value) => schema.text(value, made);
    const cases = {
        "all at once": (tr) => tr.replaceWith(2, 8, typed("1234")),
        "in two halves": (tr) => tr.replaceWith(2, 5, typed("12")).replaceWith(4, 7, typed("34")),
        "removed, then typed again": (tr) => tr.delete(2, 8).insert(2, typed("1234")),
    };
    for (const [name, replace] of Object.entries(cases)) {
        const state = outside(changed, replace);
        assert.equal(html(state), "<p>x" + to(NEW, "1234") + "y</p>", name);
        // With nothing of the change left to undo, there's nothing to redo.
        const undone = run(state, undo);
        assert.ok(undone.doc.eq(state.doc), name);
        assert.ok((run(undone, redo) || undone).doc.eq(state.doc), name + ": redo");
    }
});

test("redo relinks only what undo unlinked", () => {
    let state = everything(load("<p>abcd</p>"));
    state = state.apply(linkSelection(state, NEW));
    state = outside(state, (tr) => tr.insert(3, schema.text("X")));
    assert.equal(html(state), "<p>" + to(NEW, "ab") + "X" + to(NEW, "cd") + "</p>");
    undoRedo(state, "<p>abXcd</p>", "plain text put inside a new link");
});

test("undo and redo keep links altered in the meantime", () => {
    const retarget = (state) => changeLinks(state, selectedLinks(state), NEW);
    const unlink = (state) => changeLinks(state, selectedLinks(state), false);
    const linked = "<p>" + to(OLD, "abcdefgh") + "</p>";
    const cases = {
        retargeted: [linked, retarget, to(OLD, "ab") + to(THIRD, "cd") + "ef" + to(OLD, "gh")],
        "newly linked": [
            "<p>abcdefgh</p>",
            (state) => linkSelection(state, NEW),
            "ab" + to(THIRD, "cd") + "efgh",
        ],
        unlinked: [linked, unlink, to(OLD, "ab") + to(THIRD, "cd") + to(OLD, "efgh")],
    };
    for (const [name, [original, make, expected]] of Object.entries(cases)) {
        let state = everything(load(original));
        state = state.apply(make(state));
        // Another link over "cd", and any link off "ef".
        state = outside(state, (tr) =>
            tr.addMark(3, 5, linkTo(THIRD)).removeMark(5, 7, schema.marks.link)
        );
        undoRedo(state, "<p>" + expected + "</p>", name);
    }
});

test("undoing an unlink goes round anchors that have appeared inside it", () => {
    let state = change(text(load("<p>" + to(OLD, "abcd") + "</p>"), 2, 3), false);
    const chip = schema.nodes.html_inline.create({ html: '<a name="chip"></a>' });
    state = outside(state, (tr) =>
        tr.insert(3, [schema.text("N", [anchor()]), chip, schema.text("P")])
    );
    const anchors = '<a name="n">N</a><a name="chip"></a>';
    assert.equal(html(state), "<p>ab" + anchors + "Pcd</p>");
    // Plain text that has appeared is linked, as it would be by a stock step.
    undoRedo(state, "<p>" + to(OLD, "ab") + anchors + to(OLD, "Pcd") + "</p>", "anchors");
});

// A link round anchor text and an anchor chip. Stored HTML can't make this, but
// undo has to give back what it took.
function aroundAnchors() {
    const link = linkTo(OLD);
    const paragraph = schema.node("paragraph", null, [
        schema.text("a", [link]),
        schema.text("bb", anchor().addToSet([link])),
        schema.nodes.html_inline.create({ html: '<a name="chip"></a>' }, null, [link]),
    ]);
    return everything(
        EditorState.create({ doc: schema.node("doc", null, paragraph), plugins: [history()] })
    );
}

test("undoing an unlink puts a link back on an anchor it was already round", () => {
    const state = aroundAnchors();
    const tr = changeLinks(state, selectedLinks(state), false);
    const unlinked = state.apply(tr);
    assert.equal(html(unlinked), '<p>a<a name="n">bb</a><a name="chip"></a></p>');

    const inverse = Step.fromJSON(schema, tr.steps[0].invert(state.doc).toJSON());
    assert.ok(inverse.apply(unlinked.doc).doc.eq(state.doc), "the inverse survives JSON");
    const back = run(unlinked, undo);
    assert.ok(back.doc.eq(state.doc));
    const again = run(back, redo);
    assert.ok(again.doc.eq(unlinked.doc));
    assert.ok(run(again, undo).doc.eq(state.doc));
});

test("only anchors that were inside the link are given it back", () => {
    const state = aroundAnchors();
    const unlinked = state.apply(changeLinks(state, selectedLinks(state), false));
    const chip = unlinked.doc.nodeAt(4);
    const alike = (text) => schema.text(text, [anchor()]);
    const renamed = schema.marks.html_mark.create({ tag: "a", extra: { name: "m" } });
    // One letter per character or chip of the paragraph: linked or not.
    const linked = ({ doc }) => {
        let result = "";
        doc.firstChild.forEach((node) => {
            result += (schema.marks.link.isInSet(node.marks) ? "L" : "-").repeat(node.nodeSize);
        });
        return result;
    };

    [
        ["anchor text typed inside the old", (tr) => tr.insert(3, alike("x")), "LL-LL"],
        ["a chip put between the old", (tr) => tr.insert(4, chip), "LLL-L"],
        ["the chip replaced by its twin", (tr) => tr.replaceWith(4, 5, chip), "LLL-"],
        ["a letter replaced by its twin", (tr) => tr.replaceWith(3, 4, alike("b")), "LL-L"],
        ["a renamed anchor", (tr) => tr.removeMark(2, 4).addMark(2, 4, renamed), "L--L"],
        ["a rewritten chip", (tr) => tr.setNodeAttribute(4, "html", "<a></a>"), "LLL-"],
        ["plain text typed before them", (tr) => tr.insert(2, schema.text("p")), "LLLLL"],
    ].forEach(([label, make, expected]) => {
        const edited = outside(unlinked, make);
        const back = run(edited, undo);
        assert.equal(linked(back), expected, label);
        const again = run(back, redo);
        assert.ok(again.doc.eq(edited.doc), `redo after ${label}`);
        assert.ok(run(again, undo).doc.eq(back.doc), `undo again after ${label}`);
    });

    // Anchors deleted and then brought back by undo are still the old ones.
    const deleted = unlinked.apply(closeHistory(unlinked.tr.delete(2, 5)));
    const edited = outside(deleted, (tr) => tr.insert(1, schema.text("z")));
    assert.equal(linked(run(run(edited, undo), undo)), "-LLLL", "deleted and restored");
});
