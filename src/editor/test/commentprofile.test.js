// src/editor/test/commentprofile.test.js
//
// htdocs/js/pages/comment/editor.js: a commenter the server will treat as
// anonymous (LJ::Talk::treat_as_anon) gets the anonymous editor, which doesn't
// offer table controls (the server drops an anonymous comment's tables). And
// coming back to the page, text the browser puts back in the form is what the
// editor shows, unless the poster has typed in the editor since.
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
import "./helpers.js";

window.Range.prototype.getClientRects = () => [];
window.Range.prototype.getBoundingClientRect = () => ({ top: 0, left: 0, right: 0, bottom: 0 });
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
globalThis.DWEditor = window.DWEditor = await import("../src/index.js");

const glue = readFileSync(
    new URL("../../../htdocs/js/pages/comment/editor.js", import.meta.url),
    "utf8"
);
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

// A reply form that comes up in rich text, for a commenter posting as
// `usertype` to `journal`, with the editor's assets arriving.
async function replyForm({ usertype, journal, linkJournals }) {
    await tick();
    if (window.DWEditor.isActive("body")) window.DWEditor.unmount("body");
    document.head.textContent = "";
    document.body.textContent = "";
    window.fetch = async () => ({ ok: true, json: async () => ({ strings: {}, icons: {} }) });
    document.body.innerHTML =
        '<form id="qrform"><script type="application/json" data-dw-comment-editor></script>' +
        `<input type="hidden" name="usertype" value="${usertype}">` +
        `<input type="hidden" name="journal" value="${journal}">` +
        '<div><textarea name="body" id="body"></textarea></div>' +
        '<select name="prop_editor"><option>html_casual1</option><option>rte1</option>' +
        "</select></form>";
    document.querySelector("script[data-dw-comment-editor]").textContent = JSON.stringify({
        strings: {},
        resources: "/resources",
        allowedTags: ["p", "table", "tr", "td"],
        circleUrl: "",
        linkJournals,
        js: "/editor.js",
        css: "/editor.css",
    });
    document.querySelector("select").value = "rte1";
    (0, eval)(glue);
    document.head.querySelectorAll("script, link").forEach((el) => el.onload());
    await tick();
    assert.ok(window.DWEditor.isActive("body"), "rich text came up");
    return document.querySelector("form");
}

// Whether the toolbar offers tables.
const offersTables = () => !!document.querySelector(".dw-editor-dropdown-table");

test("an OpenID commenter gets tables only on journals that give them access", async () => {
    const form = await replyForm({
        usertype: "cookieuser",
        journal: "stranger",
        linkJournals: ["friend"],
    });
    assert.equal(offersTables(), false);

    // quick reply moving to an entry on a journal that does
    form.querySelector('input[name="journal"]').value = "friend";
    form.dispatchEvent(new window.Event("dw-retarget"));
    assert.equal(offersTables(), true);
});

test("a commenter signing in with OpenID on the form gets the anonymous editor", async () => {
    await replyForm({ usertype: "openid", journal: "friend", linkJournals: null });
    assert.equal(offersTables(), false);
});

test("a commenter logged in with their own account gets tables anywhere", async () => {
    await replyForm({ usertype: "cookieuser", journal: "stranger", linkJournals: null });
    assert.equal(offersTables(), true);
});

test("coming back to the page, the text the browser put back is kept", async () => {
    // A reply form in casual HTML, switched to rich text: the editor converts
    // the text, so it holds a document the box doesn't have yet.
    await tick();
    if (window.DWEditor.isActive("body")) window.DWEditor.unmount("body");
    document.head.textContent = "";
    document.body.textContent = "";
    window.fetch = async () => ({ ok: true, json: async () => ({ strings: {}, icons: {} }) });
    document.body.innerHTML =
        '<form id="qrform"><script type="application/json" data-dw-comment-editor></script>' +
        '<input type="hidden" name="usertype" value="cookieuser">' +
        '<div><textarea name="body" id="body">first draft</textarea></div>' +
        '<select name="prop_editor"><option>html_casual1</option><option>rte1</option>' +
        "</select></form>";
    document.querySelector("script[data-dw-comment-editor]").textContent = JSON.stringify({
        strings: {},
        resources: "/resources",
        allowedTags: ["p"],
        circleUrl: "",
        linkJournals: null,
        js: "/editor.js",
        css: "/editor.css",
    });
    (0, eval)(glue);
    const select = document.querySelector("select");
    select.value = "rte1";
    select.dispatchEvent(new window.Event("change"));
    document.head.querySelectorAll("script, link").forEach((el) => el.onload());
    await tick();
    await tick();
    assert.ok(window.DWEditor.isActive("body"), "rich text came up");

    // The browser refills the box with a later draft, then shows the page.
    const textarea = document.querySelector("textarea");
    textarea.value = "<p>second draft</p>";
    window.dispatchEvent(new window.Event("pageshow"));

    assert.ok(window.DWEditor.isActive("body"));
    assert.match(document.querySelector(".ProseMirror").textContent, /second draft/);
    window.DWEditor.flush("body");
    assert.match(textarea.value, /second draft/);
    assert.doesNotMatch(textarea.value, /first draft/);
});
