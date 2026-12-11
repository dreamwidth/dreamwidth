// src/codemirror/src/common.js
//
// The configuration every Dreamwidth source editor shares: on its own it behaves
// like a text box with colored source, completing, closing, indenting and
// checking nothing. A language can add to that with its extensions.
//
// Authors:
//     Mark Smith <mark@dreamwidth.org>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself.  For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

import { Annotation, EditorState, Transaction } from "@codemirror/state";
import { EditorView, keymap, placeholder } from "@codemirror/view";
import { history, historyKeymap, insertNewline, standardKeymap } from "@codemirror/commands";
import { syntaxHighlighting } from "@codemirror/language";
import { tagHighlighter, tags } from "@lezer/highlight";

// Class names only: the colors come from the site's stylesheets, so that they
// can follow the skin.
export const highlighter = tagHighlighter([
    { tag: [tags.tagName, tags.angleBracket], class: "dw-tok-tag" },
    { tag: tags.attributeName, class: "dw-tok-attr" },
    { tag: tags.attributeValue, class: "dw-tok-value" },
    { tag: tags.comment, class: "dw-tok-comment" },
]);

// Marks a change that copies the form field, which isn't an edit by the user.
const mirrored = Annotation.define();

// Returning true keeps CodeMirror's own handler, and the browser's, from running.
function nothingSelected(event, view) {
    return view.state.selection.ranges.every((range) => range.empty);
}

// options: doc, anchor, head, attributes (for the editable element),
// placeholder, onChange (every edit by the user), onBlur (the editor lost
// focus), highlighter, extensions (the language).
export function createEditor(parent, options) {
    const length = options.doc.length;
    const within = (pos) => Math.max(0, Math.min(pos || 0, length));

    const view = new EditorView({
        parent,
        state: EditorState.create({
            doc: options.doc,
            selection: { anchor: within(options.anchor), head: within(options.head) },
            extensions: [
                history(),
                // Enter inserts a newline and nothing else. Tab is left unbound,
                // so it moves focus.
                keymap.of([
                    { key: "Enter", run: insertNewline, shift: insertNewline },
                    ...standardKeymap,
                    ...historyKeymap,
                ]),
                EditorView.lineWrapping,
                EditorState.tabSize.of(8),
                syntaxHighlighting(options.highlighter || highlighter),
                EditorView.contentAttributes.of(options.attributes || {}),
                options.placeholder ? placeholder(options.placeholder) : [],
                EditorView.updateListener.of((update) => {
                    if (!update.docChanged || !options.onChange) return;
                    if (update.transactions.some((tr) => tr.annotation(mirrored))) return;
                    options.onChange();
                }),
                // As in a textarea, Copy and Cut with nothing selected do
                // nothing, instead of taking the whole line.
                EditorView.domEventHandlers({
                    copy: nothingSelected,
                    cut: nothingSelected,
                }),
                // Straight from the DOM event: the view's own focus updates come
                // later, which can be after the page has started to leave.
                EditorView.domEventHandlers({
                    blur: () => {
                        if (options.onBlur) options.onBlur();
                    },
                }),
                options.extensions || [],
            ],
        }),
    });

    return {
        view,
        dom: view.dom,
        value: () => view.state.doc.toString(),
        selection: () => {
            const range = view.state.selection.main;
            return { anchor: range.anchor, head: range.head };
        },
        // Take on the field's text, after something else has written to it.
        setValue(text) {
            view.dispatch({
                changes: { from: 0, to: view.state.doc.length, insert: text },
                annotations: [mirrored.of(true), Transaction.addToHistory.of(false)],
            });
        },
        // Replace the selection, as one undoable edit.
        insert(text) {
            view.dispatch(view.state.replaceSelection(text), {
                userEvent: "input.paste",
                scrollIntoView: true,
            });
        },
        scrollTop: () => view.scrollDOM.scrollTop,
        setScrollTop(top) {
            view.requestMeasure({ read: () => null, write: () => { view.scrollDOM.scrollTop = top; } });
        },
        hasFocus: () => view.hasFocus,
        focus: () => view.focus(),
        destroy: () => view.destroy(),
    };
}
