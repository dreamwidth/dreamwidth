// bin/dev/screenshot.js
//
// Capture a full-page screenshot of a local dev-server URL with headless
// Chrome. Invoked by bin/dev/screenshot (which installs the deps and handles
// login); not normally run directly.
//
// Args: <path> <outfile> <WxH> [ljmastersession] [ljloggedin] [allow_error]
//       [expect_login]
//
// Exit status: 0 OK; 2 the page returned HTTP 400 or above (unless
// allow_error is "1"); 3 expect_login is "1" but the page is not logged in;
// 1 any other error. The PNG is written before a 2 or 3 exit.

const puppeteer = require("/opt/dw-screenshot/node_modules/puppeteer-core");

const [, , path, outfile, size, master, loggedin, allowError, expectLogin] = process.argv;
const [w, h] = (size || "1280x1400").split("x").map(Number);
const BASE = "http://127.0.0.1:8080";

(async () => {
    const browser = await puppeteer.launch({
        executablePath: "/usr/bin/google-chrome-stable",
        args: ["--no-sandbox", "--disable-gpu", "--hide-scrollbars"],
        defaultViewport: { width: w, height: h },
    });
    const page = await browser.newPage();

    if (master) {
        await page.setCookie(
            { name: "ljmastersession", value: master, domain: "127.0.0.1", path: "/" },
            { name: "ljloggedin", value: loggedin || "", domain: "127.0.0.1", path: "/" }
        );
    }

    const resp = await page.goto(BASE + path, { waitUntil: "networkidle2", timeout: 30000 });
    await page.screenshot({ path: outfile, fullPage: true });

    // Pages built with LJ::res_includes set Site.has_remote (1 if logged in).
    const hasRemote = await page.evaluate(() =>
        typeof window.Site === "object" && window.Site && "has_remote" in window.Site
            ? Number(window.Site.has_remote)
            : null
    );
    await browser.close();

    const status = resp ? resp.status() : null;
    process.stderr.write("rendered " + path + " -> HTTP " + status + "\n");

    let rc = 0;
    if (expectLogin === "1") {
        if (!master) {
            process.stderr.write("[screenshot] error: not logged in (login set no session)\n");
            rc = 3;
        } else if (hasRemote === 0) {
            process.stderr.write(
                "[screenshot] error: not logged in (page has Site.has_remote = 0)\n"
            );
            rc = 3;
        } else if (hasRemote === null) {
            process.stderr.write(
                "[screenshot] note: page has no Site.has_remote; login checked by cookie only\n"
            );
        }
    }
    if (rc === 0 && status !== null && status >= 400 && allowError !== "1") {
        process.stderr.write(
            "[screenshot] error: HTTP " + status + " (PNG saved; pass --allow-error to accept it)\n"
        );
        rc = 2;
    }
    process.exit(rc);
})().catch((e) => {
    console.error(e);
    process.exit(1);
});
