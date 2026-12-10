// src/codemirror/src/s2.js
//
// The S2 layer editor's language. The text between triple quotes is usually CSS
// or markup, and is colored as that.
//
// Authors:
//     Mark Smith <mark@dreamwidth.org>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself.  For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

import { indentSelection } from "@codemirror/commands";
import { css, keywords } from "@codemirror/legacy-modes/mode/css";
import { simpleMode } from "@codemirror/legacy-modes/mode/simple-mode";
import { xml } from "@codemirror/legacy-modes/mode/xml";
import { EditorState } from "@codemirror/state";
import { keymap } from "@codemirror/view";

import { fromTextArea, tokenAt } from "./code.js";

const code = simpleMode({
    start: [
        // Multi-token checks come first, so the group matches happen before the
        // individual ones.
        { regex: /(\$\*?)([\w_]*)(->)([\w_]*)/, token: [null, "variable-2", "operator", "def"] },
        { regex: /(\$\*?)([\w_]*)(\.)([\w_]*)/, token: [null, "variable-2", "operator", "property"] },
        {
            regex: /(property)(\s+)(use)(\s+)([\w_]+)/,
            token: ["keyword", null, "builtin", null, "variable-2"],
        },
        { regex: /(set)(\s+)([\w_]+)/, token: ["keyword", null, "variable-2"] },
        { regex: /([\w_]+)(::)([\w_]*)/, token: ["type", "operator", "def"] },
        { regex: /(function)(\s+)([A-Za-z0-9_]+)/, token: ["keyword", null, "def"] },
        {
            regex: /(var)(\s+)(readonly)(\s+)([\[\]\(\){}\w]+)(\s+)([\w$]+)/,
            token: ["keyword", null, "property", null, "type", null, "variable-3"],
        },
        {
            regex: /(var)(\s+)([\[\]\(\)\{\}\w]+)(\s+)([\w$]+)/,
            token: ["keyword", null, "type", null, "variable-2"],
        },

        // reserved words
        {
            regex: /(?:class|else|elseif|function|if|builtin|property|var|while|foreach|while|for|not|and|or|xor|extends|return|delete|defined|new|true|false|reverse|size|isnull|instanceof|as|isa|break|continue)\b/,
            token: "keyword",
        },
        { regex: /(?:use|set|print|println|push|pop)\b/, token: "builtin" },
        { regex: /(?:layerinfo|propgroup)\b/, token: "meta" },
        { regex: /(?:builtin|readonly|static)\b/, token: "property" },
        { regex: /(?:string|int|bool)\b/, token: "type" },

        // simple type checks
        { regex: /true|false|null|undefined/, token: "atom" },
        { regex: /0x[a-f\d]+|[-+]?(?:\.\d+|\d+\.?\d*)(?:e[-+]?\d+)?/i, token: "number" },
        { regex: /#.*/, token: "comment" },
        { regex: /[-+\/*=<>!.]+/, token: "operator" },
        { regex: /"(?:[^\\]|\\.)*?(?:"|$)/, token: "string" },
        { regex: /(\$\*?)([\w_]*)/, token: [null, "variable-2"] },

        // these guide automatic indentation
        { regex: /[\{\[\(]/, indent: true },
        { regex: /[\}\]\)]/, dedent: true },
    ],
});

const QUOTES = '"""';
const inner = { css, xml };

function copy(mode, state) {
    if (mode.copyState) return mode.copyState(state);
    const result = {};
    for (const key in state) {
        const value = state[key];
        result[key] = Array.isArray(value) ? value.slice() : value;
    }
    return result;
}

export const parser = {
    startState: (indentUnit) => ({
        outer: code.startState(indentUnit),
        mode: null,     // "css" or "xml" inside triple quotes
        inner: null,
    }),
    copyState: (state) => ({
        outer: code.copyState(state.outer),
        mode: state.mode,
        inner: state.mode && copy(inner[state.mode], state.inner),
    }),
    token(stream, state) {
        if (state.mode) {
            if (stream.match(QUOTES)) {
                state.mode = state.inner = null;
                return "string";
            }
            const style = inner[state.mode].token(stream, state.inner);
            // an inner token must not swallow the closing quotes
            const end = stream.current().indexOf(QUOTES);
            if (end > 0) stream.pos = stream.start + end;
            return style;
        }
        if (!state.outer.pending && stream.match(QUOTES)) {
            state.mode = stream.peek() === "<" ? "xml" : "css";
            state.inner = inner[state.mode].startState(stream.indentUnit);
            return "string";
        }
        return code.token(stream, state.outer);
    },
    indent(state, textAfter, context) {
        if (!state.mode) return code.indent(state.outer, textAfter, context);
        const mode = inner[state.mode];
        return mode.indent ? mode.indent(state.inner, textAfter, context) : null;
    },
};

// Between triple quotes there is no S2 to complete: CSS offers its words, and
// markup nothing.
export function hintIn(s2Hint) {
    return (cursor) => {
        const cur = cursor.getCursor();
        const token = cursor.getTokenAt(cur);
        if (!token.state.mode) return s2Hint(cursor);
        if (token.state.mode !== "css") return null;

        let word = token.string.slice(0, cur.ch - token.start);
        let from = token.start;
        if (!/\w$/.test(word)) {
            word = "";
            from = cur.ch;
        }
        return {
            list: [...new Set(keywords.all)].filter((name) => name.indexOf(word) === 0).sort(),
            from: { line: cur.line, ch: from },
            to: cur,
        };
    };
}

// Typing a closing brace or tag moves its line back, in CSS and markup only.
const CLOSERS = { css: /^\s*\}$/, xml: /^\s*<\/[\s\w:]+>$/ };

const reindent = EditorState.languageData.of((state, pos) => {
    // This is asked where the cursor was before the keystroke. Parsing reads the
    // whole layer up to here, so only do it where a closer could be starting.
    const line = state.doc.lineAt(pos);
    if (!/^\s*(<(\/[\s\w:]*)?)?$/.test(line.text.slice(0, pos - line.from))) return [];

    const { mode } = tokenAt(parser, state.doc.toString().split("\n"), line.number - 1, 0).state;
    return mode ? [{ indentOnInput: CLOSERS[mode] }] : [];
});

export function s2(textarea, options) {
    return fromTextArea(textarea, parser, { ...options, hint: hintIn(options.hint) }, [
        reindent,
        // reindents the current line, or the selected lines
        keymap.of([{ key: "Shift-Tab", run: indentSelection }]),
    ]);
}
