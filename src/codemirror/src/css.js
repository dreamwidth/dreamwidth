// src/codemirror/src/css.js
//
// The custom CSS editor, and what it offers to complete.
//
// Authors:
//     Mark Smith <mark@dreamwidth.org>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself.  For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

/*!
The CSS completion rules are adapted from CodeMirror 5's addon/hint/css-hint.js.

MIT License

Copyright (C) 2017 by Marijn Haverbeke <marijnh@gmail.com> and others

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
import { css as parser, keywords } from "@codemirror/legacy-modes/mode/css";

import { fromTextArea } from "./code.js";

const PSEUDO_CLASSES = [
    "active", "after", "before", "checked", "default", "disabled", "empty", "enabled",
    "first-child", "first-letter", "first-line", "first-of-type", "focus", "hover", "in-range",
    "indeterminate", "invalid", "lang", "last-child", "last-of-type", "link", "not", "nth-child",
    "nth-last-child", "nth-last-of-type", "nth-of-type", "only-of-type", "only-child", "optional",
    "out-of-range", "placeholder", "read-only", "read-write", "required", "root", "selection",
    "target", "valid", "visited",
];

export { parser };

export function hint(cursor) {
    const cur = cursor.getCursor();
    const token = cursor.getTokenAt(cur);

    if (token.type === "keyword" && "!important".indexOf(token.string) === 0) {
        return {
            list: ["!important"],
            from: { line: cur.line, ch: token.start },
            to: { line: cur.line, ch: token.end },
        };
    }

    let start = token.start;
    let end = cur.ch;
    let word = token.string.slice(0, end - start);
    if (/[^\w$_-]/.test(word)) {
        word = "";
        start = end = cur.ch;
    }

    const state = token.state.state;
    let words = [];
    // "variableName.constant" is a partly typed pseudo-class
    if (state === "pseudo" || token.type === "variableName.constant") words = PSEUDO_CLASSES;
    else if (state === "block" || state === "maybeprop") words = keywords.properties;
    else if (state === "prop" || state === "parens" || state === "at" || state === "params") {
        words = keywords.values.concat(keywords.colors);
    }

    return {
        list: words.filter((name) => name.indexOf(word) === 0),
        from: { line: cur.line, ch: start },
        to: { line: cur.line, ch: end },
    };
}

export function css(textarea, options) {
    return fromTextArea(textarea, parser, { ...options, hint });
}
