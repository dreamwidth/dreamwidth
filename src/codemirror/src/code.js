// src/codemirror/src/code.js
//
// The code editors for S2 layers and custom CSS, which stand in for a form's
// textarea: line numbers, automatic indentation, and completion on request.
//
// Their languages are CodeMirror's "legacy" stream parsers, so a token is named
// the same as it always has been here ("keyword", "variable-2", ...), and the
// completion code can ask about the token at the cursor.
//
// Authors:
//     Mark Smith <mark@dreamwidth.org>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself.  For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

import { acceptCompletion, autocompletion, startCompletion } from "@codemirror/autocomplete";
import { defaultKeymap } from "@codemirror/commands";
import { indentOnInput, StreamLanguage, StringStream } from "@codemirror/language";
import { EditorState, Prec } from "@codemirror/state";
import { EditorView, keymap, lineNumbers } from "@codemirror/view";
import { tagHighlighter, tags } from "@lezer/highlight";

import { createEditor } from "./common.js";

const TAB_SIZE = 4;
const INDENT_UNIT = 2;

export const highlighter = tagHighlighter(
    [
        ["keyword", tags.keyword],
        ["atom", tags.atom],
        ["number", tags.number],
        ["def", tags.definition(tags.variableName)],
        ["variable-2", tags.special(tags.variableName)],
        ["variable-3", [tags.local(tags.variableName), tags.constant(tags.variableName),
            tags.function(tags.variableName)]],
        ["type", tags.typeName],
        ["builtin", tags.standard(tags.variableName)],
        ["qualifier", tags.modifier],
        ["tag", [tags.tagName, tags.angleBracket]],
        ["attribute", tags.attributeName],
        ["string", tags.string],
        ["string-2", tags.special(tags.string)],
        ["comment", tags.comment],
        ["meta", tags.meta],
        ["bracket", tags.bracket],
        ["error", tags.invalid],
    ].map(([name, tag]) => ({ tag, class: `dw-tok-${name}` })),
);

export function language(parser) {
    return StreamLanguage.define({
        ...parser,
        tokenTable: { "variable-3": tags.local(tags.variableName) },
    });
}

// The whole token around position ch of line number n (both from 0), and the
// parser's state after it. At the start of a line it is an empty token.
export function tokenAt(parser, lines, n, ch) {
    const state = parser.startState(INDENT_UNIT);
    let start = 0;
    let end = 0;
    let type = null;
    for (let i = 0; i <= n; i++) {
        const stream = new StringStream(lines[i], TAB_SIZE, INDENT_UNIT);
        if (!lines[i] && parser.blankLine) parser.blankLine(state, INDENT_UNIT);
        while (!stream.eol() && (i < n || stream.pos < ch)) {
            stream.start = stream.pos;
            type = parser.token(stream, state);
            start = stream.start;
            end = stream.pos;
        }
    }
    if (ch === 0) {
        start = end = 0;
        type = null;
    }
    return { start, end, string: lines[n].slice(start, end), type, state };
}

// What the completion functions and the key bindings get to work with. Positions
// are { line, ch }, both from 0.
function cursorFor(parser, view) {
    const { state } = view;
    const lines = () => state.doc.toString().split("\n");
    return {
        getCursor() {
            const head = state.selection.main.head;
            const line = state.doc.lineAt(head);
            return { line: line.number - 1, ch: head - line.from };
        },
        getLine: (n) => state.doc.line(n + 1).text,
        getTokenAt: (pos) => tokenAt(parser, lines(), pos.line, Math.max(pos.ch || 0, 0)),
        indent() {
            view.dispatch(state.replaceSelection(" ".repeat(INDENT_UNIT)), {
                userEvent: "input",
                scrollIntoView: true,
            });
        },
        complete: () => complete(parser, view),
    };
}

// hint(cursor) returns { list, from, to } or nothing.
const hints = new WeakMap();

function suggestions(parser, view) {
    const found = hints.get(view)(cursorFor(parser, view));
    if (!found || !found.list || !found.list.length) return null;
    // a column outside the line means its start or end, never another line
    const offset = ({ line, ch }) => {
        const { from, length } = view.state.doc.line(line + 1);
        return from + Math.max(0, Math.min(ch, length));
    };
    return {
        from: offset(found.from),
        to: offset(found.to),
        options: found.list.map((label) => ({ label })),
        filter: false,
    };
}

// A lone suggestion goes straight in; otherwise the list opens.
function complete(parser, view) {
    if (!view.state.selection.main.empty) return;
    const found = suggestions(parser, view);
    if (found && found.options.length === 1) {
        const text = found.options[0].label;
        view.dispatch({
            changes: { from: found.from, to: found.to, insert: text },
            selection: { anchor: found.from + text.length },
            userEvent: "input.complete",
        });
    } else if (found) {
        startCompletion(view);
    }
}

// Puts a code editor in place of the textarea, which stays the field the form
// posts and holds a copy of the text at all times.
//
// options: hint (see above), keys (a map of key names to functions of the
// cursor, which replace the usual meaning of the key).
export function fromTextArea(textarea, parser, options, extensions) {
    const box = document.createElement("div");
    box.className = "dw-code";
    textarea.parentNode.insertBefore(box, textarea.nextSibling);

    const label = textarea.labels && textarea.labels[0];
    const bindings = Object.keys(options.keys || {}).map((key) => ({
        key,
        run(view) {
            options.keys[key](cursorFor(parser, view));
            return true;
        },
    }));

    const editor = createEditor(box, {
        doc: textarea.value,
        highlighter,
        attributes: {
            "aria-label": label ? label.textContent.trim() : textarea.name,
        },
        onChange: () => save(),
        extensions: Prec.high([
            language(parser),
            lineNumbers(),
            EditorState.tabSize.of(TAB_SIZE),
            indentOnInput(),
            autocompletion({
                override: [(context) => suggestions(parser, context.view)],
                activateOnTyping: false,
                icons: false,
                // the whole list scrolls, however long
                maxRenderedOptions: Infinity,
            }),
            // ahead of the editor's own keys while the list is open
            Prec.highest(keymap.of([{ key: "Tab", run: acceptCompletion }])),
            keymap.of([...bindings, ...defaultKeymap]),
            extensions || [],
        ]),
    });
    hints.set(editor.view, options.hint);
    textarea.style.display = "none";

    function save() {
        textarea.value = editor.value();
    }
    if (textarea.form) textarea.form.addEventListener("submit", save);

    return {
        save,
        focus: editor.focus,
        // to the end of a line, numbered from 0
        moveToLine(n) {
            const doc = editor.view.state.doc;
            const line = doc.line(Math.max(1, Math.min(n + 1, doc.lines)));
            editor.view.dispatch({
                selection: { anchor: line.to },
                effects: EditorView.scrollIntoView(line.to, { y: "center" }),
            });
            editor.focus();
        },
    };
}
