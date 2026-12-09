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
import { changeLinks, linkSelection, selectedLinks } from "../src/link.js";

const { mount, unmount, getHTML, isDirty, flush, setProfile } = await import("../src/index.js");
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
// A new link scrolls to the selection, and jsdom has no layout to measure.
window.Range.prototype.getClientRects = () => [];
window.Range.prototype.getBoundingClientRect = () => ({ top: 0, bottom: 0, left: 0, right: 0 });

// Runs body with an editor on the given HTML, then takes it down.
async function withEditor(html, body, options) {
    const textarea = document.createElement("textarea");
    textarea.id = "link-test";
    textarea.value = html;
    document.body.appendChild(textarea);
    const { view } = mount("link-test", options);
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
    // Each linked cell's link has an id, which a change to the whole of it keeps.
    const link = (href, text) => '<a href="' + href + '" id="' + text + '">' + text + "</a>";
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
            stored(table(link(NEW, "a"), link(OLD, "b"), to(NEW, "c"), link(OLD, "d")))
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

// The tests below compare what is stored character for character: parsing it
// first would pull nested anchors apart and hide them.
function assertStored(expected, message) {
    const html = getHTML("link-test");
    assert.equal(html, expected, message);
    assert.equal(roundTrip(html), expected, "reloads unchanged");
}

function undoneStored(view) {
    let html = null;
    undo(view.state, (tr) => (html = exportHTML(schema, view.state.apply(tr).doc)));
    return html;
}

const to = (href, text) => '<a href="' + href + '">' + text + "</a>";

// Named text, an empty anchor, one inside formatting, and one kept verbatim
// inside other markup.
const NAMED = '<a name="here">named</a>';
const EMPTY = '<a name="empty"></a>';
const INNER = '<em><a name="inner">deep</a></em>';
const WRAPPED = '<em><span class="w"><a name="wrapped"><strong>in</strong></a></span></em>';
const AROUND_RAW = '<a name="around-raw">text<wbr>more text</a>';

test("a URL change across anchors goes round them", async () => {
    const html =
        "<p>" + to(OLD, "link") + " a " + NAMED + " b " + EMPTY + " c " + INNER + " d " +
        WRAPPED + " e " + AROUND_RAW + " f</p>";
    await withEditor(html, async (view) => {
        assert.equal(getHTML("link-test"), html);
        select(view, after(view, "li"), after(view, " f"));
        button().click();
        await save(NEW);
        assertStored(
            "<p>" + to(OLD, "li") + to(NEW, "nk") + to(NEW, " a ") + NAMED + to(NEW, " b ") +
                EMPTY +
                to(NEW, " c ") + INNER + to(NEW, " d ") + WRAPPED + to(NEW, " e ") +
                AROUND_RAW + to(NEW, " f") + "</p>"
        );
        assert.equal(undoneStored(view), html);
    });
});

test("a new link across anchors goes round them, still leaving out space at the ends", async () => {
    const html = "<p>x one " + NAMED + " two " + EMPTY + " three y</p>";
    await withEditor(html, async (view) => {
        select(view, after(view, "x"), before(view, "y"));
        button().click();
        await save(NEW);
        assertStored(
            "<p>x " + to(NEW, "one ") + NAMED + to(NEW, " two ") + EMPTY + to(NEW, " three") +
                " y</p>"
        );
        assert.equal(undoneStored(view), html);
    });

    // Nothing but an anchor: there is nothing to link.
    await withEditor(html, async (view) => {
        select(view, before(view, "named"), after(view, "named"));
        button().click();
        await save(NEW);
        assert.equal(getHTML("link-test"), html);
        assert.equal(undoDepth(view.state), 0);
        assert.equal(isDirty("link-test"), false);
    });
});

const identified = (href, ids, text) =>
    '<a href="' + href + '" title="T"' + ids + ' class="c">' + text + "</a>";
const IDS = ' id="i" name="n"';
const ORIGINAL =
    "<p>head " + identified(OLD, IDS, "one <strong>two</strong> three") + " tail</p>";

test("splitting a link leaves its id and name on the piece where it started", async () => {
    const cases = [
        {
            name: "changing the start",
            select: (view) => select(view, before(view, "ad "), after(view, "tw")),
            href: NEW,
            expected:
                "<p>he" + to(NEW, "ad ") + identified(NEW, IDS, "one <strong>tw</strong>") +
                identified(OLD, "", "<strong>o</strong> three") + " tail</p>",
        },
        {
            name: "changing the end",
            select: (view) => select(view, after(view, "tw"), after(view, " ta")),
            href: NEW,
            expected:
                "<p>head " + identified(OLD, IDS, "one <strong>tw</strong>") +
                identified(NEW, "", "<strong>o</strong> three") + to(NEW, " ta") + "il</p>",
        },
        {
            name: "a selection reaching out of the link, given the URL it has",
            select: (view) => select(view, after(view, "tw"), after(view, " ta")),
            href: OLD,
            expected:
                "<p>head " + identified(OLD, IDS, "one <strong>two</strong> three") +
                to(OLD, " ta") + "il</p>",
        },
    ];
    for (const c of cases) {
        await withEditor(ORIGINAL, async (view) => {
            c.select(view);
            const doc = view.state.doc;
            button().click();
            await save(c.href);
            assertStored(c.expected, c.name);
            assert.equal(exportHTML(schema, doc), ORIGINAL, c.name + ": old document intact");
            assert.equal(undoneStored(view), ORIGINAL, c.name + ": one undo");
        });
    }
});


test("formatting boundaries do not multiply the steps for adding or changing links", async () => {
    const counts = [];
    for (const body of ["ab".repeat(32), "a<strong>b</strong>".repeat(32)]) {
        await withEditor("<p>" + body + " tail</p>", async (view) => {
            select(view, 1, before(view, " tail"));
            counts.push(linkSelection(view.state, NEW).steps.length);
        });
        await withEditor("<p>" + identified(OLD, IDS, "start " + body) + " tail</p>", async (view) => {
            select(view, after(view, "start "), after(view, " tail"));
            const { state } = view;
            counts.push(changeLinks(state, selectedLinks(state), NEW).steps.length);
        });
    }
    assert.deepEqual(counts.slice(2), counts.slice(0, 2));
});

test("the add-link dialog preserves the existing selection-change behavior", async () => {
    const html = "<p>plain " + to(OLD, "linked") + "</p>";
    await withEditor(html, async (view) => {
        select(view, before(view, "plain"), after(view, "plain"));
        button().click();
        select(view, before(view, "linked"), after(view, "linked"));
        await save(NEW);
        assertStored("<p>plain linked</p>");
    });
});

// Two links alike in every attribute, saved as two elements because only one is
// wrapped. Formatting inside the wrapped one doesn't end it. An href of false
// gives the text unlinked.
const wrap = (links) => '<span class="caption">' + links + "</span>";
const linked = (href, text) => (href ? to(href, text) : text);
const wrapped = (href) => wrap(linked(href, "one <strong>two</strong>"));
const plain = (href) => linked(href, "three");

test("a link ends where what's wrapped around it changes", async () => {
    const orders = [
        { html: (a, b) => "<p>" + wrapped(a) + plain(b) + "</p>", texts: ["on", "thr"] },
        { html: (a, b) => "<p>" + plain(a) + wrapped(b) + "</p>", texts: ["thr", "on"] },
    ];
    for (const { html, texts } of orders) {
        for (const [i, text] of texts.entries()) {
            // The expected entry with the link around `text` changed to href.
            const only = (href) => (i == 0 ? html(href, OLD) : html(OLD, href));
            for (const [act, expected] of [
                [() => save(NEW), only(NEW)],
                [remove, only(false)],
            ]) {
                await withEditor(html(OLD, OLD), async (view) => {
                    assert.equal(getHTML("link-test"), html(OLD, OLD));
                    select(view, after(view, text));
                    button().click();
                    await act();
                    assertStored(expected);
                    assert.equal(undoneStored(view), html(OLD, OLD));
                });
            }
        }
    }
});

test("where two such links meet, the cursor is in neither and a selection takes the next", async () => {
    const html = (a, b) => "<p>" + wrapped(a) + plain(b) + "</p>";
    const seam = (view) => before(view, "three");

    await withEditor(html(OLD, OLD), async (view) => {
        select(view, seam(view));
        assert.equal(button().title, "Link");
        button().click();
        assert.equal(input().value, "");
        assert.equal(removeButton(), null);
        await save(NEW);
        assertStored("<p>" + wrapped(OLD) + to(NEW, NEW) + plain(OLD) + "</p>");
    });

    await withEditor(html(OLD, OLD), async (view) => {
        select(view, seam(view), seam(view) + 2);
        button().click();
        assert.equal(input().value, OLD);
        await save(NEW);
        assertStored(html(OLD, NEW));
    });

    // Reaching into both, it changes only what's selected of each.
    await withEditor(html(OLD, OLD), async (view) => {
        select(view, after(view, "on"), after(view, "thr"));
        button().click();
        assert.equal(input().value, "");
        await save(NEW);
        assertStored(
            "<p>" + wrap(to(OLD, "on") + to(NEW, "e <strong>two</strong>")) + to(NEW, "thr") +
                to(OLD, "ee") + "</p>"
        );
    });
});

test("splitting two such links repairs the id and name of each", async () => {
    const named = (href, text) => '<a href="' + href + '" name="n">' + text + "</a>";
    const html = "<p>" + wrap(named(OLD, "onetwo")) + named(OLD, "threefour") + "</p>";
    await withEditor(html, async (view) => {
        select(view, after(view, "one"), after(view, "three"));
        button().click();
        await save(NEW);
        assertStored(
            "<p>" + wrap(named(OLD, "one") + to(NEW, "two")) + named(NEW, "three") +
                to(OLD, "four") + "</p>"
        );
        assert.equal(undoneStored(view), html);
    });
});

test("a URL added inside a named anchor goes after it, leaving the anchor whole", async () => {
    const anchor = '<a name="here" class="k">na<strong>me</strong>d text</a>';
    const html = "<p>a " + anchor + " z</p>";
    const url = to(NEW, NEW);
    const cases = {
        "in its text": [(view) => after(view, "n"), anchor + url],
        "before formatting in it": [(view) => after(view, "na"), anchor + url],
        "after formatting in it": [(view) => after(view, "me"), anchor + url],
        "at its start": [(view) => before(view, "na"), url + anchor],
        "at its end": [(view) => after(view, "d text"), anchor + url],
    };
    for (const [name, [at, expected]] of Object.entries(cases)) {
        await withEditor(html, async (view) => {
            select(view, at(view));
            button().click();
            await save(NEW);
            assertStored("<p>a " + expected + " z</p>", name);
            assert.ok(view.state.selection.empty, name);
            const { nodeBefore } = view.state.selection.$from;
            assert.equal(nodeBefore.text, NEW, name + ": cursor after the URL");
            assert.equal(undoneStored(view), html, name + ": one undo");
        });
    }

    // An anchor sitting inside formatting.
    await withEditor("<p><em><a name=\"inner\">deep</a></em> z</p>", async (view) => {
        select(view, after(view, "de"));
        button().click();
        await save(NEW);
        assertStored('<p><em><a name="inner">deep</a></em>' + url + " z</p>");
    });
});

// Two links alike in every attribute, right up against each other.
const pair = (a, b) => "<p>" + linked(a, "left") + linked(b, "right") + "</p>";

test("links alike in every attribute stay two, and one can be removed", async () => {
    await withEditor(pair(OLD, OLD), async (view) => {
        assertStored(pair(OLD, OLD));
        select(view, before(view, "right"));
        assert.equal(button().title, "Link", "the cursor between them is in neither");
        select(view, after(view, "ri"));
        button().click();
        await remove();
        assertStored(pair(OLD, false));
        assert.equal(undoneStored(view), pair(OLD, OLD));
    });
});

test("changing a link to its neighbour's URL doesn't join them", async () => {
    for (const [text, original] of [
        ["le", pair(OLD, NEW)],
        ["ri", pair(NEW, OLD)],
    ]) {
        await withEditor(original, async (view) => {
            select(view, after(view, text));
            button().click();
            await save(NEW);
            assertStored(pair(NEW, NEW));
            assert.equal(undoneStored(view), original);
            select(view, after(view, "ri"));
            button().click();
            await remove();
            assertStored(pair(NEW, false));
        });
    }
});

test("giving two links the URL they already have records nothing", async () => {
    await withEditor(pair(OLD, OLD), async (view) => {
        select(view, after(view, "le"), after(view, "ri"));
        button().click();
        await save(OLD);
        assertStored(pair(OLD, OLD));
        assert.equal(undoDepth(view.state), 0);
        assert.equal(isDirty("link-test"), false);
    });
});

test("a piece split off a link stays its own when given the old URL back", async () => {
    await withEditor("<p>" + to(OLD, "one two") + " tail</p>", async (view) => {
        select(view, before(view, "two"), after(view, " ta"));
        button().click();
        await save(NEW);
        assertStored("<p>" + to(OLD, "one ") + to(NEW, "two") + to(NEW, " ta") + "il</p>");
        select(view, after(view, "tw"));
        button().click();
        await save(OLD);
        assertStored("<p>" + to(OLD, "one ") + to(OLD, "two") + to(NEW, " ta") + "il</p>");
    });
});

test("splitting two identical named links keeps each name on its own first piece", async () => {
    const named = (href, text) => '<a href="' + href + '" name="n">' + text + "</a>";
    const html = "<p>" + named(OLD, "onetwo") + named(OLD, "threefour") + "</p>";
    await withEditor(html, async (view) => {
        select(view, after(view, "one"), after(view, "three"));
        button().click();
        await save(NEW);
        assertStored(
            "<p>" + named(OLD, "one") + to(NEW, "two") + named(NEW, "three") + to(OLD, "four") +
                "</p>"
        );
        assert.equal(undoneStored(view), html);
    });
});

test("new links either side of an anchor or a wrapper stay two once it is gone", async () => {
    await withEditor("<p>one" + NAMED + "two</p>", async (view) => {
        select(view, before(view, "one"), after(view, "two"));
        button().click();
        await save(NEW);
        view.dispatch(view.state.tr.delete(before(view, "named"), after(view, "named")));
        assertStored("<p>" + to(NEW, "one") + to(NEW, "two") + "</p>");
    });

    await withEditor("<p>" + wrap("one") + "two</p>", async (view) => {
        select(view, before(view, "one"), after(view, "two"));
        button().click();
        await save(NEW);
        view.dispatch(view.state.tr.removeMark(1, after(view, "one"), schema.marks.html_mark));
        assertStored("<p>" + to(NEW, "one") + to(NEW, "two") + "</p>");
    });
});

const paste = (view, text) => view.pasteText(text, new window.Event("paste"));

test("plain text pasted into a link becomes part of that link and not its twin", async () => {
    await withEditor(pair(OLD, OLD), async (view) => {
        select(view, after(view, "le"));
        paste(view, "XY");
        assertStored("<p>" + to(OLD, "leXYft") + to(OLD, "right") + "</p>");
        select(view, after(view, "ri"));
        paste(view, "one\ntwo");
        const lines = [to(OLD, "leXYft") + to(OLD, "rione"), to(OLD, "twoght")];
        assertStored("<p>" + lines.join("</p>\n\n<p>") + "</p>");
    });
});

test("plain paste into a wrapped, named link keeps URL and title, anonymous too", async () => {
    // As ProseMirror has always pasted it: without the name or the wrapper.
    const bare = (text) => '<a href="' + OLD + '" title="T">' + text + "</a>";
    const full = (text) =>
        wrap('<a href="' + OLD + '" title="T" name="n">' + text + "</a>");
    for (const anonymous of [false, true]) {
        await withEditor(
            "<p>" + full("abcd") + "</p>",
            async (view) => {
                if (anonymous) setProfile("link-test", "anon");
                select(view, after(view, "ab"));
                paste(view, "XY");
                assertStored("<p>" + full("ab") + bare("XY") + full("cd") + "</p>");
                select(view, after(view, "X"));
                paste(view, "1\n2");
                assertStored(
                    "<p>" + full("ab") + bare("X1") + "</p>\n\n<p>" + bare("2Y") + full("cd") +
                        "</p>"
                );
            },
            { profile: "comment" }
        );
    }
});

test("a link pasted as HTML is a new link, even beside the one it was copied from", async () => {
    await withEditor("<p>" + to(OLD, "abc") + "</p>", async (view) => {
        select(view, before(view, "abc"), after(view, "abc"));
        const { dom } = view.serializeForClipboard(view.state.selection.content());
        select(view, after(view, "abc"));
        view.pasteHTML(dom.innerHTML, new window.Event("paste"));
        assertStored("<p>" + to(OLD, "abc") + to(OLD, "abc") + "</p>");
    });
});
