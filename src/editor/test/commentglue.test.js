// src/editor/test/commentglue.test.js
//
// htdocs/js/pages/comment/editor.js when the editor can't be downloaded or
// mounted over the text: the format and the text must go on matching.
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
import { readFileSync } from "node:fs";
import { breakImport } from "./helpers.js";

window.Range.prototype.getClientRects = () => [];
window.Range.prototype.getBoundingClientRect = () => ({ top: 0, left: 0, right: 0, bottom: 0 });
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
globalThis.DWEditor = window.DWEditor = await import("../src/index.js");

const glue = readFileSync(
    new URL("../../../htdocs/js/pages/comment/editor.js", import.meta.url),
    "utf8"
);
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const SOURCE = "before\n<cut>inside</cut>";
breakImport();

// A comment form with the glue run over it, and its editor assets "arriving".
async function commentForm(format) {
    await tick(); // for jsdom to finish loading the page
    document.head.textContent = "";
    document.body.textContent = "";
    const config = JSON.stringify({
        strings: { converting: "converting", cancel: "cancel", convertFailed: "failed" },
        resources: "/resources",
        allowedTags: [],
        circleUrl: "",
        js: "/editor.js",
        css: "/editor.css",
    });
    const requests = [];
    const answer = { ok: true };
    window.fetch = async (url) => {
        requests.push(url);
        return { ok: answer.ok, json: async () => ({ strings: {}, icons: {} }) };
    };
    document.body.innerHTML =
        '<form><script type="application/json" data-dw-comment-editor></script>' +
        '<div><textarea name="body" id="body"></textarea></div>' +
        '<select name="prop_editor"><option>html_casual1</option><option>rte1</option>' +
        "</select></form>";
    document.querySelector("script[data-dw-comment-editor]").textContent = config;
    const textarea = document.querySelector("textarea");
    const select = document.querySelector("select");
    textarea.value = SOURCE;
    select.value = format;
    const alerts = [];
    window.alert = (message) => alerts.push(message);
    console.error = () => {}; // the glue logs the failure these tests cause

    (0, eval)(glue); // at global scope, as a script tag runs it
    const arrive = async () => {
        document.head.querySelectorAll("script, link").forEach((el) => el.onload());
        await tick();
    };
    return { textarea, select, alerts, arrive, answer, requests };
}

function choose(select, format) {
    select.value = format;
    select.dispatchEvent(new window.Event("change", { bubbles: true }));
}

function assertUnmounted(textarea) {
    assert.equal(textarea.value, SOURCE);
    assert.equal(textarea.style.display, "");
    assert.equal(textarea.readOnly, false);
    assert.equal(document.querySelector(".dw-editor, .dw-editor-busy"), null);
}

test("rich text waits for its labels, and can be tried again without them", async () => {
    const { textarea, select, alerts, arrive, answer, requests } =
        await commentForm("html_casual1");

    answer.ok = false;
    choose(select, "rte1");
    await arrive();
    assert.equal(select.value, "html_casual1");
    assertUnmounted(textarea);
    assert.deepEqual(alerts, ["failed"]);

    choose(select, "rte1");
    await arrive();
    assert.deepEqual(requests, ["/resources", "/resources"]);
});

test("switching to rich text that can't be mounted restores the old format", async () => {
    const { textarea, select, alerts, arrive } = await commentForm("html_casual1");

    // the first time, while the editor is still on its way
    choose(select, "rte1");
    await arrive();
    assert.equal(select.value, "html_casual1");
    assertUnmounted(textarea);
    assert.deepEqual(alerts, ["failed"]);

    // and again with it already loaded
    choose(select, "rte1");
    assert.equal(select.value, "html_casual1");
    assertUnmounted(textarea);
    assert.deepEqual(alerts, ["failed", "failed"]);
});

test("a form that comes up in rich text it can't mount keeps the box usable", async () => {
    const { textarea, select, alerts, arrive } = await commentForm("rte1");
    await arrive();
    assert.equal(select.value, "rte1");
    assertUnmounted(textarea);
    assert.deepEqual(alerts, ["failed"]);
});
