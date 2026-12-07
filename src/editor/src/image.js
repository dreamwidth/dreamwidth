// src/editor/src/image.js
//
// Images: making one from a dialog's values, editing one already in the
// document, and the dialogs' width and height fields.
//
// Authors:
//     Mark Smith <mark@qq.is>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself.  For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

import { NodeSelection } from "prosemirror-state";

const PIXELS = /^0*[1-9]\d*$/;

// An attribute as a one-line form field holds it.
function fieldValue(value) {
    return String(value == null ? "" : value)
        .replace(/[\r\n]/g, "")
        .trim();
}

// A blank width or height is left off, so the browser sizes that side.
export function newImage(schema, values) {
    return schema.nodes.image.create({
        src: values.src,
        alt: values.alt || "",
        width: values.width || null,
        height: values.height || null,
    });
}

export function imageSelected(state) {
    const { selection } = state;
    return selection instanceof NodeSelection && selection.node.type == state.schema.nodes.image;
}

// An edit of the selected image, for a dialog: the values to show, and apply(),
// which writes back only the fields that now differ from them. Everything else
// about the image (title, style, the link around it) stays as it was.
export function imageEdit(view) {
    const pos = view.state.selection.from;
    const node = view.state.selection.node;
    const values = {};
    ["src", "alt", "width", "height"].forEach((name) => {
        values[name] = fieldValue(node.attrs[name]);
    });

    return {
        values: values,
        apply(entered) {
            // The editor may have been closed, or the image removed, meanwhile.
            if (view.isDestroyed || view.state.doc.nodeAt(pos) !== node) return false;

            const attrs = Object.assign({}, node.attrs);
            let changed = false;
            Object.keys(values).forEach((name) => {
                const value = fieldValue(entered[name]);
                if (value === values[name]) return;
                attrs[name] = value || (name == "width" || name == "height" ? null : "");
                changed = true;
            });
            if (changed) {
                const tr = view.state.tr.setNodeMarkup(pos, null, attrs);
                tr.setSelection(NodeSelection.create(tr.doc, pos));
                view.dispatch(tr.scrollIntoView());
            }
            view.focus();
            return true;
        },
    };
}

function proportionalSize(value, original, other) {
    if (typeof BigInt == "function") {
        const divisor = BigInt(original);
        const pixels = (BigInt(value) * BigInt(other) + divisor / BigInt(2)) / divisor;
        return String(pixels || 1);
    }

    // Older browsers can calculate ordinary dimensions with numbers. Let the
    // browser size the other side automatically when that loses precision.
    const product = Number(value) * Number(other);
    if (![product, Number(original)].every(Number.isSafeInteger)) return "";
    return String(Math.max(1, Math.round(product / Number(original))));
}

// Behaviour for a dialog's width and height fields. Each takes whole pixels or
// nothing (a value it started with, such as "50%", may also stay). When both
// started in pixels, typing one scales the other to match, until the author
// types in that one too. reset() sets the starting values.
export function imageSizeFields(width, height, invalidMessage) {
    const fields = [width, height];
    let start = ["", ""];
    let typed = [false, false];

    function validate() {
        fields.forEach((field, i) => {
            const value = field.value.trim();
            const valid = !value || value == start[i] || PIXELS.test(value);
            field.setCustomValidity(valid ? "" : invalidMessage);
        });
    }

    fields.forEach((field, i) => {
        field.addEventListener("input", () => {
            const other = 1 - i;
            typed[i] = true;
            if (!typed[other] && start.every((value) => PIXELS.test(value))) {
                const value = field.value.trim();
                fields[other].value = PIXELS.test(value)
                    ? proportionalSize(value, start[i], start[other])
                    : start[other];
            }
            // Back where it started, so neither side counts as typed.
            if (fields.every((f, n) => f.value == start[n])) typed = [false, false];
            validate();
        });
    });

    return {
        reset(widthValue, heightValue) {
            start = [fieldValue(widthValue), fieldValue(heightValue)];
            typed = [false, false];
            fields.forEach((field, i) => (field.value = start[i]));
            validate();
        },
    };
}
