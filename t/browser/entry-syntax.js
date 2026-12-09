// t/browser/entry-syntax.js
//
// "Enable HTML syntax highlighting" on the entry forms: the checkbox under the
// editor, shown for the HTML formats and stored when an entry is posted or saved
// in one; and the code editor that stands in for the text box, with everything
// that reads or writes the entry body (posting, preview, drafts, conversion,
// image insertion) still seeing the text.
//
// Authors:
//      Mark Smith <mark@qq.is>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself. For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const path = require("node:path");
const { BASE, launch, createFixture, deleteFixture, login } = require("./lib/browser");

const FIXTURE = path.join(__dirname, "fixtures", "entry-syntax.pl");
const BODY = "#entry-body";
const TOGGLE = "#js-syntax-highlight";
const CODE = ".dw-syntax .cm-content";
// served through the combo handler, as /js/??vendor/dw-codemirror.js
const BUNDLE = /vendor\/dw-codemirror\.js/;
const DRAFT = /__rpc_draft/;
const CONVERT = /__rpc_entry_convert/;
const NEW = "/entry/new?mode=advanced";
const SIMPLE = "/entry/new?mode=simple";

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const fixtureRun = (...args) => execFileSync("perl", [FIXTURE, ...args], { encoding: "utf8" });

// A page whose requests can be watched, held and failed, and whose dialogs are
// answered by page.answer.
async function open(context, url) {
    const page = await context.newPage();
    await page.setViewport({ width: 1280, height: 1000 });
    page.log = [];
    page.rules = [];
    page.dialogs = [];
    page.answer = () => true;
    page.errors = [];
    page.on("pageerror", e => page.errors.push(e.message));
    page.on("dialog", async dialog => {
        page.dialogs.push(dialog.message());
        if (page.answer(dialog.message(), dialog.type())) await dialog.accept();
        else await dialog.dismiss();
    });
    await page.setRequestInterception(true);
    page.on("request", request => {
        page.log.push({ url: request.url(), method: request.method(), data: request.postData() || "" });
        const rule = page.rules.find(r => r.pattern.test(request.url()));
        if (!rule) return request.continue();
        if (rule.action === "abort") return request.abort();
        rule.held.push(request);
    });
    if (url) await goto(page, url);
    return page;
}

async function goto(page, url) {
    // count only what this page asks: a draft left by an earlier step can make
    // the first load of a new one offer to restore it
    if (page.dialogs) page.dialogs.length = 0;
    await page.goto(BASE + url, { waitUntil: "networkidle0", timeout: 60000 });
}

function hold(page, pattern) {
    const rule = { pattern, action: "hold", held: [] };
    page.rules.push(rule);
    rule.release = async () => {
        page.rules.splice(page.rules.indexOf(rule), 1);
        for (const request of rule.held) await request.continue().catch(() => {});
        await sleep(400);
    };
    return rule;
}

function fail(page, pattern) {
    const rule = { pattern, action: "abort", held: [] };
    page.rules.push(rule);
    rule.release = async () => page.rules.splice(page.rules.indexOf(rule), 1);
    return rule;
}

const requests = (page, pattern) => page.log.filter(r => pattern.test(r.url));
const field = (request, name) => new URLSearchParams(request.data).get(name);

const mounted = page => page.evaluate(() => {
    const area = document.getElementById("entry-body");
    const editors = document.querySelectorAll(".dw-syntax .cm-editor").length;
    if (editors > 1) throw new Error("two code editors");
    return editors === 1 && getComputedStyle(area).display === "none";
});
const waitMounted = page => page.waitForSelector(CODE, { visible: true, timeout: 20000 });
const code = page => page.$$eval(CODE + " .cm-line", lines => lines.map(l => l.textContent).join("\n"));
const area = page => page.$eval(BODY, el => el.value);
const format = page => page.$eval("#editor", el => el.value);
const checked = page => page.$eval(TOGGLE, el => el.checked);

async function toggle(page) {
    await page.click(TOGGLE);
    await sleep(300);
}

async function selectAll(page) {
    await page.keyboard.down("Control");
    await page.keyboard.press("A");
    await page.keyboard.up("Control");
}

async function undo(page) {
    await page.keyboard.down("Control");
    await page.keyboard.press("Z");
    await page.keyboard.up("Control");
}

// replace the whole body, typing in whichever editor is up
async function write(page, text) {
    await page.focus((await page.$(CODE)) ? CODE : BODY);
    await selectAll(page);
    await page.keyboard.press("Backspace");
    await page.keyboard.type(text);
}

async function clearDraft(page) {
    await page.evaluate(() => fetch("/__rpc_draft", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "clearDraft=1&clearProperties=1",
    }));
}

// click a submit button and return the fields the browser sent
async function submit(page, selector) {
    const before = page.log.length;
    await Promise.all([
        page.waitForNavigation({ waitUntil: "networkidle0", timeout: 60000 }),
        page.click(selector),
    ]);
    const sent = page.log.slice(before).find(r => r.method === "POST" && /\/entry\//.test(r.url));
    assert.ok(sent, "the form was submitted");
    return sent;
}

let failures = 0;
async function step(name, fn) {
    try {
        await fn();
        console.log("PASS: " + name);
    } catch (error) {
        failures++;
        console.log("FAIL: " + name + "\n  " + error.stack.split("\n").slice(0, 6).join("\n  "));
    }
}

(async () => {
    const fixture = createFixture("entry-syntax");
    const editUrl = mode => `/entry/${fixture.user}/${fixture.ditemid}/edit?mode=${mode}`;
    let browser;
    try {
        browser = await launch();
        const cookies = await login(browser, fixture.user, fixture.password);
        const context = browser.defaultBrowserContext();
        await context.setCookie(...cookies);

        // the stored choice, and a way to set it that doesn't go through the form
        const choice = () => JSON.parse(fixtureRun("--stored", fixture.user)).syntax;
        // an entry of its own to save, for the steps that store the choice
        const target = JSON.parse(fixtureRun("--entry", fixture.user)).ditemid;
        const targetUrl = mode => `/entry/${fixture.user}/${target}/edit?mode=${mode}`;
        const remember = async (page, on) => {
            fixtureRun("--syntax", fixture.user, on ? "1" : "0");
            if (page) await goto(page, NEW);
        };

        await step("off by default in both layouts, without downloading the editor", async () => {
            for (const url of [NEW, SIMPLE]) {
                const page = await open(context, url);
                assert.equal(await checked(page), false);
                assert.ok(await page.$eval(TOGGLE, el => !!el.offsetParent), "checkbox is visible");
                assert.equal(await mounted(page), false);
                assert.equal(requests(page, BUNDLE).length, 0);
                assert.deepEqual(page.errors, []);

                // on a row of its own, left-aligned directly under the editor
                const rows = await page.evaluate(() => {
                    const box = document.getElementById("entry-body").getBoundingClientRect();
                    const row = document.getElementById("js-syntax-offer");
                    const label = row.querySelector("label").getBoundingClientRect();
                    const rowBox = row.getBoundingClientRect();
                    return {
                        gap: rowBox.top - box.bottom, indent: Math.abs(label.left - box.left),
                        sameRow: [...document.querySelectorAll("#js-post-entry input, #js-post-entry select, #js-post-entry button")]
                            .filter(el => el.type !== "hidden" && el.id !== "js-syntax-highlight" && el.offsetParent)
                            .some(el => { const r = el.getBoundingClientRect(); return r.top < rowBox.bottom && r.bottom > rowBox.top; }),
                        text: row.textContent.trim(),
                    };
                });
                assert.ok(rows.gap >= 0 && rows.gap < 20, `${url}: ${rows.gap}px under the editor`);
                assert.ok(rows.indent < 12, `${url}: left-aligned with the editor, ${rows.indent}px in`);
                assert.equal(rows.sameRow, false, url + ": nothing else on its row");
                assert.equal(rows.text, "Enable HTML syntax highlighting");
                await page.close();
            }
        });

        await step("without JavaScript there is no checkbox that does nothing", async () => {
            for (const url of [NEW, SIMPLE]) {
                const page = await context.newPage();
                await page.setJavaScriptEnabled(false);
                await goto(page, url);
                assert.equal(await page.$eval(TOGGLE, el => !!el.offsetParent), false, url);
                assert.equal(await page.$eval(BODY, el => !!el.offsetParent), true, url);
                await page.close();
            }
        });

        await step("ticking swaps editors keeping text, selection and focus, and is remembered", async () => {
            const page = await open(context, NEW);
            await clearDraft(page);
            await write(page, "<p>one two three</p>");
            await page.$eval(BODY, el => { el.focus(); el.setSelectionRange(7, 3, "backward"); });
            await page.$eval(BODY, el => el.setSelectionRange(3, 7, "backward"));
            await page.$eval(TOGGLE, el => { el.focus(); });
            await page.focus(BODY);
            await page.$eval(TOGGLE, el => el.click());
            await waitMounted(page);
            await sleep(300);
            assert.equal(await mounted(page), true);
            assert.equal(await code(page), "<p>one two three</p>");
            assert.equal(await page.evaluate(() => getSelection().toString()), "one ");
            assert.equal(await page.evaluate(() => document.activeElement.className.includes("cm-content")), true);
            assert.equal(await page.$eval(CODE, el => el.getAttribute("aria-label")), "Entry");
            await page.$eval(TOGGLE, el => el.focus());
            await page.$eval('label[for="entry-body"]', el => el.click());
            assert.equal(await page.evaluate(() => !!document.activeElement.closest(".cm-editor")), true,
                "the body's label still focuses the body");

            // typing replaces the selection; unticking hands it all back
            await page.keyboard.type("1 ");
            await page.keyboard.down("Shift");
            await page.keyboard.press("ArrowLeft");
            await page.keyboard.press("ArrowLeft");
            await page.keyboard.up("Shift");
            await page.$eval(TOGGLE, el => el.click());
            await sleep(300);
            assert.equal(await mounted(page), false);
            assert.deepEqual(
                await page.$eval(BODY, el => [el.value, el.value.slice(el.selectionStart, el.selectionEnd)]),
                ["<p>1 two three</p>", "1 "]);

            await toggle(page);
            await sleep(500);
            assert.equal(requests(page, BUNDLE).length, 1, "downloaded once for both swaps");
            assert.equal(choice(), 0, "ticking alone stores nothing: an entry has to be posted");
            await remember(null, true);
            for (const url of [NEW, SIMPLE]) {
                await clearDraft(page);
                await goto(page, url);
                assert.equal(await checked(page), true, url);
                await waitMounted(page);
                assert.equal(await page.$eval(CODE, el => el.getAttribute("aria-label")), "Entry");
            }
            assert.deepEqual(page.errors, []);
            await page.close();
        });

        await step("the checkbox is for the HTML formats, and keeps its setting while out of sight", async () => {
            const shown = page => page.$eval(TOGGLE, el => !!el.offsetParent);
            for (const url of [NEW, SIMPLE]) {
                const page = await open(context, url);
                await clearDraft(page);
                await goto(page, url);
                await waitMounted(page);
                const rich = url === SIMPLE
                    ? () => page.$eval("#jrich a", a => a.click())
                    : () => page.select("#editor", "rte1");
                const html = url === SIMPLE
                    ? () => page.$eval("#jplain a", a => a.click())
                    : () => page.select("#editor", "html_raw0");
                for (const [format, change, visible] of [
                    ["html_casual1", () => page.select("#editor", "html_casual1"), true],
                    ["markdown0", () => page.select("#editor", "markdown0"), false],
                    ["html_raw0", () => page.select("#editor", "html_raw0"), true],
                    ["rte1", rich, false],
                    ["html", html, true]]) {
                    await change();
                    await sleep(600);
                    assert.equal(await shown(page), visible, `${url}, ${format}`);
                    assert.equal(await checked(page), true, `${url}, ${format}: still ticked`);
                    assert.equal(await mounted(page), visible, `${url}, ${format}: highlighted`);
                }

                // unticked in HTML, out of sight, and back
                await toggle(page);
                await sleep(300);
                assert.equal(await checked(page), false);
                await rich();
                await sleep(600);
                assert.equal(await shown(page), false, url);
                await html();
                await sleep(600);
                assert.equal(await shown(page), true, url);
                assert.equal(await checked(page), false, url + ": still unticked");
                assert.equal(await mounted(page), false, url);
                await clearDraft(page);
                await page.close();
            }
            await remember(null, true);
        });

        await step("posting and saving in an HTML format store the choice for the next New and Edit", async () => {
            // sent in the form as 0 and, ticked, 1 as well; and the stored choice
            // shows in both layouts, on the New and the Edit form
            const choices = field => new URLSearchParams(field.data).getAll("syntax_highlight");
            for (const [where, url, button] of [
                ["new, advanced", NEW, 'input[name="action:post"]'],
                ["new, simple", SIMPLE, "#js-post-button"],
                ["edit, advanced", targetUrl("advanced"), 'input[name="action:post"]'],
                ["edit, simple", targetUrl("simple"), 'input[name="action:post"]']]) {
                for (const on of [false, true]) {
                    const what = `${where}, ${on ? "ticked" : "unticked"}`;
                    await remember(null, !on);
                    const page = await open(context, url);
                    await clearDraft(page);
                    await goto(page, url);
                    await page.select("#editor", "html_raw0");
                    await waitMounted(page).catch(() => {});
                    if ((await checked(page)) !== on) await toggle(page);
                    await write(page, `<p>${what}</p>`);
                    const sent = await submit(page, button);
                    assert.deepEqual(choices(sent), on ? ["0", "1"] : ["0"], what);
                    assert.equal(choice(), on ? 1 : 0, "stored: " + what);
                    for (const next of [NEW, SIMPLE, targetUrl("advanced"), targetUrl("simple")]) {
                        await clearDraft(page);
                        await goto(page, next);
                        assert.equal(await checked(page), on, `${next} after ${what}`);
                        assert.equal(await mounted(page), on && /^html/.test(await format(page)),
                            `${next} highlighted after ${what}`);
                    }
                    await page.close();
                }
            }
        });

        await step("posting in another format leaves the choice, even though the box is out of sight", async () => {
            for (const [url, button] of [[NEW, 'input[name="action:post"]'],
                [targetUrl("advanced"), 'input[name="action:post"]'], [SIMPLE, "#js-post-button"]]) {
                for (const [format, remembered] of [["markdown0", 1], ["rte1", 1], ["markdown0", 0], ["rte1", 0]]) {
                    const what = `${url}, ${format}, remembered ${remembered}`;
                    await remember(null, !!remembered);
                    const page = await open(context, url);
                    await clearDraft(page);
                    await goto(page, url);
                    // set in HTML, then out of sight: the opposite of what is stored
                    await page.select("#editor", "html_raw0");
                    await sleep(500);
                    if ((await checked(page)) === !!remembered) await toggle(page);
                    if (format === "rte1" && url === SIMPLE) await page.$eval("#jrich a", a => a.click());
                    else await page.select("#editor", format);
                    await sleep(800);
                    assert.equal(await page.$eval(TOGGLE, el => !!el.offsetParent), false, what);
                    if (format === "markdown0") await write(page, `posted in ${what}`);
                    const sent = await submit(page, button);
                    assert.equal(field(sent, "editor"), format, what);
                    assert.equal(choice(), remembered, "unchanged: " + what);
                    await page.close();
                }
            }
            await remember(null, true);
        });

        await step("only the HTML formats are highlighted", async () => {
            const page = await open(context, NEW);
            await clearDraft(page);
            await goto(page, NEW);
            await write(page, "<i>x</i>");
            for (const [format, expected] of [["html_raw0", true], ["markdown0", false],
                ["html_casual1", true]]) {
                await page.select("#editor", format);
                await sleep(500);
                assert.equal(await mounted(page), expected, format);
                assert.equal(expected ? await code(page) : await area(page), "<i>x</i>", format);
            }
            await goto(page, editUrl("advanced"));
            assert.equal(await page.$eval("#editor", el => el.value), "html_casual0");
            await waitMounted(page);
            await page.close();
        });

        await step("Tab and Shift-Tab leave and enter the editor; undo works", async () => {
            const page = await open(context, NEW);
            await clearDraft(page);
            await goto(page, NEW);
            await waitMounted(page);
            await write(page, "<b>");
            await page.keyboard.press("Enter");
            await page.keyboard.type("<em>");
            assert.equal(await code(page), "<b>\n<em>", "nothing is closed or indented for you");
            await page.keyboard.press("Tab");
            const inside = () => page.evaluate(() => !!document.activeElement.closest(".cm-editor"));
            assert.equal(await inside(), false);
            assert.equal(await code(page), "<b>\n<em>");
            await page.keyboard.down("Shift");
            await page.keyboard.press("Tab");
            await page.keyboard.up("Shift");
            assert.equal(await inside(), true);
            await undo(page);
            assert.notEqual(await code(page), "<b>\n<em>");
            await page.close();
        });

        await step("empty clipboard selections leave the text and clipboard alone", async () => {
            const page = await open(context, NEW);
            await clearDraft(page);
            await goto(page, NEW);
            await waitMounted(page);
            const source = "<p>one line of entry text</p>";
            await write(page, source);
            const clipboard = type => page.$eval(CODE, (el, type) => {
                const clipboardData = new DataTransfer();
                clipboardData.setData("text/plain", "previous clipboard");
                el.dispatchEvent(new ClipboardEvent(type, { clipboardData, bubbles: true, cancelable: true }));
                return clipboardData.getData("text/plain");
            }, type);
            assert.equal(await clipboard("cut"), "previous clipboard");
            assert.equal(await area(page), source);
            assert.equal(await clipboard("copy"), "previous clipboard");

            await selectAll(page);
            assert.equal(await clipboard("copy"), source);
            assert.equal(await area(page), source);
            assert.equal(await clipboard("cut"), source);
            assert.equal(await area(page), "");
            await clearDraft(page);
            await page.close();
        });

        await step("Preview sends exactly what was just typed, with its format", async () => {
            // a published entry has no autosave that could bring the text box up to date
            for (const url of [NEW, editUrl("advanced")]) {
                const page = await open(context, NEW);
                await clearDraft(page);
                await goto(page, url);
                await waitMounted(page);
                await page.select("#editor", "html_raw0");

                // Preview posts into a window named "preview": open it first, so that
                // the request it receives can be seen
                const popup = new Promise(resolve => page.once("popup", resolve));
                await page.evaluate(() => { window.open("", "preview"); });
                const preview = await popup;
                const request = new Promise(resolve => preview.on("request", r => {
                    if (r.method() === "POST") resolve({ url: r.url(), data: r.postData() || "" });
                }));
                await page.bringToFront();

                await write(page, "<b>previewed just now</b>");
                await page.click("#js-preview-button");
                const sent = await request;
                assert.match(sent.url, /\/entry\/preview/);
                assert.deepEqual([field(sent, "event"), field(sent, "editor")],
                    ["<b>previewed just now</b>", "html_raw0"], url);
                await preview.waitForFunction(
                    () => document.body && document.body.textContent.includes("previewed just now"),
                    { timeout: 20000 });
                await preview.close();
                await page.close();
            }
        });

        await step("Spell Check checks what was just typed", async () => {
            for (const url of [NEW, SIMPLE, editUrl("advanced")]) {
                const page = await open(context, NEW);
                await clearDraft(page);
                await goto(page, url);
                await waitMounted(page);
                const button = 'input[name="action:spellcheck"]';
                const configured = !!(await page.$(button));
                if (!configured) {
                    // any submit button sends the form the same way
                    console.log("  (NOT CHECKED: no spell checker configured; using a stand-in button)");
                    await page.$eval("#js-post-entry", form => {
                        const input = document.createElement("input");
                        input.type = "submit";
                        input.name = "action:spellcheck";
                        input.value = "Check";
                        input.style.cssText = "position:fixed;top:0;left:0;z-index:9999";
                        form.appendChild(input);
                    });
                }
                await page.select("#editor", "html_raw0");
                const before = JSON.parse(fixtureRun("--latest", fixture.user));
                await write(page, "<i>speling just now</i>");
                const sent = await submit(page, button);
                assert.deepEqual([field(sent, "event"), field(sent, "editor")],
                    ["<i>speling just now</i>", "html_raw0"], url);
                if (configured) {
                    assert.match(await page.$eval("#spellcheck-results", el => el.textContent), /speling/);
                    await waitMounted(page);
                    assert.equal(await code(page), "<i>speling just now</i>");
                    assert.deepEqual(JSON.parse(fixtureRun("--latest", fixture.user)), before,
                        "nothing was posted");
                }
                await clearDraft(page);
                await page.close();
            }
        });

        await step("Post stores what was just typed, in both layouts", async () => {
            for (const [url, button] of [[NEW, 'input[name="action:post"]'],
                [SIMPLE, "#js-post-button"]]) {
                const page = await open(context, url);
                await clearDraft(page);
                await goto(page, url);
                await waitMounted(page);
                await page.select("#editor", "html_raw0");
                const text = `<p>posted from ${url.split("=")[1]}</p>`;
                await write(page, text);
                const sent = await submit(page, button);
                assert.equal(field(sent, "event"), text);
                assert.equal(field(sent, "editor"), "html_raw0");
                const stored = JSON.parse(fixtureRun("--latest", fixture.user));
                assert.equal(stored.event, text);
                assert.equal(stored.editor, "html_raw0");
                await page.close();
            }
        });

        await step("editing a published entry never writes the draft, and saving stores the edit", async () => {
            const page = await open(context, editUrl("advanced"));
            await waitMounted(page);
            await page.focus(CODE);
            await selectAll(page);
            await page.keyboard.type("<s>edited old entry</s>");
            await sleep(4500);
            await page.keyboard.press("Tab");
            await sleep(500);
            assert.equal(requests(page, DRAFT).filter(r => /saveDraft/.test(r.data)).length, 0,
                "neither a pause nor leaving the editor");
            await page.focus(CODE);
            await page.keyboard.type("!");
            const sent = await submit(page, 'input[name="action:post"]');
            assert.deepEqual([field(sent, "event"), field(sent, "editor")],
                ["<s>edited old entry</s>!", "html_casual0"]);
            const stored = await open(context, editUrl("advanced"));
            assert.deepEqual([await area(stored), await stored.$eval("#editor", el => el.value)],
                ["<s>edited old entry</s>!", "html_casual0"]);
            await stored.close();
            await page.close();
        });

        await step("drafts save the code editor's text and restore into it", async () => {
            const page = await open(context, NEW);
            await clearDraft(page);
            await goto(page, NEW);
            await waitMounted(page);
            await write(page, "<u>drafted</u>");
            await sleep(4500);
            assert.equal(field(requests(page, DRAFT).at(-1), "saveDraft"), "<u>drafted</u>");
            await goto(page, NEW);
            await waitMounted(page);
            assert.ok(page.dialogs.length, "asked to restore");
            assert.equal(await code(page), "<u>drafted</u>");

            // declining the draft, then typing before the clear has finished
            page.answer = () => false;
            const clear = hold(page, DRAFT);
            await page.goto(BASE + NEW, { waitUntil: "domcontentloaded" });
            await waitMounted(page);
            await write(page, "<u>typed while clearing</u>");
            await page.keyboard.press("Tab");
            await sleep(500);
            assert.equal(clear.held.length, 1, "only the clear has been sent, even after leaving");
            await clear.release();
            await sleep(500);
            assert.equal(field(requests(page, DRAFT).at(-1), "saveDraft"), "<u>typed while clearing</u>");
            await clearDraft(page);
            await page.close();
        });

        await step("leaving the editor after a change saves the draft at once", async () => {
            const page = await open(context, NEW);
            await clearDraft(page);
            await goto(page, NEW);
            await waitMounted(page);
            const saves = () => requests(page, DRAFT).filter(r => /saveDraft/.test(r.data));
            await write(page, "<i>left early</i>");
            assert.equal(saves().length, 0, "still waiting for a pause in typing");
            await page.keyboard.press("Tab");
            await sleep(500);
            assert.deepEqual(saves().map(r => field(r, "saveDraft")), ["<i>left early</i>"]);
            await sleep(3500);
            assert.equal(saves().length, 1, "the save that was waiting isn't sent as well");
            await page.focus(CODE);
            await page.keyboard.press("Tab");
            await sleep(500);
            assert.equal(saves().length, 1, "nothing changed, nothing saved");
            await clearDraft(page);
            await page.close();

            // following a link before the pause would have saved it (an
            // unintercepted page, as interception would hold up the request)
            const plain = await context.newPage();
            plain.on("dialog", dialog => dialog.accept());
            await goto(plain, NEW);
            await waitMounted(plain);
            await plain.evaluate(() => {
                const link = document.createElement("a");
                link.id = "away";
                link.href = "/entry/options";
                link.textContent = "away";
                link.style.cssText = "position:fixed;top:0;left:0;z-index:99999";
                document.body.appendChild(link);
            });
            const typed = Date.now();
            await write(plain, "<i>clicked away</i>");
            await Promise.all([plain.waitForNavigation(), plain.click("#away")]);
            assert.ok(Date.now() - typed < 3000, "left before the debounce");
            await sleep(1000);
            await goto(plain, NEW);
            await waitMounted(plain);
            assert.equal(await code(plain), "<i>clicked away</i>");
            await clearDraft(plain);
            await plain.close();
        });

        await step("switching layouts asks only after an edit, even once unticked", async () => {
            const page = await open(context, NEW);
            await clearDraft(page);
            await goto(page, NEW);
            await waitMounted(page);
            await toggle(page);
            await toggle(page);
            page.answer = () => false;
            await Promise.all([
                page.waitForNavigation({ waitUntil: "networkidle0" }),
                page.click(".js-layout-switch"),
            ]);
            assert.equal(page.dialogs.length, 0, "a preference change is not an edit");
            assert.match(page.url(), /mode=simple/);

            await clearDraft(page);
            await goto(page, SIMPLE);
            await waitMounted(page);
            await write(page, "kept");
            await toggle(page);
            await page.click(".js-layout-switch");
            await sleep(800);
            assert.equal(page.dialogs.length, 1, "asked");
            assert.match(page.url(), /mode=simple/, "stayed");
            await toggle(page);
            await clearDraft(page);
            await page.close();
        });

        await step("a slow editor download follows whatever has been chosen by then", async () => {
            const page = await open(context);
            await clearDraft(page).catch(() => {});
            await goto(page, "/entry/options");
            await clearDraft(page);
            const bundle = hold(page, BUNDLE);
            await page.goto(BASE + NEW, { waitUntil: "domcontentloaded" });
            await sleep(800);
            assert.equal(bundle.held.length, 1, "the download is being held");
            await write(page, "typed early");
            await page.select("#editor", "markdown0");
            await bundle.release();
            assert.equal(await mounted(page), false, "not for Markdown");
            await page.select("#editor", "html_raw0");
            await waitMounted(page);
            assert.equal(await code(page), "typed early");
            await clearDraft(page);

            const again = hold(page, BUNDLE);
            await page.goto(BASE + NEW, { waitUntil: "domcontentloaded" });
            await sleep(800);
            await write(page, "typed before unticking");
            await toggle(page);
            await again.release();
            assert.equal(await mounted(page), false, "not once unticked");
            await page.keyboard.type("x");
            await toggle(page);
            await waitMounted(page);
            assert.equal(await code(page), "typed before unticking");
            await clearDraft(page);
            await page.close();
        });

        await step("a download that fails leaves the text box working", async () => {
            const page = await open(context);
            await goto(page, "/entry/options");
            await clearDraft(page);
            const broken = fail(page, BUNDLE);
            await goto(page, NEW);
            assert.equal(await mounted(page), false);
            await write(page, "still works");
            assert.equal(await area(page), "still works");
            await broken.release();
            await toggle(page);
            await toggle(page);
            await waitMounted(page);
            assert.equal(await code(page), "still works");
            await clearDraft(page);
            await page.close();
        });

        await step("it waits for an input method to finish composing", async () => {
            const page = await open(context);
            await goto(page, "/entry/options");
            await clearDraft(page);
            const bundle = hold(page, BUNDLE);
            await page.goto(BASE + NEW, { waitUntil: "domcontentloaded" });
            await sleep(800);
            await page.focus(BODY);
            const cdp = await page.createCDPSession();
            await cdp.send("Input.imeSetComposition", { text: "にほ", selectionStart: 2, selectionEnd: 2 });
            await bundle.release();
            assert.equal(await mounted(page), false, "still composing");
            await cdp.send("Input.insertText", { text: "日本" });
            await waitMounted(page);
            assert.equal(await code(page), "日本");
            await clearDraft(page);
            await page.close();
        });

        await step("Rich Text conversion: cancel, failure and success", async () => {
            const page = await open(context, NEW);
            await clearDraft(page);
            await goto(page, NEW);
            await waitMounted(page);
            await page.select("#editor", "html_casual1");
            await write(page, "<b>convert me</b>");
            await sleep(600);
            await page.keyboard.type("!");
            const source = "<b>convert me</b>!";
            const checkUndo = async () => {
                await page.focus(CODE);
                await undo(page);
                assert.equal(await area(page), "<b>convert me</b>", "the last edit is still undoable");
                await page.keyboard.down("Control");
                await page.keyboard.press("Y");
                await page.keyboard.up("Control");
                assert.equal(await area(page), source);
            };
            await page.keyboard.down("Shift");
            await page.keyboard.press("Home");
            await page.keyboard.up("Shift");

            const slow = hold(page, CONVERT);
            await page.select("#editor", "rte1");
            await sleep(500);
            assert.equal(await area(page), source);
            assert.equal(await page.$eval("#editor", el => el.value), "html_casual1");
            assert.equal(new URLSearchParams(slow.held[0].postData()).get("text"), source);
            await page.click(".dw-editor-busy button");
            await waitMounted(page);
            await slow.release().catch(() => {});
            assert.equal(await code(page), source);
            await page.focus(CODE);     // the click on Cancel took focus
            await sleep(200);
            assert.equal(await page.evaluate(() => getSelection().toString()), source);
            await checkUndo();

            const broken = fail(page, CONVERT);
            await page.select("#editor", "rte1");
            await waitMounted(page);
            await sleep(500);
            assert.equal(page.dialogs.length, 1, "said it failed");
            assert.equal(await code(page), source);
            await broken.release();
            await checkUndo();

            await page.select("#editor", "rte1");
            await page.waitForSelector(".ProseMirror", { visible: true });
            await sleep(500);
            assert.equal(await page.$(".dw-syntax"), null);
            assert.match(await page.$eval(".ProseMirror", el => el.textContent), /convert me/);
            const saved = requests(page, DRAFT).at(-1);
            assert.equal(field(saved, "saveEditor"), "rte1");
            assert.match(field(saved, "saveDraft"), /convert me/);

            // and back to HTML
            await page.select("#editor", "html_raw0");
            await waitMounted(page);
            assert.match(await code(page), /convert me/);
            await clearDraft(page);
            await page.close();
        });

        await step("file drops do not enter the draft, but dropped text does", async () => {
            const page = await open(context, NEW);
            await clearDraft(page);
            await goto(page, NEW);
            await page.select("#editor", "html_raw0");
            await waitMounted(page);
            const previous = await area(page);
            const drop = (kind, text) => page.$eval(CODE, (el, kind, text) => {
                const dataTransfer = new DataTransfer();
                if (kind === "file") dataTransfer.items.add(new File([text], "local.txt", { type: "text/plain" }));
                else dataTransfer.setData("text/plain", text);
                const { left, top } = el.querySelector(".cm-line").getBoundingClientRect();
                el.dispatchEvent(new DragEvent("drop", {
                    dataTransfer, bubbles: true, cancelable: true, clientX: left + 1, clientY: top + 4,
                }));
            }, kind, text);

            const local = "local file content";
            const dragged = "text dragged into the entry";
            await drop("file", local);
            await drop("text", dragged);
            await page.waitForFunction(text => document.getElementById("entry-body").value.includes(text), {}, dragged);
            await page.focus("#id-subject-0");
            await sleep(3500);
            assert.equal(await area(page), dragged + previous);
            const drafts = requests(page, DRAFT).map(req => field(req, "saveDraft")).filter(Boolean);
            assert.ok(drafts.some(text => text.includes(dragged)), "ordinary text was drafted");
            assert.ok(!drafts.some(text => text.includes(local)), "the file was never drafted");
            await clearDraft(page);
            await page.close();
        });

        await step("Insert Image goes in at the cursor, can be undone, and is drafted", async () => {
            const page = await open(context, NEW);
            await clearDraft(page);
            await goto(page, NEW);
            await waitMounted(page);
            await write(page, "ab");
            await sleep(3800);
            await page.keyboard.press("ArrowLeft");
            await page.click("[data-image-insert-open]");
            await page.waitForSelector("#entry-image-url", { visible: true });
            await sleep(500);
            await page.type("#entry-image-url", "http://example.com/a.png");
            await page.click("[data-image-insert-confirm]");
            await sleep(800);
            const inserted = 'a<img src="http://example.com/a.png">b';
            assert.equal(await code(page), inserted);
            await sleep(3800);
            assert.equal(field(requests(page, DRAFT).at(-1), "saveDraft"), inserted);
            await page.focus(CODE);
            await undo(page);
            assert.equal(await code(page), "ab");
            await clearDraft(page);
            await page.close();
        });

        // iOS fires no beforeunload, and WebKit keeps the form fields before
        // pagehide: the field has to be right without either.
        const noBeforeUnload = () => {
            const add = window.addEventListener;
            window.addEventListener = function (type, ...rest) {
                if (type !== "beforeunload") add.call(this, type, ...rest);
            };
        };

        await step("going Back keeps what was typed where nothing autosaves it", async () => {
            // a published entry: there is no draft the server could put back
            for (const [how, args] of [["from the back/forward cache", []],
                ["rebuilt by the browser", ["--disable-features=BackForwardCache"]]]) {
                const other = await launch(args);
                try {
                    await other.defaultBrowserContext().setCookie(...cookies);
                    const page = await other.newPage();
                    await page.evaluateOnNewDocument(noBeforeUnload);
                    await goto(page, editUrl("advanced"));
                    await waitMounted(page);
                    await write(page, "<b>before leaving</b>");
                    assert.equal(await area(page), "<b>before leaving</b>", "before leaving");
                    await page.evaluate(() => { window.samePage = true; });
                    await goto(page, "/entry/options");
                    await page.evaluate(() => history.back()).catch(() => {});
                    await sleep(2500);
                    await waitMounted(page);
                    assert.equal(await page.evaluate(() => !!window.samePage), !args.length, how);
                    assert.equal(await code(page), "<b>before leaving</b>", how);
                    assert.equal(await area(page), "<b>before leaving</b>", how);
                } finally {
                    await other.close();
                }
            }
        });

        await step("and in WebKit, rebuilt by the browser", async () => {
            const playwright = process.env.DW_BROWSER_PLAYWRIGHT;
            if (!playwright) {
                console.log("  (NOT CHECKED: set DW_BROWSER_PLAYWRIGHT to a Playwright with WebKit)");
                return;
            }
            const webkit = await require(playwright).webkit.launch();
            try {
                const other = await webkit.newContext();
                await other.addCookies(cookies.map(({ name, value, domain, path }) =>
                    ({ name, value, domain, path })));
                await other.addInitScript(noBeforeUnload);
                const page = await other.newPage();
                await page.goto(BASE + editUrl("advanced"));
                await page.waitForSelector(CODE);
                await page.focus(CODE);
                await page.keyboard.press("Control+a");
                await page.keyboard.type("<b>before leaving</b>");
                assert.equal(await area(page), "<b>before leaving</b>", "before leaving");
                await page.evaluate(() => { window.samePage = true; });
                await page.goto(BASE + "/entry/options");
                await page.evaluate(() => history.back()).catch(() => {});
                await sleep(2500);
                await page.waitForSelector(CODE);
                assert.equal(await page.evaluate(() => !!window.samePage), false, "was rebuilt");
                assert.equal(await code(page), "<b>before leaving</b>");
                assert.equal(await area(page), "<b>before leaving</b>");
            } finally {
                await webkit.close();
            }
        });

        await step("a late form restore wins over an untouched editor, never over typing", async () => {
            // the browser writes the field and fires pageshow; both orders happen
            const restore = (page, text) => page.$eval(BODY, (el, value) => {
                el.value = value;
                window.dispatchEvent(new Event("pageshow"));
            }, text);
            const page = await open(context, editUrl("advanced"));
            await waitMounted(page);
            await restore(page, "from the browser");
            assert.deepEqual([await code(page), await area(page)],
                ["from the browser", "from the browser"]);
            await write(page, "typed since");
            await restore(page, "from the browser");
            assert.deepEqual([await code(page), await area(page)], ["typed since", "typed since"]);
            await page.close();
        });

        await step("it can be resized, and the width doesn't overflow a narrow window", async () => {
            const page = await open(context, NEW);
            await clearDraft(page);
            await goto(page, NEW);
            await waitMounted(page);
            await page.$eval(".dw-syntax", el => el.scrollIntoView({ block: "center" }));
            const size = () => page.$eval(".dw-syntax", el => [el.offsetWidth, el.offsetHeight]);
            const [width, height] = await size();
            const box = await (await page.$(".dw-syntax")).boundingBox();
            await page.mouse.move(box.x + box.width - 4, box.y + box.height - 4);
            await page.mouse.down();
            await page.mouse.move(box.x + box.width + 60, box.y + box.height + 80, { steps: 10 });
            await page.mouse.up();
            const [wider, taller] = await size();
            assert.ok(wider > width && taller > height, `dragged from ${width}x${height} to ${wider}x${taller}`);
            await toggle(page);
            assert.deepEqual(await page.$eval(BODY, el => [el.offsetWidth, el.offsetHeight]), [wider, taller],
                "the text box takes the dragged size");
            await toggle(page);
            await waitMounted(page);
            await page.setViewport({ width: 390, height: 800 });
            await sleep(500);
            const [narrow] = await size();
            assert.ok(narrow <= 390, `editor is ${narrow}px in a 390px window`);

            // dragged far past the window, it stops at the margin, as the text box does
            await page.setViewport({ width: 1280, height: 1000 });
            await sleep(500);
            await page.$eval(".dw-syntax", el => el.scrollIntoView({ block: "center" }));
            const grip = await (await page.$(".dw-syntax")).boundingBox();
            await page.mouse.move(grip.x + grip.width - 4, grip.y + grip.height - 4);
            await page.mouse.down();
            await page.mouse.move(grip.x + grip.width + 1500, grip.y + grip.height, { steps: 10 });
            await page.mouse.up();
            const right = await page.$eval(".dw-syntax", el => el.getBoundingClientRect().right);
            const edge = await page.evaluate(() => document.documentElement.clientWidth);
            assert.ok(right <= edge, `right edge ${right}px in a ${edge}px window`);
            await page.close();
        });

        await step("a very large paste stays responsive and arrives whole", async () => {
            const page = await open(context, NEW);
            await clearDraft(page);
            await goto(page, NEW);
            await waitMounted(page);
            await page.focus(CODE);
            const result = await page.$eval(CODE, el => {
                const text = '<p class="x">paragraph <lj user="a"> text</p>\n'.repeat(6600);
                const data = new DataTransfer();
                data.setData("text/plain", text);
                const start = performance.now();
                el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
                const pasted = performance.now() - start;
                return { pasted, same: document.getElementById("entry-body").value === text, length: text.length };
            });
            assert.ok(result.same, "the whole paste reached the text box");
            const start = Date.now();
            await page.keyboard.type("typing after");
            console.log(`  (${result.length} characters pasted in ${Math.round(result.pasted)}ms, ` +
                `then 12 keystrokes in ${Date.now() - start}ms)`);
            await clearDraft(page);
            await page.close();
        });

        const loginChoices = [
            { label: "leave the checkbox alone", stored: true, clicks: 0, expected: 1 },
            { label: "turn highlighting on", stored: false, clicks: 1, expected: 1 },
            { label: "turn highlighting on and back off", stored: true, clicks: 2, expected: 0 },
            { label: "keep highlighting off after a failed login", stored: true, clicks: 2, expected: 0, retry: true },
        ];
        for (const { label, stored, clicks, expected, retry } of loginChoices) {
            await step("login dialog: " + label, async () => {
                await remember(null, stored);
                const anonymous = await browser.createBrowserContext();
                try {
                    const page = await open(anonymous, NEW);
                    assert.equal(await checked(page), false);
                    await page.select("#editor", "html_raw0");
                    for (let i = 0; i < clicks; i++) {
                        await toggle(page);
                        if (i === 0) await waitMounted(page);
                    }
                    assert.equal(choice(), Number(stored), "the form is still logged out");

                    const body = "<p>Posted through the login dialog: " + label + "</p>";
                    await write(page, body);
                    const post = async password => {
                        await page.click('input[name="action:post"]');
                        const username = "#js-post-entry-login input[name=username]";
                        await page.waitForSelector(username, { visible: true });
                        await sleep(500);
                        await page.$eval(username, el => { el.value = ""; });
                        await page.type(username, fixture.user);
                        const passwordInput = "#js-post-entry-login input[name=password]";
                        await page.$eval(passwordInput, el => { el.value = ""; });
                        await page.type(passwordInput, password);
                        return submit(page, "#js-post-entry-login input[type=submit]");
                    };
                    if (retry) {
                        await post("wrong password");
                        assert.equal(await area(page), body, "the failed post returned the original body");
                        assert.equal(await checked(page), false);
                        assert.equal(choice(), Number(stored), "failed login saved no preference");
                    }
                    const sent = await post(fixture.password);
                    if (retry) assert.equal(field(sent, "syntax_highlight"), "0", "retry submits the explicit off choice");
                    assert.deepEqual([field(sent, "event"), field(sent, "editor")], [body, "html_raw0"]);
                    const saved = JSON.parse(fixtureRun("--latest", fixture.user));
                    assert.deepEqual([saved.event, saved.editor], [body, "html_raw0"]);
                    assert.equal(choice(), expected, "only an explicit choice changes the preference");
                } finally {
                    await anonymous.close();
                }
            });
        }
    } finally {
        if (browser) await browser.close();
        deleteFixture("entry-syntax", fixture.user);
    }
    if (failures) {
        console.log(`${failures} FAILED`);
        process.exitCode = 1;
    }
})().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
