// src/codemirror/src/html.js
//
// HTML source, including Dreamwidth's own tags. This is the language alone,
// without the package's tag auto-closing or completion.
//
// Authors:
//     Mark Smith <mark@dreamwidth.org>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself.  For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

import { LRLanguage } from "@codemirror/language";
import { parser } from "@lezer/html";

import { createEditor } from "./common.js";

// Close tags aren't matched against open ones. Tags like <lj user="..."> and
// <user name="..."> never close, and matching would leave the close tags after
// them uncolored.
export const language = LRLanguage.define({
    name: "html",
    parser: parser.configure({ dialect: "noMatch" }),
});

export function html(parent, options) {
    return createEditor(parent, { ...options, extensions: language });
}
