// src/editor/test/link.test.js
//
// The Link command on links already in the entry: changing one's URL, removing
// it, and leaving alone everything the author didn't ask to change.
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
import { NodeSelection, TextSelection } from "prosemirror-state";
import { undo, undoDepth } from "prosemirror-history";
import { CellSelection } from "prosemirror-tables";
import { schema, exportHTML, normalized, roundTrip } from "./helpers.js";

const { mount, unmount, getHTML, isDirty, flush } = await import("../src/index.js");
globalThis.getComputedStyle = window.getComputedStyle.bind(window);

// Runs body with an editor on the given HTML, then takes it down.
async function withEditor(html, body) {
    const textarea = document.createElement("textarea");
    textarea.id = "link-test";
    textarea.value = html;
    document.body.appendChild(textarea);
    const { view } = mount("link-test");
    try {
        await body(view, textarea);
    } finally {
        unmount("link-test");
        textarea.remove();
    }
}

const stored = (html) => normalized(roundTrip(html));
const current = () => normalized(getHTML("link-test"));

// What one Undo would give back. (Not dispatched: jsdom can't scroll to it.)
function undone(view) {
    let html = null;
    undo(view.state, (tr) => (html = normalized(exportHTML(schema, view.state.apply(tr).doc))));
    return html;
}

// The position just before the given text, which must lie in one text node.
function before(view, text) {
    let found = null;
    view.state.doc.descendants((node, pos) => {
        if (found === null && node.isText && node.text.includes(text))
            found = pos + node.text.indexOf(text);
    });
    assert.notEqual(found, null, "no text " + text);
    return found;
}
const after = (view, text) => before(view, text) + text.length;

function select(view, anchor, head) {
    const selection = TextSelection.create(view.state.doc, anchor, head === undefined ? anchor : head);
    view.dispatch(view.state.tr.setSelection(selection));
}

function selectImage(view) {
    let at = null;
    view.state.doc.descendants((node, pos) => {
        if (node.type.name == "image") at = pos;
    });
    view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, at)));
}

const button = () => document.querySelector(".dw-editor-button-link");
const dialog = () => document.querySelector(".dw-editor-dialog");
const input = () => dialog().querySelector("input[name=href]");
const removeButton = () => dialog().querySelector(".dw-editor-dialog-remove");

// The dialog resolves a tick after it closes.
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

async function save(url) {
    if (url !== undefined) input().value = url;
    dialog().querySelector("button[type=submit]").click();
    await settled();
}

async function remove() {
    removeButton().click();
    await settled();
}

async function escape() {
    document.body.dispatchEvent(
        new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })
    );
    await settled();
}

const OLD = "https://old.example/";
const NEW = "https://new.example/";

// One link running through formatting and an image, then a different link (it
// differs only by title) right up against it.
const mixedContent = (href) =>
    '<p>x <a href="' + href + '" title="T" class="c" rel="me">one <strong>bold</strong> ' +
    '<em><img src="https://example.com/a.png" alt="a"></em> end</a>' +
    '<a href="' + OLD + '" title="other">next</a> y</p>';

test("a cursor or selection within a link edits the whole link and only its URL", async () => {
    const cases = {
        cursor: (view) => select(view, after(view, "bo")),
        "cursor between formatted pieces": (view) => select(view, after(view, "one ")),
        "partial selection": (view) => select(view, after(view, "o"), after(view, "bo")),
        "reverse selection": (view) => select(view, after(view, "en"), before(view, "old")),
        "full selection, up to the next link": (view) =>
            select(view, before(view, "one"), after(view, "end")),
        "selected image": selectImage,
    };
    for (const [name, choose] of Object.entries(cases)) {
        await withEditor(mixedContent(OLD), async (view) => {
            choose(view);
            const { anchor, head } = view.state.selection;
            button().click();
            assert.equal(input().value, OLD, name);
            await save(NEW);
            assert.equal(current(), stored(mixedContent(NEW)), name);
            assert.equal(view.state.selection.anchor, anchor, name);
            assert.equal(view.state.selection.head, head, name);
            assert.ok(view.hasFocus(), name);

            assert.equal(undone(view), stored(mixedContent(OLD)), name + ": one undo");
        });
    }
});

test("at the edge between two links neither is edited, and a URL typed there is its own text", async () => {
    const two = '<p><a href="' + OLD + '">left</a><a href="' + NEW + '">right</a></p>';
    await withEditor(two, async (view) => {
        select(view, after(view, "left"));
        button().click();
        assert.equal(input().value, "");
        assert.equal(removeButton(), null);
        await save("https://third.example/");
        assert.equal(
            current(),
            stored(
                '<p><a href="' + OLD + '">left</a>' +
                    '<a href="https://third.example/">https://third.example/</a>' +
                    '<a href="' + NEW + '">right</a></p>'
            )
        );
    });
});

test("cancelling, or saving the URL as it was, changes nothing", async () => {
    // Stored with spaces around it, which a newly entered URL wouldn't keep.
    const html = '<p>a <a href=" ' + OLD + ' " title="T">link</a> b</p>';
    await withEditor(html, async (view, textarea) => {
        select(view, after(view, "li"));
        const doc = view.state.doc;
        for (const close of [() => save(), escape, async () => {
            dialog().querySelector(".dw-editor-dialog-buttons button:not([class])").click();
            await settled();
        }]) {
            view.focus();
            button().click();
            assert.equal(input().value, " " + OLD + " ");
            await close();
            assert.equal(dialog(), null);
            assert.ok(view.hasFocus());
        }
        assert.equal(view.state.doc, doc);
        assert.equal(undoDepth(view.state), 0);
        assert.equal(isDirty("link-test"), false);
        flush("link-test");
        assert.equal(textarea.value, html);
    });
});

test("Remove link takes off the whole link even with the URL field blank", async () => {
    await withEditor(mixedContent(OLD), async (view) => {
        select(view, after(view, "bo"));
        button().click();
        input().value = "";
        await remove();
        assert.equal(
            current(),
            stored(
                '<p>x one <strong>bold</strong> <em><img src="https://example.com/a.png" alt="a">' +
                    '</em> end<a href="' + OLD + '" title="other">next</a> y</p>'
            )
        );
        assert.ok(view.hasFocus());
        assert.equal(undone(view), stored(mixedContent(OLD)));
    });
});

test("a selected image can be linked, then unlinked", async () => {
    const plain = '<p>a <img src="https://example.com/a.png"> b</p>';
    await withEditor(plain, async (view) => {
        selectImage(view);
        button().click();
        assert.equal(removeButton(), null);
        await save(NEW);
        assert.equal(
            current(),
            stored('<p>a <a href="' + NEW + '"><img src="https://example.com/a.png"></a> b</p>')
        );
        button().click();
        assert.equal(input().value, NEW);
        await remove();
        assert.equal(current(), stored(plain));
    });
});

const several =
    '<p><a href="https://one.example/" title="1">first</a> plain ' +
    '<a href="https://two.example/" class="c">second</a></p>';

test("a selection of more than one link changes just what's selected", async () => {
    const choose = (view) => select(view, after(view, "sec"), before(view, "rst"));

    await withEditor(several, async (view) => {
        choose(view);
        button().click();
        assert.equal(input().value, "");
        await save(NEW);
        assert.equal(
            current(),
            stored(
                '<p><a href="https://one.example/" title="1">fi</a>' +
                    '<a href="' + NEW + '" title="1">rst</a>' +
                    '<a href="' + NEW + '"> plain </a>' +
                    '<a href="' + NEW + '" class="c">sec</a>' +
                    '<a href="https://two.example/" class="c">ond</a></p>'
            )
        );
    });

    await withEditor(several, async (view) => {
        choose(view);
        button().click();
        await remove();
        assert.equal(
            current(),
            stored(
                '<p><a href="https://one.example/" title="1">fi</a>rst plain sec' +
                    '<a href="https://two.example/" class="c">ond</a></p>'
            )
        );
    });
});

test("a selection crossing a paragraph boundary leaves the unselected part of a link alone", async () => {
    const original = '<p><a href="' + OLD + '">first last</a></p><p>next</p>';
    for (const [act, last] of [
        [() => save(NEW), '<a href="' + NEW + '">last</a>'],
        [remove, "last"],
    ]) {
        await withEditor(original, async (view) => {
            select(view, before(view, "last"), before(view, "next"));
            button().click();
            await act();
            assert.equal(
                current(),
                stored('<p><a href="' + OLD + '">first </a>' + last + '</p><p>next</p>')
            );
        });
    }
});

test("a table column selection leaves the cells between its rows alone", async () => {
    const link = (href, text) => '<a href="' + href + '">' + text + "</a>";
    const table = (a, b, c, d) =>
        "<table><tbody><tr><td>" + a + "</td><td>" + b + "</td></tr><tr><td>" + c +
        "</td><td>" + d + "</td></tr></tbody></table>";
    const original = table(link(OLD, "a"), link(OLD, "b"), "c", link(OLD, "d"));

    // The left column: in document order, cell b sits between its two cells.
    const choose = (view) => {
        const cells = [];
        view.state.doc.descendants((node, pos) => {
            if (node.type.name == "table_cell") cells.push(pos);
        });
        view.dispatch(
            view.state.tr.setSelection(CellSelection.create(view.state.doc, cells[0], cells[2]))
        );
    };

    await withEditor(original, async (view) => {
        choose(view);
        button().click();
        await save(NEW);
        assert.equal(
            current(),
            stored(table(link(NEW, "a"), link(OLD, "b"), link(NEW, "c"), link(OLD, "d")))
        );
    });
    await withEditor(original, async (view) => {
        choose(view);
        button().click();
        await remove();
        assert.equal(current(), stored(table("a", link(OLD, "b"), "c", link(OLD, "d"))));
    });
});

test("Ctrl-K edits the link too, and the button says what it will do", async () => {
    await withEditor(mixedContent(OLD), async (view) => {
        select(view, before(view, "x"));
        assert.equal(button().title, "Link");
        select(view, after(view, "bo"));
        assert.equal(button().title, "Edit link");
        assert.equal(button().hasAttribute("aria-pressed"), false);

        const event = new window.KeyboardEvent("keydown", {
            key: "k",
            ctrlKey: true,
            cancelable: true,
        });
        assert.ok(view.someProp("handleKeyDown", (handler) => handler(view, event)));
        assert.equal(input().value, OLD);
        await escape();
        assert.equal(current(), stored(mixedContent(OLD)));
    });
});
