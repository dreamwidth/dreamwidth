// Native image insertion dialog (a Foundation reveal modal). Inserts into the
// rich text editor when it is mounted, otherwise into the plain textarea. The
// editor also opens it to change an image already in the entry.
// Copyright (c) 2026 by Dreamwidth Studios, LLC. Same terms as Perl itself.
(function ($) {
    "use strict";
    $(function () {
        var body = document.getElementById("entry-body");
        var editor = document.getElementById("editor");
        var $modal = $("#js-image-insert");
        var open = document.querySelector("[data-image-insert-open]");
        if (!body || !editor || !$modal.length || !open) return;
        var url = document.getElementById("entry-image-url");
        var alt = document.getElementById("entry-image-alt");
        var width = document.getElementById("entry-image-width");
        var height = document.getElementById("entry-image-height");
        var sizes = window.DWEditor &&
            DWEditor.imageSizeFields(width, height, width.getAttribute("data-invalid-text"));
        if (!sizes) {
            width.pattern = height.pattern = "0*[1-9][0-9]*";
        }
        var editing = null;   // the rich editor's image edit, while changing one
        var fromEditor = false;

        // The title and confirm button read differently when changing an image.
        var $labels = $modal.find("[data-edit-text]");
        $labels.each(function () { $(this).data("insertText", $(this).text()); });

        var rich = function () { return !!(window.DWEditor && DWEditor.isActive("entry-body")); };
        var close = function () { $modal.foundation("reveal", "close"); };

        var fill = function (values) {
            url.value = values.src || "";
            alt.value = values.alt || "";
            if (sizes) {
                sizes.reset(values.width, values.height);
            } else {
                width.value = height.value = "";
            }
        };

        // Open from JS so the first call also initialises Foundation's reveal
        // handlers; start each visit with empty fields, or the edited image's.
        var openModal = function (edit) {
            // The body is being converted; it can't take an image right now.
            if (window.DWConvert && DWConvert.busy()) return;
            editing = edit || null;
            fill(editing ? editing.values : {});
            $labels.each(function () {
                var $label = $(this);
                $label.text($label.data(editing ? "editText" : "insertText"));
            });
            fromEditor = $(document.activeElement).closest(".ProseMirror").length > 0;
            $modal.foundation("reveal", "open");
        };
        $(open).on("click", function (event) {
            event.preventDefault();
            openModal();
        });

        // The rich editor's toolbar button opens the same dialog.
        window.DWImageInsert = { open: openModal };

        $modal.find("[data-image-insert-cancel]").on("click", close);
        $modal.on("closed.fndtn.reveal", function () {
            // The closed modal sits inside the entry form, where a size left
            // invalid would block posting.
            fill({});
            // The shared reveal helper can't see an editable area as focused,
            // so give the rich editor its focus back here.
            if (fromEditor && rich()) DWEditor.focus("entry-body");
        });
        $modal.find("[data-image-insert-confirm]").on("click", function () {
            var src = url.value.trim();
            if (!src) { url.focus(); return; }
            var invalid = [width, height].filter(function (field) { return !field.checkValidity(); })[0];
            if (invalid) {
                invalid.focus();
                if (invalid.reportValidity) invalid.reportValidity();
                return;
            }
            if (window.DWConvert && DWConvert.busy()) { close(); return; }
            var values = { src: src, alt: alt.value, width: width.value.trim(), height: height.value.trim() };
            if (editing) {
                editing.apply(values);
                close();
                return;
            }
            if (rich()) {
                DWEditor.insertImage("entry-body", values);
                close();
                return;
            }
            var escape = function (value) {
                return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
            };
            var attr = function (name) {
                return values[name] ? " " + name + '="' + escape(values[name]) + '"' : "";
            };
            var markup = '<img src="' + escape(src) + '"' + attr("alt") + attr("width") + attr("height") + ">";
            var start = body.selectionStart, end = body.selectionEnd;
            body.setRangeText(markup, start, end, "end");
            body.dispatchEvent(new Event("input", { bubbles: true }));
            close();
        });
        $modal.on("keydown", function (event) {
            if (event.key === "Enter" && [url, alt, width, height].indexOf(event.target) !== -1) {
                event.preventDefault();
                $modal.find("[data-image-insert-confirm]").click();
            }
        });
    });
}(jQuery));
