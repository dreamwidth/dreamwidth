// Switching between the advanced and simple entry form layouts reloads the
// page, so confirm first if the poster has changed anything, and remembers
// the choice.
// Copyright (c) 2026 by Dreamwidth Studios, LLC. Same terms as Perl itself.
(function ($) {
    "use strict";
    $(function () {
        var form = document.getElementById("js-post-entry");
        var $links = $("a.js-layout-switch");
        if (!form || !$links.length) return;

        // Only count changes the poster makes; form setup also fires events.
        // The highlighting checkbox is a preference, not part of the entry.
        var dirty = false;
        var mark = function (e) {
            if (e.isTrusted && e.target.id !== "js-syntax-highlight") dirty = true;
        };
        form.addEventListener("input", mark, true);
        form.addEventListener("change", mark, true);

        // Edits inside the rich text editor aren't form input events, and not
        // all of those in the syntax highlighting editor are.
        var editorDirty = function () {
            return !!(window.DWEditor && DWEditor.isDirty("entry-body")) ||
                !!(window.DWSyntax && DWSyntax.dirty());
        };

        // Remember the chosen layout for future links to the entry form. A beacon
        // is still delivered after the page has navigated away; if the browser
        // won't queue one, save first and then follow the link.
        var saveLayout = function (e, link) {
            var layout = $(link).data("layout");
            var auth = form.elements.lj_form_auth;
            if (!layout || !auth) return;

            // URL-encoded: the server does not parse multipart RPC posts
            var data = new URLSearchParams({ layout: layout, lj_form_auth: auth.value });
            var url = Site.siteroot + "/__rpc_entryformlayout";
            if (navigator.sendBeacon && navigator.sendBeacon(url, data)) return;

            // a modified click opens a new tab and leaves this page, so the
            // post finishes on its own
            if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) {
                $.post(url, data.toString());
                return;
            }

            e.preventDefault();
            $.post(url, data.toString()).always(function () {
                window.location.href = link.href;
            });
        };

        var waiting = false;

        $links.on("click", function (e) {
            // Leaving this tab would lose a highlighting preference that is
            // still being saved, so wait for it and then follow the link. What
            // there is to lose is judged then: the poster can type meanwhile.
            var sameTab = !(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0);
            var saving = sameTab && window.DWSyntax && DWSyntax.saving();
            if (saving) {
                var link = this;
                e.preventDefault();
                if (waiting) return;    // already going to follow it
                waiting = true;
                saving.then(function () {
                    waiting = false;
                    link.click();
                });
                return;
            }

            if ((dirty || editorDirty()) && !window.confirm($(this).data("confirm"))) {
                e.preventDefault();
                return;
            }
            saveLayout(e, this);
        });
    });
}(jQuery));
