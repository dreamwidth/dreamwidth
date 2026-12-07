// src/editor/test/imageresize.test.js
//
// Drag-resizing: what a drag saves, and the cases where it must save nothing.
// jsdom does no layout, so a 640x480 picture and its editor box are stubbed in.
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
import { NodeSelection } from "prosemirror-state";
import { undo } from "prosemirror-history";
import { normalized } from "./helpers.js";

// What the layout engine would report for the picture.
let layout;
const realStyle = window.getComputedStyle.bind(window);
window.getComputedStyle = (el) => {
    if (el.nodeName != "IMG") return realStyle(el);
    const widthAttr = /^\d+$/.test(el.getAttribute("width")) && Number(el.getAttribute("width"));
    const heightAttr = Number(el.getAttribute("height"));
    const width = Math.min(widthAttr || (heightAttr * 4) / 3 || 640, layout.maxWidth);
    const height = heightAttr || (width * 3) / 4;
    return { width: width + "px", height: height + "px", cssFloat: layout.float, textAlign: "" };
};
globalThis.getComputedStyle = window.getComputedStyle;
window.PointerEvent = window.PointerEvent || window.MouseEvent;
Object.defineProperty(window.HTMLImageElement.prototype, "naturalWidth", { get: () => 640 });
window.HTMLImageElement.prototype.getBoundingClientRect = () => ({
    left: 10,
    top: layout.top,
    right: 650,
    bottom: layout.top + 480,
});

const { mount, unmount, getHTML, isDirty, flush } = await import("../src/index.js");

const IMG = "https://example.com/a.png";
const LINKED =
    '<p>before <a href="https://example.com/page" title="there">' +
    '<img src="' + IMG + '" alt="a" title="t" width="640" height="480"' +
    ' style="border: 1px solid red;" class="photo"></a> after</p>';

const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

// Runs body with an editor on the given HTML and its first image selected.
async function withImage(html, body) {
    layout = { float: "none", top: 10, maxWidth: Infinity };
    const textarea = document.createElement("textarea");
    textarea.id = "resize-test";
    textarea.value = html;
    document.body.appendChild(textarea);
    const { view } = mount("resize-test");
    view.dom.getBoundingClientRect = () => ({ left: 0, top: 0, right: 800, bottom: 600 });
    Object.defineProperty(view.dom, "clientWidth", { get: () => 800 });
    Object.defineProperty(view.dom, "clientHeight", { get: () => 600 });
    let pos = null;
    view.state.doc.descendants((node, at) => {
        if (pos == null && node.type.name == "image") pos = at;
    });
    view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, pos)));
    await tick();
    const handle = document.querySelector(".dw-editor-resize");
    try {
        await body({ view, textarea, handle, pos, img: () => view.nodeDOM(pos) });
    } finally {
        unmount("resize-test");
        textarea.remove();
    }
}

function pointer(on, type, x, y) {
    const event = new window.MouseEvent(type, {
        clientX: x,
        clientY: y,
        button: 0,
        bubbles: true,
        cancelable: true,
    });
    Object.defineProperty(event, "pointerId", { value: 1 });
    on.dispatchEvent(event);
}

// Press on the handle and move by (dx, dy), leaving the button down.
function press(handle, dx, dy) {
    pointer(handle, "pointerdown", 650, 490);
    pointer(handle, "pointermove", 650 + dx, 490 + dy);
}
const release = (handle, dx, dy) => pointer(handle, "pointerup", 650 + dx, 490 + dy);

const sizeOf = (img) => [img.getAttribute("width"), img.getAttribute("height")];

test("a drag previews, then saves one proportional change that one undo reverts", async () => {
    await withImage(LINKED, async ({ view, handle, img }) => {
        // An edit just before, which undoing the resize must leave in place.
        view.dispatch(view.state.tr.insertText("!", view.state.selection.to));
        const typed = getHTML("resize-test");
        assert.equal(handle.hidden, false);

        press(handle, -320, 0);
        assert.deepEqual(sizeOf(img()), ["320", "240"], "previewed on the image");
        assert.equal(getHTML("resize-test"), typed, "but not saved yet");

        release(handle, -320, 0);
        assert.equal(
            normalized(getHTML("resize-test")),
            normalized(typed.replace('width="640" height="480"', 'width="320" height="240"'))
        );
        assert.ok(view.state.selection instanceof NodeSelection, "the image stays selected");

        undo(view.state, view.dispatch);
        assert.equal(getHTML("resize-test"), typed);
    });
});

test("a tap, Escape, a cancelled pointer or a drag back to the start changes nothing", async () => {
    const endings = {
        tap: (handle) => {
            pointer(handle, "pointerdown", 650, 490);
            release(handle, 0, 0);
        },
        escape: (handle) => {
            press(handle, 100, 0);
            document.dispatchEvent(
                new window.KeyboardEvent("keydown", { key: "Escape", cancelable: true })
            );
            release(handle, 100, 0);
        },
        cancelled: (handle) => {
            press(handle, 100, 0);
            pointer(handle, "pointercancel", 750, 490);
            release(handle, 100, 0);
        },
        "back to the start": (handle) => {
            press(handle, 100, 0);
            release(handle, 0, 0);
        },
    };
    for (const [name, end] of Object.entries(endings)) {
        await withImage(LINKED, async ({ textarea, handle, img }) => {
            end(handle);
            flush("resize-test");
            assert.equal(isDirty("resize-test"), false, name);
            assert.equal(textarea.value, LINKED, name);
            assert.deepEqual(sizeOf(img()), ["640", "480"], name);
        });
    }
});

test("an image removed during a drag stays removed", async () => {
    await withImage(LINKED, async ({ view, handle }) => {
        press(handle, 100, 0);
        view.dispatch(view.state.tr.deleteSelection());
        const after = getHTML("resize-test");
        release(handle, 100, 0);
        assert.equal(getHTML("resize-test"), after);
        assert.doesNotMatch(after, /<img/);
    });
});

test("a resize writes only the sides the image sets, or else the width", async () => {
    for (const [before, after] of [
        ["", ' width="800"'],
        [' width="640"', ' width="800"'],
        [' height="480"', ' height="600"'],
        [' width="50%"', ' width="800"'],
    ]) {
        await withImage('<p><img src="' + IMG + '"' + before + "></p>", async ({ handle }) => {
            press(handle, 160, 0);
            release(handle, 160, 0);
            assert.equal(
                normalized(getHTML("resize-test")),
                normalized('<p><img src="' + IMG + '"' + after + "></p>")
            );
        });
    }
});

test("a CSS width constraint limits both dimensions proportionally", async () => {
    const html = LINKED.replace("border: 1px solid red;", "border: 1px solid red; max-width: 704px;");
    await withImage(html, async ({ handle, img }) => {
        layout.maxWidth = 704;
        press(handle, 160, 0);
        assert.deepEqual(sizeOf(img()), ["704", "528"]);
        release(handle, 160, 0);
        assert.equal(
            normalized(getHTML("resize-test")),
            normalized(html.replace('width="640" height="480"', 'width="704" height="528"'))
        );
    });
});

test("an image floated right grows as its left corner is dragged outward", async () => {
    await withImage('<p><img src="' + IMG + '" style="float: right;"></p>', async ({ handle }) => {
        layout.float = "right";
        press(handle, -160, 0);
        release(handle, -160, 0);
        assert.match(getHTML("resize-test"), /width="800"/);
    });
});

test("an image whose own style sets its size has no handle; other styles don't matter", async () => {
    for (const [style, offered] of [
        ["width: 50%", false],
        ["height: 10em", false],
        ["inline-size: 200px", false],
        ["block-size: 10em", false],
        ["width: auto", false],
        ["height: auto", true],
        ["max-width: 100%; float: left; border: 2px solid", true],
    ]) {
        const html = '<p><img src="' + IMG + '" style="' + style + ';"></p>';
        await withImage(html, async ({ handle }) => {
            assert.equal(!handle.hidden, offered, style);
        });
    }
});

test("the handle hides while the corner is scrolled out of the editor", async () => {
    await withImage(LINKED, async ({ view, handle }) => {
        layout.top = 300;
        view.dom.dispatchEvent(new window.Event("scroll"));
        await tick();
        assert.equal(handle.hidden, true);
        layout.top = 10;
        view.dom.dispatchEvent(new window.Event("scroll"));
        await tick();
        assert.equal(handle.hidden, false);
    });
});
