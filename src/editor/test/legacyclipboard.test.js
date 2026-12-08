// src/editor/test/legacyclipboard.test.js
//
// Browsers whose clipboard API is there but doesn't work (old iOS here).
// ProseMirror then copies and pastes through the page itself, which a comment
// editor mustn't let happen: an anonymous commenter's images would load.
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
import { JSDOM } from "jsdom";

// The browser is sniffed as the editor's modules load, so it is all set up
// before they are imported (and helpers.js, which imports them, isn't used).
const dom = new JSDOM("<!doctype html><html><body></body></html>");
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
globalThis.getSelection = window.getSelection.bind(window); // ProseMirror's copy uses it
Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
        userAgent:
            "Mozilla/5.0 (iPhone; CPU iPhone OS 10_3 like Mac OS X) AppleWebKit/603.1.30 " +
            "(KHTML, like Gecko) Version/10.0 Mobile/14E277 Safari/602.1",
        vendor: "Apple Computer, Inc.",
        platform: "iPhone",
        maxTouchPoints: 5,
    },
});
Object.defineProperty(document.documentElement.style, "webkitFontSmoothing", { value: "" });
window.Range.prototype.getClientRects = () => [];
window.Range.prototype.getBoundingClientRect = () => ({ top: 0, left: 0, right: 0, bottom: 0 });

const { AllSelection, TextSelection } = await import("prosemirror-state");
const { mount, unmount, getHTML } = await import("../src/index.js");

let count = 0;
const settle = () => new Promise((resolve) => setTimeout(resolve, 80));

// A clipboard that looks usable.
const clipboard = () => ({
    getData: (type) =>
        type == "text/html" ? '<img src="http://example.com/pasted.png">' : "plain",
    setData: () => {},
    clearData: () => {},
});

function send(view, type) {
    const event = new window.Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", { value: clipboard() });
    view.dom.dispatchEvent(event);
}

// An editor holding value, with what the page holds besides its own document.
function legacyEditor(profile, value) {
    const textarea = document.body.appendChild(document.createElement("textarea"));
    textarea.id = "legacy-" + ++count;
    textarea.value = value;
    const { view, wrapper } = mount(textarea.id, { profile, fromFormat: "rte1" });
    const foreign = (selector) =>
        Array.from(wrapper.querySelectorAll(selector)).filter(
            (el) => el != view.dom && !view.dom.contains(el)
        );
    const done = () => {
        unmount(textarea.id);
        textarea.remove();
    };
    return { id: textarea.id, view, foreign, done };
}

const selectAll = (view) =>
    view.dispatch(view.state.tr.setSelection(new AllSelection(view.state.doc)));

const OWN = '<p>words <img src="http://example.com/own.png"> more</p>';

test("anon: copy and cut never put rich content into the page", async () => {
    const { id, view, foreign, done } = legacyEditor("anon", OWN);
    for (const type of ["copy", "cut"]) {
        selectAll(view);
        send(view, type);
        assert.deepEqual(foreign("img"), [], type + ": no image attached to the page");
        const [area] = foreign("textarea");
        assert.ok(area, type + ": the browser copies from a textarea");
        assert.match(area.value, /words .*own\.png.* more/);
        await settle();
    }
    assert.equal(getHTML(id).indexOf("words"), -1, "cut removed the selection");
    done();
});

test("comment: copy is left to ProseMirror", async () => {
    const { view, foreign, done } = legacyEditor("comment", OWN);
    selectAll(view);
    send(view, "copy");
    assert.deepEqual(foreign("textarea"), []);
    assert.equal(foreign("img").length, 1, "ProseMirror copies the markup itself");
    await settle();
    done();
});

test("anon: cut removes what was cut, whatever is selected afterwards", async () => {
    const { id, view, done } = legacyEditor("anon", "<p>first second</p>");
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1, 6)));
    send(view, "cut");
    const at = view.state.doc.textContent.indexOf("second") + 1;
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, at, at + 6)));
    await settle();
    assert.equal(view.state.doc.textContent.trim(), "second", getHTML(id));
    done();
});

for (const profile of ["comment", "anon"]) {
    test(`${profile}: paste never captures rich content in the page`, async () => {
        const { id, view, foreign, done } = legacyEditor(profile, "<p></p>");
        send(view, "paste");
        assert.deepEqual(foreign("[contenteditable=true]"), [], "no live rich capture");
        const [area] = foreign("textarea");
        assert.ok(area, "the paste is aimed at a textarea");
        area.value = "pasted <b>as text</b>";
        await settle();
        assert.match(getHTML(id), /pasted &lt;b&gt;as text&lt;\/b&gt;/);
        done();
    });
}
