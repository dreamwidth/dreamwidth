// src/editor/test/image.test.js
//
// Image sizes: new images take the sizes given, and an image already in the
// entry can be changed without losing anything the dialog doesn't show.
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
import { normalized } from "./helpers.js";

const { mount, unmount, getHTML, isDirty, flush, insertImage } = await import("../src/index.js");
// Used to scroll the changed image into view once the editor has focus.
globalThis.getComputedStyle = window.getComputedStyle.bind(window);

const LINKED =
    '<p>before <a href="https://example.com/page" title="there">' +
    '<img src="https://example.com/a.png" alt="a" title="t" width="640" height="480"' +
    ' style="float: left; width: 50%;" class="photo"></a> after</p>';

// Runs body with an editor on the given HTML, then takes it down.
async function withEditor(html, body, opts) {
    const textarea = document.createElement("textarea");
    textarea.id = "image-test";
    textarea.value = html;
    document.body.appendChild(textarea);
    const { view } = mount("image-test", opts);
    try {
        await body(view, textarea);
    } finally {
        unmount("image-test");
        textarea.remove();
    }
}

function imagePositions(view) {
    const found = [];
    view.state.doc.descendants((node, pos) => {
        if (node.type.name == "image") found.push(pos);
    });
    return found;
}

function select(view, pos) {
    view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, pos)));
}

const toolbarImage = () => document.querySelector(".dw-editor-button-image").click();
const dialog = () => document.querySelector(".dw-editor-dialog");
const field = (name) => dialog().querySelector("input[name=" + name + "]");
const values = () => ["src", "alt", "width", "height"].map((name) => field(name).value);

function type(name, value) {
    field(name).value = value;
    field(name).dispatchEvent(new window.Event("input", { bubbles: true }));
}

// The dialog resolves a tick after it closes.
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

async function press(selector) {
    dialog().querySelector(selector).click();
    await settled();
}
const save = () => press("button[type=submit]");
const cancel = () => press("button[type=button]");

function keydown(view, key) {
    const event = new window.KeyboardEvent("keydown", { key: key, cancelable: true });
    return view.someProp("handleKeyDown", (handler) => handler(view, event)) || false;
}

test("an inserted image takes only the sizes given", async () => {
    await withEditor("", (view) => {
        insertImage("image-test", { src: "https://example.com/a.png", width: "300", height: "" });
        assert.equal(
            normalized(getHTML("image-test")),
            normalized('<p><img src="https://example.com/a.png" width="300"></p>')
        );
    });
    await withEditor("", async () => {
        toolbarImage();
        type("src", "https://example.com/b.png");
        type("height", "200");
        assert.equal(field("width").value, "", "a new image has no proportions to keep");
        await save();
        assert.equal(
            normalized(getHTML("image-test")),
            normalized('<p><img src="https://example.com/b.png" height="200"></p>')
        );
    });
});

test("changing one side of a selected image scales the other and keeps the rest", async () => {
    for (const [side, value] of [
        ["width", "320"],
        ["height", "240"],
    ]) {
        await withEditor(LINKED, async (view) => {
            select(view, imagePositions(view)[0]);
            toolbarImage();
            assert.deepEqual(values(), ["https://example.com/a.png", "a", "640", "480"]);
            type(side, value);
            await save();
            assert.equal(
                normalized(getHTML("image-test")),
                normalized(
                    LINKED.replace('width="640" height="480"', 'width="320" height="240"')
                )
            );
            assert.ok(view.state.selection instanceof NodeSelection, "the image stays selected");
        });
    }
});

test("proportional sizing keeps large whole pixels in decimal form", async () => {
    const html = '<p><img src="https://example.com/a.png" width="2" height="3"></p>';
    await withEditor(html, async (view) => {
        select(view, imagePositions(view)[0]);
        toolbarImage();
        type("width", "1000000000000000000001");
        await save();
        assert.equal(
            normalized(getHTML("image-test")),
            normalized(html.replace('width="2" height="3"',
                'width="1000000000000000000001" height="1500000000000000000002"'))
        );
    });
});

test("sides the author sets or clears are saved as given", async () => {
    const cases = [
        [
            [
                ["width", "320"],
                ["height", "480"],
            ],
            'width="320" height="480"',
        ],
        [[["width", ""]], 'height="480"'],
        [
            [
                ["height", ""],
                ["width", "100"],
            ],
            'width="100"',
        ],
        // Putting a side back makes the pair proportional again.
        [
            [
                ["width", "320"],
                ["width", "640"],
                ["height", "240"],
            ],
            'width="320" height="240"',
        ],
    ];
    for (const [typed, expected] of cases) {
        await withEditor(
            '<p><img src="https://example.com/a.png" width="640" height="480"></p>',
            async (view) => {
                select(view, imagePositions(view)[0]);
                toolbarImage();
                typed.forEach(([name, value]) => type(name, value));
                await save();
                assert.equal(
                    normalized(getHTML("image-test")),
                    normalized('<p><img src="https://example.com/a.png" ' + expected + "></p>")
                );
            }
        );
    }
});

test("a size that isn't in pixels stays unless changed, and implies no proportions", async () => {
    const html = '<p><img src="https://example.com/a.png" width="50%" height="480"></p>';
    await withEditor(html, async (view) => {
        select(view, imagePositions(view)[0]);
        toolbarImage();
        type("alt", "described");
        await save();
        assert.match(getHTML("image-test"), /width="50%"/);

        toolbarImage();
        type("height", "240");
        assert.equal(field("width").value, "50%");
        await save();
        assert.match(getHTML("image-test"), /width="50%" height="240"/);
    });
});

test("a size that isn't whole pixels is not accepted", async () => {
    await withEditor(LINKED, async (view, textarea) => {
        select(view, imagePositions(view)[0]);
        toolbarImage();
        for (const bad of ["0", "-5", "1.5", "20%", "wide"]) {
            type("width", bad);
            await press("button[type=submit]");
            assert.ok(dialog(), bad + " keeps the dialog open");
        }
        await cancel();
        assert.equal(textarea.value, LINKED);
    });
});

test("cancelling, or saving without changes, leaves the entry untouched", async () => {
    await withEditor(LINKED, async (view, textarea) => {
        select(view, imagePositions(view)[0]);
        toolbarImage();
        type("width", "10");
        await cancel();

        toolbarImage();
        assert.equal(field("width").value, "640", "reopening starts from the image again");
        await save();

        flush("image-test");
        assert.equal(isDirty("image-test"), false);
        assert.equal(textarea.value, LINKED);
    });
});

test("Enter edits a selected image and is left alone elsewhere", async () => {
    await withEditor(LINKED, async (view) => {
        select(view, imagePositions(view)[0]);
        assert.equal(keydown(view, "Enter"), true);
        assert.equal(field("width").value, "640");
        await cancel();

        view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 3)));
        keydown(view, "Enter");
        assert.equal(dialog(), null);
        assert.equal(view.state.doc.child(0).textContent, "be", "the paragraph was split");
    });
});

test("double-clicking an image edits that image, whatever was selected", async () => {
    const two =
        '<p><img src="https://example.com/1.png" width="10"></p>' +
        '<p><img src="https://example.com/2.png" width="20"></p>';
    await withEditor(two, async (view) => {
        const [first, second] = imagePositions(view);
        select(view, first);
        const node = view.state.doc.nodeAt(second);
        view.someProp("handleDoubleClickOn", (handler) =>
            handler(view, second, node, second, new window.MouseEvent("mousedown"), true)
        );
        assert.equal(field("src").value, "https://example.com/2.png");
        type("width", "40");
        await save();
        assert.equal(
            normalized(getHTML("image-test")),
            normalized(two.replace('width="20"', 'width="40"'))
        );
    });
});

test("the page's own dialog is handed the selected image to change", async () => {
    const opened = [];
    await withEditor(
        LINKED,
        (view) => {
            toolbarImage();
            select(view, imagePositions(view)[0]);
            toolbarImage();
            assert.equal(opened[0], undefined, "without an image selected, a new one");
            assert.equal(opened[1].values.width, "640");

            // The image is gone by the time the dialog saves: nothing happens.
            view.dispatch(view.state.tr.deleteSelection());
            const after = getHTML("image-test");
            assert.equal(opened[1].apply(Object.assign({}, opened[1].values, { alt: "x" })), false);
            assert.equal(getHTML("image-test"), after);
        },
        { onImage: (edit) => opened.push(edit) }
    );
});

// The built-in dialog (comments) has no alignment or spacing fields.
test("a dialog without alignment and spacing fields leaves them on the image", async () => {
    const html = '<p><img src="https://example.com/a.png" align="left" hspace="10" vspace="4"></p>';
    await withEditor(html, async (view, textarea) => {
        select(view, imagePositions(view)[0]);
        toolbarImage();
        type("alt", "a cat");
        await save();
        flush("image-test");
        for (const attr of ['alt="a cat"', 'align="left"', 'hspace="10"', 'vspace="4"']) {
            assert.ok(textarea.value.includes(attr), attr);
        }
    });
});

// The entry form's dialog edits the link around an image too.
test("an image's link and target change without losing the link's other attributes", async () => {
    let edit;
    const open = (view) => {
        select(view, imagePositions(view)[0]);
        toolbarImage();
    };
    const apply = (changes) => edit.apply(Object.assign({}, edit.values, changes));
    const html =
        '<p><a href="https://example.com/page" rel="me">text ' +
        '<img src="https://example.com/a.png"></a></p>';
    await withEditor(
        html,
        (view) => {
            open(view);
            apply({ target: "_blank" });
            assert.equal(
                normalized(getHTML("image-test")),
                normalized(html.replace('rel="me"', 'rel="me" target="_blank"')),
                "the whole link changes, and stays one link"
            );

            open(view);
            assert.equal(edit.values.target, "_blank");
            apply({ href: "" });
            assert.equal(
                normalized(getHTML("image-test")),
                normalized('<p>text <img src="https://example.com/a.png"></p>')
            );

            open(view);
            apply({ href: "https://example.com/new", target: "mine", alt: "a" });
            assert.equal(
                normalized(getHTML("image-test")),
                normalized(
                    '<p>text <a href="https://example.com/new" target="mine">' +
                        '<img src="https://example.com/a.png" alt="a"></a></p>'
                )
            );
        },
        { onImage: (opened) => (edit = opened) }
    );
});

test("a pasted image keeps the size its inline style gives it", async () => {
    // [pasted attributes, style, width and height the image ends up with]
    const cases = [
        ["", "width: 300px; height: 200.4px", "300", "200"],
        ['width="1024" height="768"', "width: 300px; height: auto", "300", null],
        ['width="1024" height="768"', "max-width: 500px", "500", null],
        ['width="200" height="100"', "max-width: 500px", "200", "100"],
        ["", "width: 100%; max-width: 500px", "500", null],
        ['width="640"', "width: 50%", "640", null],
        ['height="100"', "width: 300px", "300", "100"],
        ["", "width: 500px; max-width: 100%", "500", null],
    ];
    await withEditor("", (view) => {
        for (const [attrs, style, width, height] of cases) {
            // On its own, and in a styled block, which is read as an entry is.
            for (const [open, close] of [
                ["", ""],
                ['<div style="border: 1px solid">', "</div>"],
            ]) {
                const size = () => {
                    const { node } = view.state.selection;
                    return [node.attrs.width, node.attrs.height];
                };
                view.dispatch(view.state.tr.delete(0, view.state.doc.content.size));
                view.pasteHTML(
                    `${open}<img src="https://example.com/a.png" ${attrs} style="${style}">${close}`,
                    {}
                );
                select(view, imagePositions(view)[0]);
                assert.deepEqual(size(), [width, height], style);
                // A size still in the style would override an edited one.
                const out = getHTML("image-test");
                if (!style.includes("width: 50%"))
                    assert.doesNotMatch(out, /[" ](width|height):/, style);
                // A styled block keeps the image fitting a narrow space.
                if (open && style.includes("100%"))
                    assert.match(out, /max-width: 100%/, style);
            }
        }
    });
});
