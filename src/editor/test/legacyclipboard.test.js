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

const { AllSelection } = await import("prosemirror-state");
const { mount, unmount, getHTML } = await import("../src/index.js");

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

for (const profile of ["comment", "anon"]) {
    test(`${profile}: copy, cut and paste never put rich content into the page`, async () => {
        const textarea = document.body.appendChild(document.createElement("textarea"));
        textarea.id = "legacy-" + profile;
        textarea.value = '<p>words <img src="http://example.com/own.png"> more</p>';
        const { view, wrapper } = mount(textarea.id, { profile, fromFormat: "rte1" });

        // What the page holds besides the editor's own document.
        const foreign = (selector) =>
            Array.from(wrapper.querySelectorAll(selector)).filter(
                (el) => el != view.dom && !view.dom.contains(el)
            );

        for (const type of ["copy", "cut"]) {
            view.dispatch(view.state.tr.setSelection(new AllSelection(view.state.doc)));
            send(view, type);
            assert.deepEqual(foreign("img"), [], type + ": no image attached to the page");
            const [area] = foreign("textarea");
            assert.ok(area, type + ": the browser copies from a textarea");
            assert.match(area.value, /words .*own\.png.* more/);
            await settle();
        }
        assert.equal(getHTML(textarea.id).indexOf("words"), -1, "cut removed the selection");

        send(view, "paste");
        assert.deepEqual(foreign("[contenteditable=true]"), [], "no live rich capture");
        const [area] = foreign("textarea");
        assert.ok(area, "the paste is aimed at a textarea");
        area.value = "pasted <b>as text</b>";
        await settle();
        assert.match(getHTML(textarea.id), /pasted &lt;b&gt;as text&lt;\/b&gt;/);

        unmount(textarea.id);
        textarea.remove();
    });
}
