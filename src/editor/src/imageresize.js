// src/editor/src/imageresize.js
//
// Drag-resizing the selected image from a handle on its corner. The handle
// sits over the editable area, not in it, so the document's markup, and the
// image's own clicks and drag-to-move, are as they were.
//
// Authors:
//     Mark Smith <mark@qq.is>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself.  For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

import { Plugin, NodeSelection } from "prosemirror-state";
import { closeHistory } from "prosemirror-history";
import { imageSelected } from "./image.js";

// The sides a resize writes: those the image already sets, else the width
// alone, which leaves the height to follow the picture's own proportions.
function sidesToSet(attrs) {
    const sides = ["width", "height"].filter((name) => attrs[name]);
    return sides.length ? sides : ["width"];
}

// Whether the image's own style="" would override what a resize writes. That
// style is the author's, so it isn't rewritten: there's just no handle.
function styleSetsSize(attrs, sides, img) {
    const probe = document.createElement("span");
    probe.style.cssText = (attrs.extra && attrs.extra.style) || "";
    const style = probe.style;
    const logical = [style.inlineSize, style.blockSize];
    if ([style.width, style.height, ...logical].some((value) => value && value != "auto")) {
        return true;
    }

    const writingMode = logical.some(Boolean) && window.getComputedStyle(img).writingMode;
    const axes = writingMode && !writingMode.startsWith("horizontal")
        ? { width: style.blockSize, height: style.inlineSize }
        : { width: style.inlineSize, height: style.blockSize };
    return sides.every((name) => style[name] == "auto" || axes[name] == "auto");
}

// Where the handle goes: the bottom corner on the side that moves as the image
// grows (the left one for an image held to the right).
function corner(img) {
    const style = window.getComputedStyle(img);
    const float = style.cssFloat || "none";
    const left = float == "right" || (float == "none" && style.textAlign == "right");
    const rect = img.getBoundingClientRect();
    return { x: left ? rect.left : rect.right, y: rect.bottom, left: left };
}

// Whether that point shows: inside the editor box and anything else scrolling
// or clipping the image.
function inView(view, img, point) {
    for (let el = img.parentNode; el; el = el.parentNode) {
        const style = el == view.dom ? null : window.getComputedStyle(el);
        const clips =
            !style ||
            (style.display != "inline" &&
                /auto|scroll|hidden|clip/.test(
                    [style.overflow, style.overflowX, style.overflowY].join(" ")
                ));
        if (clips) {
            const rect = el.getBoundingClientRect();
            const left = rect.left + el.clientLeft;
            const top = rect.top + el.clientTop;
            if (
                point.x < left - 1 ||
                point.x > left + el.clientWidth + 1 ||
                point.y < top - 1 ||
                point.y > top + el.clientHeight + 1
            )
                return false;
        }
        if (el == view.dom) return true;
    }
    return false;
}

const pixels = (value) => String(Math.max(1, Math.round(value)));

function resizeHandle(view) {
    // Without pointer events a handle could not be dragged.
    if (!window.PointerEvent) return {};

    const host = view.dom.parentNode;
    const handle = document.createElement("div");
    handle.className = "dw-editor-resize";
    handle.setAttribute("aria-hidden", "true"); // keyboard users have the dialog
    handle.hidden = true;
    host.appendChild(handle);

    let drag = null;
    let waiting = false;
    let destroyed = false;
    let watched = null;

    // The selected image, if it can be resized.
    function target() {
        if (!view.editable || !imageSelected(view.state)) return null;
        const { from, node } = view.state.selection;
        const img = view.nodeDOM(from);
        // Until the picture has loaded there is no size to scale.
        if (!img || img.nodeName != "IMG" || !img.naturalWidth) return null;
        const sides = sidesToSet(node.attrs);
        if (styleSetsSize(node.attrs, sides, img)) return null;
        return { pos: from, node: node, img: img, sides: sides };
    }

    function place() {
        const found = drag || target();
        watch(found && found.img);
        if (!found) {
            handle.hidden = true;
            return;
        }
        const at = corner(found.img);
        const visible = inView(view, found.img, at);
        // Mid-drag it stays in the page, still holding the pointer.
        handle.hidden = !drag && !visible;
        handle.style.opacity = visible ? "" : "0";
        const box = host.getBoundingClientRect();
        handle.style.left = at.x - box.left - host.clientLeft + "px";
        handle.style.top = at.y - box.top - host.clientTop + "px";
        handle.classList.toggle("dw-editor-resize-left", at.left);
    }

    // Measure after the page has laid out whatever just changed.
    function schedule() {
        if (waiting) return;
        waiting = true;
        const run = () => {
            waiting = false;
            if (!destroyed) place();
        };
        if (window.requestAnimationFrame) window.requestAnimationFrame(run);
        else setTimeout(run, 0);
    }

    const observer = window.ResizeObserver ? new window.ResizeObserver(schedule) : null;
    function watch(img) {
        if (!observer || (img || null) === watched) return;
        if (watched) observer.unobserve(watched);
        watched = img || null;
        if (watched) observer.observe(watched);
    }

    // Show the size on the image itself, through the same attributes a release
    // saves, so the page's styles treat both alike.
    function preview(size) {
        drag.size = size;
        drag.before.forEach(([name, value]) => {
            if (size) drag.img.setAttribute(name, size[name]);
            else if (value == null) drag.img.removeAttribute(name);
            else drag.img.setAttribute(name, value);
        });
    }

    function onMove(event) {
        if (event.pointerId != drag.id) return;
        const x = ((drag.left ? -1 : 1) * (event.clientX - drag.x)) / drag.width;
        const y = (event.clientY - drag.y) / drag.height;
        // Whichever way the pointer has gone further, for the image's shape, leads.
        const scale = 1 + (Math.abs(x) > Math.abs(y) ? x : y);
        const atScale = (factor) => ({
            width: pixels(drag.width * factor),
            height: pixels(drag.height * factor),
        });
        const apply = (size) => {
            const same = drag.sides.every((name) => size[name] == pixels(drag[name]));
            preview(same ? null : size);
        };

        const wanted = atScale(scale);
        apply(wanted);
        if (drag.size) {
            // CSS can clamp one axis independently, for example with max-width.
            // Use the limiting rendered axis for both sides to keep the ratio.
            const rendered = window.getComputedStyle(drag.img);
            let fitted = scale;
            for (const side of ["width", "height"]) {
                const used = parseFloat(rendered[side]);
                if (!(used > 0)) continue;
                const difference = used - Number(wanted[side]);
                if (scale >= 1 && difference < -0.5) fitted = Math.min(fitted, used / drag[side]);
                if (scale < 1 && difference > 0.5) fitted = Math.max(fitted, used / drag[side]);
            }
            if (fitted != scale) apply(atScale(fitted));
        }
        place();
    }

    function onUp(event) {
        if (event.pointerId != drag.id) return;
        onMove(event);
        finish(true);
    }

    function onCancel(event) {
        if (event.pointerId == drag.id) finish(false);
    }

    function onKey(event) {
        if (event.key != "Escape" && event.key != "Esc") return;
        event.preventDefault();
        event.stopPropagation();
        finish(false);
    }

    const dragEvents = [
        ["pointermove", onMove],
        ["pointerup", onUp],
        ["pointercancel", onCancel],
        ["keydown", onKey],
    ];

    // End a drag: save the new size if it was released on one, as one step to
    // undo; otherwise leave the image as it was.
    function finish(save) {
        if (!drag) return;
        const done = drag;
        const size = done.size;
        preview(null);
        drag = null;
        dragEvents.forEach(([type, fn]) => document.removeEventListener(type, fn, true));

        if (save && size && !view.isDestroyed && view.state.doc.nodeAt(done.pos) === done.node) {
            const attrs = Object.assign({}, done.node.attrs);
            done.sides.forEach((name) => (attrs[name] = size[name]));
            const tr = closeHistory(view.state.tr).setNodeMarkup(done.pos, null, attrs);
            tr.setSelection(NodeSelection.create(tr.doc, done.pos));
            view.dispatch(tr);
            view.focus();
        }
        schedule();
    }

    handle.addEventListener("pointerdown", (event) => {
        if (drag || event.button != 0 || event.isPrimary === false) return;
        const found = target();
        if (!found) return;
        event.preventDefault(); // keep the editor's focus and selection

        // The computed size is in the same terms as the attributes, whichever
        // box-sizing the page uses.
        const style = window.getComputedStyle(found.img);
        const width = parseFloat(style.width);
        const height = parseFloat(style.height);
        if (!(width > 0 && height > 0)) return;

        drag = Object.assign(found, {
            id: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            width: width,
            height: height,
            left: corner(found.img).left,
            before: found.sides.map((name) => [name, found.img.getAttribute(name)]),
            size: null,
        });
        if (handle.setPointerCapture) handle.setPointerCapture(event.pointerId);
        dragEvents.forEach(([type, fn]) => document.addEventListener(type, fn, true));
    });

    // Neither scroll nor load bubbles, so both are caught on the way down.
    host.addEventListener("scroll", schedule, true);
    host.addEventListener("load", schedule, true);
    window.addEventListener("resize", schedule);
    if (observer) {
        observer.observe(host);
        observer.observe(view.dom);
    }
    schedule();

    return {
        update() {
            const { selection } = view.state;
            if (drag && (selection.from != drag.pos || selection.node !== drag.node)) finish(false);
            schedule();
        },
        destroy() {
            finish(false);
            destroyed = true;
            host.removeEventListener("scroll", schedule, true);
            host.removeEventListener("load", schedule, true);
            window.removeEventListener("resize", schedule);
            if (observer) observer.disconnect();
            handle.remove();
        },
    };
}

export function imageResize() {
    return new Plugin({ view: resizeHandle });
}
