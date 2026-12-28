// t/browser/inbox-folders.js
//
// Check folder navigation on narrow Inbox pages with and without JavaScript.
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
const { BASE, launch, createFixture, deleteFixture, login } = require("./lib/browser");

async function checkFolders(page, route, width) {
    const url = BASE + route + "?skin=lynx";
    const unread = "#esn_folder_unread";
    const visible = selector => page.$eval(selector, element => element.checkVisibility());

    await page.setViewport({ width, height: 800 });
    await page.setJavaScriptEnabled(false);
    await page.goto(url, { waitUntil: "networkidle2" });
    assert(await page.$("body.lynx #inbox"), "loaded the Lynx Inbox");
    assert(await visible(unread), "folder links are available without JavaScript");
    assert(!(await visible("#folder_btn")), "no inactive folder toggle");
    await Promise.all([page.waitForNavigation(), page.click(unread)]);
    assert.equal(new URL(page.url()).searchParams.get("view"), "unread");

    await page.setJavaScriptEnabled(true);
    await page.goto(url, { waitUntil: "networkidle2" });
    assert(!(await visible(unread)), "folders start collapsed with JavaScript");
    await page.click("#folder_btn");
    assert(await visible(unread), "the toggle reveals the folder links");
    await page.click("#folder_btn");
    assert(!(await visible(unread)), "the toggle collapses the folders again");
    console.log(`PASS: Lynx folder navigation on ${route} at ${width}px`);
}

(async () => {
    const browser = await launch();
    try {
        const fixture = createFixture("message-length");
        try {
            await browser.setCookie(...await login(browser, fixture.user, fixture.password));
            const page = await browser.newPage();
            await checkFolders(page, "/inbox", 360);
            await checkFolders(page, "/inbox/compose", 768);
        } finally {
            deleteFixture("message-length", fixture.user);
        }
    } finally {
        await browser.close();
    }
})().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
