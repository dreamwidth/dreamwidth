// t/browser/tag-nav.js
//
// Check keyboard selection and dismissal of entry tag navigation.
//
// Authors:
//      SAPHID <saphid@users.noreply.github.com>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself. For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

"use strict";

const assert = require("node:assert/strict");
const { launch } = require("./lib/browser");

async function main() {
    const browser = await launch();
    try {
        const page = await browser.newPage();
        await page.setContent(`<!doctype html>
            <div class="tag"><span class="tag-text" data-journal="journal" data-ditemid="123">Tags</span>
                <ul><li><a rel="tag" href="#one">one</a></li>
                    <li><a rel="tag" href="#two">two</a></li></ul>
            </div>`);
        // Keep /go navigation in the fragment so we can inspect it without a server.
        await page.evaluate(() => { window.Site = { imgprefix: "", siteroot: "#" }; });
        await page.addStyleTag({ path: "htdocs/stc/lj_base.css" });
        for (const name of ["jquery-3.8.0", "jquery.ui.core", "jquery.ui.widget",
            "jquery.ui.position", "jquery.ui.button", "jquery.ui.dialog"]) {
            await page.addScriptTag({ path: "htdocs/js/jquery/" + name + ".js" });
        }
        await page.addScriptTag({ path: "htdocs/js/journals/jquery.tag-nav.js" });

        const trigger = ".tag-nav-trigger";
        const focused = selector => page.$eval(selector, el => el === document.activeElement);
        const disabled = () => page.$$eval("input[data-dir]", inputs => inputs.map(el => el.disabled));
        await page.waitForSelector(trigger);
        await page.focus(trigger);
        await page.keyboard.press("Enter");
        assert.deepEqual(await disabled(), [true, true], "no unfiltered jump before choosing a tag");
        assert.ok(await focused('a[href="#one"]'), "tag choices are reachable");
        await page.keyboard.press("Tab");
        await page.keyboard.press("Enter");
        assert.deepEqual(await disabled(), [false, false]);
        assert.ok(await focused('[data-dir="prev"]'), "arrows are reachable after selection");
        await page.keyboard.press("Tab");
        assert.ok(await focused('[data-dir="next"]'));
        await page.keyboard.press("Escape");
        assert.ok(await focused(trigger));
        assert.equal(await page.$eval(trigger, el => el.getAttribute("aria-expanded")), "false");

        // Reopen and deselect the second tag.
        await page.keyboard.press("Enter");
        await page.keyboard.press("Tab");
        await page.keyboard.press("Enter");
        assert.deepEqual(await disabled(), [true, true], "deselecting disables both arrows again");
        await page.keyboard.press("Escape");
        assert.ok(await focused(trigger), "Escape works from the tag list too");

        // Reopen, select the first tag and follow Next.
        await page.keyboard.press("Enter");
        await page.keyboard.press("Enter");
        await page.keyboard.press("Tab");
        await page.keyboard.press("Enter");
        const params = new URLSearchParams(await page.evaluate(() => location.hash.split("?")[1]));
        assert.equal(params.get("dir"), "next");
        assert.equal(params.get("redir_key"), "one");
    } finally {
        await browser.close();
    }
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
