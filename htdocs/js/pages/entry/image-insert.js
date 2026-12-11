// Native image insertion dialog (a Foundation reveal modal). Inserts into the
// rich text editor or the syntax highlighting editor when one is mounted,
// otherwise into the plain textarea. The rich text editor also opens it to
// change an image already in the entry.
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
        var align = document.getElementById("entry-image-align");
        var hspace = document.getElementById("entry-image-hspace");
        var vspace = document.getElementById("entry-image-vspace");
        var href = document.getElementById("entry-image-link");
        var target = document.getElementById("entry-image-target");
        var targetOther = document.getElementById("entry-image-target-other");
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
        var code = function () { return !!(window.DWSyntax && DWSyntax.isActive()); };
        var close = function () { $modal.foundation("reveal", "close"); };

        // The free text field is only for a target that isn't in the list.
        var showTargetOther = function () {
            $(targetOther).closest(".columns").toggle(target.value === "other");
        };
        $(target).on("change", showTargetOther);

        var fill = function (values) {
            url.value = values.src || "";
            alt.value = values.alt || "";
            hspace.value = values.hspace || "";
            vspace.value = values.vspace || "";
            href.value = values.href || "";
            var listed = ["", "_blank", "_self", "_parent", "_top"].indexOf(values.target || "") !== -1;
            target.value = listed ? values.target || "" : "other";
            targetOther.value = listed ? "" : values.target;
            showTargetOther();
            // Optional settings stay folded away, except where there is
            // already something to see.
            document.getElementById("entry-image-layout-options").open = ["width", "height", "align", "hspace", "vspace"]
                .some(function (name) { return !!values[name]; });
            document.getElementById("entry-image-link-options").open = !!values.href;
            // An image can already hold an alignment that isn't in the list
            // ("absmiddle", "center"); list it so saving doesn't drop it.
            $(align).find("[data-image-align-other]").remove();
            align.value = values.align || "";
            if (align.value !== (values.align || "")) {
                $(align).append($("<option data-image-align-other>").val(values.align).text(values.align));
                align.value = values.align;
            }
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
            fromEditor = $(document.activeElement).closest(".ProseMirror, .cm-editor").length > 0;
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
            if (fromEditor && code()) DWSyntax.focus();
        });
        $modal.find("[data-image-insert-confirm]").on("click", function () {
            var src = url.value.trim();
            if (!src) { url.focus(); return; }
            var invalid = [width, height].filter(function (field) { return !field.checkValidity(); })[0];
            if (invalid) {
                // A folded-away field can't take focus.
                $(invalid).closest("details").prop("open", true);
                invalid.focus();
                if (invalid.reportValidity) invalid.reportValidity();
                return;
            }
            if (window.DWConvert && DWConvert.busy()) { close(); return; }
            var values = {
                src: src, alt: alt.value, width: width.value.trim(), height: height.value.trim(),
                align: align.value, hspace: hspace.value.trim(), vspace: vspace.value.trim(),
                href: href.value.trim(),
                target: target.value === "other" ? targetOther.value.trim() : target.value
            };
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
            var markup = '<img src="' + escape(src) + '"' +
                ["alt", "width", "height", "align", "hspace", "vspace"].map(attr).join("") + ">";
            if (values.href) {
                markup = '<a href="' + escape(values.href) + '"' + attr("target") + ">" + markup + "</a>";
            }
            if (code()) {
                DWSyntax.insert(markup);
                close();
                return;
            }
            var start = body.selectionStart, end = body.selectionEnd;
            body.setRangeText(markup, start, end, "end");
            body.dispatchEvent(new Event("input", { bubbles: true }));
            close();
        });
        $modal.on("keydown", function (event) {
            if (event.key === "Enter" && [url, alt, width, height, hspace, vspace, href, targetOther].indexOf(event.target) !== -1) {
                event.preventDefault();
                $modal.find("[data-image-insert-confirm]").click();
            }
        });
    });
}(jQuery));
