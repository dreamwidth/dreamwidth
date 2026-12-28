// t/browser/abstractia-comment-lists.js
//
// Measure list indentation in the stylesheet supplied by t/s2-abstractia-comment-lists.t.
//
// Authors:
//      SAPHID <saphid@users.noreply.github.com>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself.  For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const { launch } = require("./lib/browser");

function comment(list, icon) {
    const image = icon ? '<a href="#"><img width="100" height="100" alt=""></a>' : "";
    const start = list === "ol" ? ' start="10"' : "";
    return `<div class="comment-wrapper ${icon ? "has" : "no"}-userpic">
        <div class="comment"><div class="inner"><div class="contents"><div class="inner">
        <div class="userpic">${image}</div>
        <div class="comment-content"><${list}${start}><li>${"A long reply with several words. ".repeat(36)}</li></${list}></div>
        </div></div></div></div></div>`;
}

function measure(wrapper) {
    const icon = wrapper.querySelector(".userpic").getBoundingClientRect();
    const body = wrapper.querySelector(".comment-content").getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(wrapper.querySelector("li"));
    const lines = Array.from(range.getClientRects());
    const [first, second] = lines;
    return {
        indent: first.left - body.left,
        gap: first.left - icon.right,
        beside: first.top < icon.bottom && first.bottom > icon.top,
        below: lines.at(-1).top >= icon.bottom,
        lastIndent: lines.at(-1).left - body.left,
        wrap: second.left - first.left,
    };
}

async function main() {
    const css = fs.readFileSync(0, "utf8");
    const browser = await launch();
    try {
        const page = await browser.newPage();
        await page.setRequestInterception(true);
        page.on("request", request => request.abort());
        for (const list of ["ol", "ul"]) {
            await page.setContent(`<!doctype html><body class="page-entry one-column any-column">
                <div id="primary"><div class="inner"><div id="comments">
                ${comment(list, true)}${comment(list, false)}</div></div></div></body>`);
            await page.addStyleTag({ content: css });
            for (const width of [390, 450, 1000]) {
                await page.setViewport({ width, height: 900 });
                const label = `${list} at ${width}px`;
                const control = await page.$eval(".no-userpic", measure);
                const reply = await page.$eval(".has-userpic", measure);
                assert(control.indent > 0 && reply.below, `${label}: expected text below icon`);
                // The layout can move the entire list below the icon on a narrow screen.
                if (width >= 450) assert(reply.beside, `${label}: expected list beside icon`);
                if (reply.beside) {
                    assert(reply.gap >= control.indent - 1,
                        `${label}: only ${reply.gap}px for markers beside icon, expected ${control.indent}px`);
                }
                assert(Math.abs(reply.wrap) < 1, `${label}: wrapped line shifted ${reply.wrap}px`);
                assert(Math.abs(reply.lastIndent - control.indent) < 1,
                    `${label}: list stays narrow below the icon`);
            }
        }
    } finally {
        await browser.close();
    }
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
