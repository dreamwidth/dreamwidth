// src/codemirror/test/bundle.test.js
//
// The checked-in bundle is current, and carries the license of everything in it.
//
// Authors:
//     Mark Smith <mark@dreamwidth.org>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself.  For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { transform } from "esbuild";

import { bundle, OUTFILE } from "../build.js";

const shipped = readFileSync(OUTFILE, "utf8");

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("the checked-in bundle is what the sources and locked packages build", async () => {
    assert.ok((await bundle()) === shipped, "out of date: run npm run build");
});

// Goes by the file names esbuild leaves beside each module in the output, not by
// the list the build made its notices from.
test("every package with code in the bundle has its license there, also minified", async () => {
    const modules = shipped.matchAll(/^ *\/\/ (node_modules\/(?:@[^/]+\/)?[^/]+)\//gm);
    const packages = [...new Set([...modules].map((match) => match[1]))];
    assert.ok(packages.includes("node_modules/@codemirror/view"), "found the modules");

    // as bin/build-static.sh does for production
    const minified = (await transform(shipped, { target: "es6", minify: true })).code;

    for (const directory of packages) {
        const { name, version } = JSON.parse(read(`${directory}/package.json`));
        const license = read(`${directory}/LICENSE`).trimEnd();
        for (const [where, code] of [["bundle", shipped], ["minified bundle", minified]]) {
            assert.ok(code.includes(`${name} ${version}\n`), `${name} named in the ${where}`);
            assert.ok(code.includes(license), `license of ${name} in the ${where}`);
        }
    }
});
