// src/codemirror/build.js
//
// Builds htdocs/js/vendor/dw-codemirror.js, with the license of every package
// that has code in it written at the top.
//
// Authors:
//     Mark Smith <mark@dreamwidth.org>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself.  For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const ROOT = dirname(fileURLToPath(import.meta.url));
export const OUTFILE = join(ROOT, "../../htdocs/js/vendor/dw-codemirror.js");

const LICENSE_FILE = /^(licen[cs]e|copying|notice)/i;

// The directories of the packages with code in the output, going by esbuild's
// own account of it. A package that was imported and then shaken out has none.
function packagesIn(metafile) {
    const found = new Set();
    for (const output of Object.values(metafile.outputs)) {
        for (const [input, { bytesInOutput }] of Object.entries(output.inputs)) {
            const match = input.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//);
            if (match && bytesInOutput > 0) found.add(match[1]);
        }
    }
    return [...found].sort();
}

// A comment holding each package's license files, word for word. It starts with
// "/*!" so that minifying the bundle keeps it.
function notices(directories) {
    const sections = directories.map((directory) => {
        const path = join(ROOT, directory);
        const { name, version } = JSON.parse(readFileSync(join(path, "package.json"), "utf8"));
        const files = readdirSync(path).filter((file) => LICENSE_FILE.test(file)).sort();
        if (!files.length) throw new Error(`${name} has no license file to include`);

        const texts = files.map((file) => readFileSync(join(path, file), "utf8").trimEnd());
        if (texts.some((text) => text.includes("*/"))) {
            throw new Error(`the license of ${name} would end the comment holding it`);
        }
        return `${"=".repeat(78)}\n${name} ${version}\n\n${texts.join("\n\n")}\n`;
    });

    return [
        "/*!",
        "This file includes the third-party packages below, each under the license",
        "reproduced with it. The rest is from Dreamwidth's src/codemirror, under the",
        "same terms as Perl itself.",
        "",
        sections.join("\n") + "*/",
        "",
    ].join("\n");
}

export async function bundle() {
    const result = await esbuild.build({
        absWorkingDir: ROOT,
        entryPoints: ["src/index.js"],
        bundle: true,
        format: "iife",
        globalName: "DWCodeMirror",
        target: "es2018",
        legalComments: "inline",
        outfile: OUTFILE,
        metafile: true,
        write: false,
    });
    return notices(packagesIn(result.metafile)) + result.outputFiles[0].text;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    writeFileSync(OUTFILE, await bundle());
}
