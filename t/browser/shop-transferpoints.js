// t/browser/shop-transferpoints.js
//
// Check rendered link, button-label and field-error contrast in the Gradation
// transfer flow.
// Run with node t/browser/shop-transferpoints.js in the devcontainer after
// building static assets (see t/browser/README.md).
//
// Authors:
//     SAPHID <saphid@users.noreply.github.com>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself.  For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

"use strict";

const assert = require("node:assert/strict");
const { BASE, launch, createFixture, deleteFixture, login } = require("./lib/browser");

const FIXTURE = "shop-transferpoints";
const SKINS = ["gradation-horizontal", "gradation-vertical"];
const BUTTON = 'input[type="submit"].button.primary';
const failures = [];

// Measure a target in its default, hover and focus states. Field labels and
// error messages cannot take focus themselves, so pass the field they describe
// to measure them while that field has keyboard focus.
async function checkContrast(page, selector, label, field) {
    const element = await page.waitForSelector(selector, { visible: true });
    const focusTarget = field ? await page.waitForSelector(field, { visible: true }) : element;
    for (const state of ["default", "hover", field ? "field focus" : "focus"]) {
        if (state === "hover") await element.hover();
        if (state.endsWith("focus")) {
            await page.mouse.move(0, 0);
            await focusTarget.focus();
            assert.ok(
                await focusTarget.evaluate(target => target === document.activeElement),
                `${label}: ${field || selector} must have keyboard focus`
            );
        }
        const ratio = await element.evaluate(async target => {
            await new Promise(requestAnimationFrame);
            await Promise.all(target.getAnimations().map(animation => animation.finished));
            let background = target;
            while (getComputedStyle(background).backgroundColor === "rgba(0, 0, 0, 0)") {
                background = background.parentElement;
            }
            const luminance = color => color.match(/\d+/g).map(Number).map(component => {
                const channel = component / 255;
                return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
            }).reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0);
            const foreground = luminance(getComputedStyle(target).color);
            const backdrop = luminance(getComputedStyle(background).backgroundColor);
            return (Math.max(foreground, backdrop) + 0.05) / (Math.min(foreground, backdrop) + 0.05);
        });
        const result = `${label} (${state}): ${ratio.toFixed(2)}:1`;
        const passes = ratio >= 4.5;
        if (!passes) failures.push(result);
        console.log(`${passes ? "PASS" : "FAIL"}: ${result}`);
    }
    await focusTarget.evaluate(target => target.blur());
}

async function openTransfer(page, skin, recipient) {
    const url = new URL("/shop/transferpoints", BASE);
    url.searchParams.set("skin", skin);
    if (recipient) url.searchParams.set("for", recipient);
    await page.goto(url.href, { waitUntil: "networkidle2" });
}

async function submit(page) {
    await Promise.all([page.waitForNavigation(), page.click(BUTTON)]);
}

(async () => {
    const { user, recipient, password } = createFixture(FIXTURE);
    let browser;
    try {
        browser = await launch();
        const recipientContext = await browser.createBrowserContext();
        await login(recipientContext, recipient, password);
        const empty = await recipientContext.newPage();
        for (const skin of SKINS) {
            await openTransfer(empty, skin);
            await checkContrast(empty, '.panel.callout a[href$="/points"]', `${skin} Store link`);
        }

        await login(browser, user, password);
        const transfer = await browser.newPage();
        const handle = ".ljuser a:nth-of-type(2)";
        for (const skin of SKINS) {
            await openTransfer(transfer, skin);
            await transfer.type('input[name="foruser"]', "tbrowser_none!");
            await transfer.type('input[name="points"]', "1");
            await submit(transfer);
            await checkContrast(transfer, "#foruser-error", `${skin} recipient error`, "#foruser");
            await checkContrast(transfer, 'label[for="foruser"]', `${skin} recipient label`, "#foruser");

            await openTransfer(transfer, skin, recipient);
            await transfer.type('input[name="points"]', "3");
            await submit(transfer);
            await checkContrast(transfer, "#points-error", `${skin} amount error`, "#points");
            await checkContrast(transfer, 'label[for="points"]', `${skin} amount label`, "#points");
        }
        for (const skin of SKINS) {
            await openTransfer(transfer, skin, recipient);
            await checkContrast(transfer, `form.panel ${handle}`, `${skin} prefilled recipient`);
            await checkContrast(transfer, BUTTON, `${skin} transfer button`);
            await transfer.type('input[name="points"]', "1");
            await submit(transfer);
            await checkContrast(transfer, BUTTON, `${skin} confirmation button`);
            await submit(transfer);
            await checkContrast(transfer, `.alert-box.success ${handle}`, `${skin} success recipient`);
        }
        assert.deepEqual(failures, [], "every target must have a text contrast ratio of at least 4.5:1");
    } finally {
        if (browser) await browser.close();
        try {
            deleteFixture(FIXTURE, user);
        } finally {
            deleteFixture(FIXTURE, recipient);
        }
    }
})().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
