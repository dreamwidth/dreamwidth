/* htdocs/js/pages/entry/syntax.js
 *
 * "Enable HTML syntax highlighting" on the entry forms. While it is ticked and
 * the format is one of the HTML ones, a code editor (DWCodeMirror, built from
 * src/codemirror) stands in for the #entry-body textarea.
 *
 * The checkbox is offered while the format is one of the HTML ones, and keeps
 * its setting while it is out of sight. It is posted with the entry, which is
 * where the server stores it (DW::Controller::Entry::_persist_props).
 *
 * The textarea stays the field the form posts. While the code editor is up it
 * owns the selection, and every edit in it is copied to the textarea at once, so
 * that anything may read the field at any time. That includes the browser, which
 * keeps it for Back at a moment no event can be relied on to precede.
 *
 * Authors:
 *     Mark Smith <mark@qq.is>
 *
 * Copyright (c) 2026 by Dreamwidth Studios, LLC.
 *
 * This program is free software; you may redistribute it and/or modify it under
 * the same terms as Perl itself.  For a copy of the license, please reference
 * 'perldoc perlartistic' or 'perldoc perlgpl'.
 */

(function () {
    var HTML_FORMATS = { html_casual0: true, html_casual1: true, html_raw0: true };

    var conf = (window.postFormInitData && postFormInitData.syntax) || {};

    var textarea = null;    // set once the page can offer highlighting
    var select, checkbox, offer;

    var editor = null;      // the code editor, while it stands in for the textarea
    var box = null;         // and the element holding it
    var boxHeight = '';     // the height it was given
    var edited = false;     // something has been changed in it on this page
    var blurSave = false;   // changed since it last lost focus
    var composing = false;  // an input method is composing in the textarea
    var loading = null;     // promise of the bundle

    function wanted() {
        return !!(textarea && checkbox.checked && HTML_FORMATS[select.value] &&
            !(window.DWConvert && DWConvert.busy()));
    }

    function load() {
        if (!loading) {
            loading = new Promise(function (resolve, reject) {
                var script = document.createElement('script');
                var failed = function () {
                    script.remove();
                    loading = null;     // so that it can be tried again
                    reject(new Error('could not load ' + conf.bundle));
                };
                script.src = conf.bundle;
                script.onload = function () {
                    if (window.DWCodeMirror) resolve();
                    else failed();
                };
                script.onerror = failed;
                document.head.appendChild(script);
            });
        }
        return loading;
    }

    // Put the right thing in place. Mounting is always asynchronous, so a caller
    // can finish changing the format or the text first, and whether to mount is
    // decided by what is true once the bundle is there.
    function update() {
        if (!textarea) return;
        offer.classList.toggle('display_none', !HTML_FORMATS[select.value]);
        // Keep undo history while the conversion can still be canceled.
        var converting = window.DWConvert && DWConvert.busy();
        if (box) box.inert = !!converting;
        if (converting) return;
        if (!wanted()) {
            release();
            return;
        }
        if (editor) return;
        load().then(function () {
            // Never take the text box away from an input method mid-word;
            // compositionend brings us back.
            if (!editor && wanted() && !composing) mount();
        }, function () {});     // the textarea simply stays
    }

    function attributes() {
        var label = textarea.labels && textarea.labels[0];
        return {
            'aria-label': textarea.getAttribute('aria-label') ||
                (label ? label.textContent.trim() : ''),
            // as the textarea does
            spellcheck: 'true',
            autocorrect: 'on',
            autocapitalize: 'sentences'
        };
    }

    function mount() {
        var focused = document.activeElement === textarea;
        var start = textarea.selectionStart;
        var end = textarea.selectionEnd;
        var backward = textarea.selectionDirection === 'backward';
        var scrollTop = textarea.scrollTop;
        var height = textarea.offsetHeight;
        var style = window.getComputedStyle(textarea);

        box = document.createElement('div');
        box.className = 'dw-syntax';
        // The textarea accepts dropped text, not the contents of local files.
        box.addEventListener('drop', function (event) {
            if (event.dataTransfer && event.dataTransfer.files.length) {
                event.preventDefault();
                event.stopPropagation();
            }
        }, true);
        box.style.fontFamily = style.fontFamily;
        box.style.fontSize = style.fontSize;
        box.style.lineHeight = style.lineHeight;
        box.style.margin = style.margin;
        box.style.width = textarea.style.width;    // set if it was dragged
        box.style.height = height ? height + 'px' : '';
        boxHeight = box.style.height;
        // Match textarea Copy and Cut instead of acting on an entire line.
        function ignoreEmptyClipboardSelection(event) {
            if (window.getSelection().isCollapsed) event.preventDefault();
        }
        box.addEventListener('copy', ignoreEmptyClipboardSelection, true);
        box.addEventListener('cut', ignoreEmptyClipboardSelection, true);
        textarea.parentNode.insertBefore(box, textarea.nextSibling);

        blurSave = false;
        editor = DWCodeMirror.html(box, {
            doc: textarea.value,
            anchor: backward ? end : start,
            head: backward ? start : end,
            attributes: attributes(),
            placeholder: textarea.placeholder,
            onChange: changed,
            onBlur: blurred
        });
        textarea.classList.add('dw-syntax-source');
        editor.setScrollTop(scrollTop);
        if (focused) editor.focus();
    }

    // Hand the selection, and the job of being edited, back to the textarea.
    function release() {
        if (!editor) return;

        var selection = editor.selection();
        var scrollTop = editor.scrollTop();
        var focused = editor.hasFocus();

        // a size the poster dragged the box to carries over
        if (box.style.width !== textarea.style.width) textarea.style.width = box.style.width;
        if (box.style.height !== boxHeight) textarea.style.height = box.style.height;

        editor.destroy();
        box.remove();
        editor = box = null;
        textarea.classList.remove('dw-syntax-source');

        textarea.setSelectionRange(
            Math.min(selection.anchor, selection.head),
            Math.max(selection.anchor, selection.head),
            selection.head < selection.anchor ? 'backward' : 'forward');
        if (focused) textarea.focus();
        textarea.scrollTop = scrollTop;
    }

    function changed() {
        textarea.value = editor.value();    // first: autosave may read it now
        edited = true;
        blurSave = true;
        // Autosave treats these like edits in the rich text editor.
        if (window.LJDraft) LJDraft.richInput();
    }

    function blurred() {
        if (!blurSave) return;
        blurSave = false;
        if (window.LJDraft) LJDraft.richChange();
    }

    // The browser may restore form fields after the editor has mounted. What it
    // puts back is the entry, unless something has been typed since.
    function restored() {
        if (editor && textarea.value !== editor.value()) {
            if (edited) textarea.value = editor.value();
            else editor.setValue(textarea.value);
        }
        update();
    }

    window.DWSyntax = {
        release: release,
        update: update,
        isActive: function () { return !!editor; },
        insert: function (text) { if (editor) editor.insert(text); },
        focus: function () { if (editor) editor.focus(); },
        dirty: function () { return edited; }
    };

    window.addEventListener('DOMContentLoaded', function () {
        var area = document.getElementById('entry-body');
        select = document.getElementById('editor');
        checkbox = document.getElementById('js-syntax-highlight');
        offer = document.getElementById('js-syntax-offer');
        if (!area || !select || !checkbox || !offer || !conf.bundle) return;

        // The control is only offered where it can work.
        if (!(window.Promise && window.MutationObserver && window.getSelection &&
              window.requestAnimationFrame)) {
            return;
        }
        textarea = area;

        checkbox.addEventListener('change', function () {
            // A logged-out form starts without an explicit preference.
            offer.querySelector('input[type="hidden"]').disabled = false;
            update();
        });
        // editor.js vetoes or converts in the capture phase, so only committed
        // format changes get here.
        select.addEventListener('change', update);

        textarea.addEventListener('compositionstart', function () { composing = true; });
        textarea.addEventListener('compositionend', function () {
            composing = false;
            setTimeout(update, 0);      // after the composed text is in
        });

        // The body's label points at the textarea, which can't take focus
        // while the code editor stands in for it.
        Array.prototype.forEach.call(textarea.labels || [], function (label) {
            label.addEventListener('click', function (event) {
                if (!editor) return;
                event.preventDefault();
                editor.focus();
            });
        });

        window.addEventListener('pageshow', restored);

        update();
    });
})();
