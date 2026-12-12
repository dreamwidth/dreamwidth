// src/editor/src/image.js
//
// Images: making one from a dialog's values, editing one already in the
// document, the dialogs' width and height fields, and the inline size of a
// pasted one.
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
import { linkNode } from "./link.js";
import { newLinkIdentity } from "./schema.js";
import { appliedStyle, formatStyle, parseStyle } from "./style.js";

const PIXELS = /^0*[1-9]\d*$/;

// Alignment and spacing have no attribute of their own on the image node; they
// ride in `extra` with the rest of what the toolbar doesn't model.
const LAYOUT = ["align", "hspace", "vspace"];

const SIZE_PROPS = ["width", "height", "max-width"];

// A CSS length in whole pixels, or null for anything else.
function stylePixels(value) {
    const m = /^(\d*\.?\d+)px$/.exec(value || "");
    return (m && Math.round(Number(m[1]))) || null;
}

// Move an image's inline pixel size to its width and height attributes, which
// the editor keeps and the size controls set. Returns whether it had one.
function sizeFromStyle(img) {
    const style = {};
    appliedStyle(img.getAttribute("style")).forEach(([prop, value]) => (style[prop] = value));
    let width = stylePixels(style.width);
    let height = stylePixels(style.height);
    const max = stylePixels(style["max-width"]);
    if (!width && !height && !max) return false;

    // A side the style doesn't set keeps its attribute, except that a pair of
    // them, usually the full size, would stretch a picture resized on one side.
    const pair = img.hasAttribute("width") && img.hasAttribute("height");
    if (!pair || (!width && !height)) {
        if (!width && style.width != "auto") width = img.getAttribute("width");
        if (!height && style.height != "auto") height = img.getAttribute("height");
    }
    if (max && (width === null ? !height : !(Number(width) <= max))) {
        width = max;
        height = null;
    }
    [
        ["width", width],
        ["height", height],
    ].forEach(([name, value]) => {
        if (value === null) img.removeAttribute(name);
        else img.setAttribute(name, value);
    });

    // Left in the style, the old size would override an edited one. A relative
    // limit stays, and a relative width that was capped becomes one, so that
    // the picture still fits a narrow space.
    const decls = parseStyle(img.getAttribute("style"));
    if (decls) {
        const rest = decls.filter(
            ([prop]) => !SIZE_PROPS.includes(prop) || (prop == "max-width" && !max)
        );
        if (max && /%$/.test(style.width)) rest.push(["max-width", style.width]);
        if (rest.length) img.setAttribute("style", formatStyle(rest));
        else img.removeAttribute("style");
    }
    return true;
}

// Pasted HTML with its images' inline sizes moved to attributes. HTML with no
// such size is returned exactly as it came.
export function sizePastedImages(html) {
    // Template content is inert: nothing in it loads or runs.
    const tpl = document.createElement("template");
    tpl.innerHTML = html;
    const sized = Array.from(tpl.content.querySelectorAll("img[style]")).filter(sizeFromStyle);
    return sized.length ? tpl.innerHTML : html;
}

// An attribute as a one-line form field holds it.
function fieldValue(value) {
    return String(value == null ? "" : value)
        .replace(/[\r\n]/g, "")
        .trim();
}

// The attributes of a link to href, opening in target, keeping whatever else
// the link it replaces (if any) had.
function linkAttrs(href, target, link) {
    const extra = Object.assign({}, link && link.attrs.extra);
    if (target) extra.target = target;
    else delete extra.target;
    return { href: href, extra: Object.keys(extra).length ? extra : null };
}

// A blank width or height is left off, so the browser sizes that side.
export function newImage(schema, values) {
    const extra = {};
    LAYOUT.forEach((name) => {
        if (values[name]) extra[name] = values[name];
    });
    const marks = values.href
        ? [
              schema.marks.link.create(
                  Object.assign(linkAttrs(values.href, values.target), {
                      identity: newLinkIdentity(),
                  })
              ),
          ]
        : null;
    return schema.nodes.image.create(
        {
            src: values.src,
            alt: values.alt || "",
            width: values.width || null,
            height: values.height || null,
            extra: Object.keys(extra).length ? extra : null,
        },
        null,
        marks
    );
}

export function imageSelected(state) {
    const { selection } = state;
    return selection instanceof NodeSelection && selection.node.type == state.schema.nodes.image;
}

// An edit of the selected image, for a dialog: the values to show, and apply(),
// which writes back only the fields that now differ from them. Everything else
// about the image and the link around it (title, style, ...) stays as it was.
export function imageEdit(view) {
    const pos = view.state.selection.from;
    const node = view.state.selection.node;
    const values = {};
    ["src", "alt", "width", "height"].forEach((name) => {
        values[name] = fieldValue(node.attrs[name]);
    });
    LAYOUT.forEach((name) => {
        values[name] = fieldValue(node.attrs.extra && node.attrs.extra[name]);
    });
    const link = view.state.schema.marks.link.isInSet(node.marks);
    values.href = fieldValue(link && link.attrs.href);
    values.target = fieldValue(link && link.attrs.extra && link.attrs.extra.target);

    return {
        values: values,
        apply(entered) {
            // The editor may have been closed, or the image removed, meanwhile.
            if (view.isDestroyed || view.state.doc.nodeAt(pos) !== node) return false;

            const attrs = Object.assign({}, node.attrs);
            let changed = false;
            ["src", "alt", "width", "height"].concat(LAYOUT).forEach((name) => {
                // A dialog without this field leaves it alone.
                if (entered[name] === undefined) return;
                const value = fieldValue(entered[name]);
                if (value === values[name]) return;
                changed = true;
                if (!LAYOUT.includes(name)) {
                    attrs[name] = value || (name == "width" || name == "height" ? null : "");
                    return;
                }
                const extra = Object.assign({}, attrs.extra);
                if (value) extra[name] = value;
                else delete extra[name];
                attrs.extra = Object.keys(extra).length ? extra : null;
            });
            let tr = view.state.tr;
            if (entered.href !== undefined) {
                const href = fieldValue(entered.href);
                const target = fieldValue(entered.target);
                const relinked = href !== values.href;
                if (relinked || (href && target !== values.target)) {
                    // An address left as shown is kept exactly as it was.
                    const to = relinked ? href : link.attrs.href;
                    tr = linkNode(view.state, pos, href ? linkAttrs(to, target, link) : false);
                }
            }
            // This keeps the marks just set on the image.
            if (changed) tr.setNodeMarkup(pos, null, attrs);
            if (tr.docChanged) {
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
