/* htdocs/js/pages/entry/syntax.js
 *
 * "Enable HTML syntax highlighting" on the entry forms. While it is ticked and
 * the format is one of the HTML ones, a code editor (DWCodeMirror, built from
 * src/codemirror) stands in for the #entry-body textarea.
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
    var select, checkbox, status;

    var editor = null;      // the code editor, while it stands in for the textarea
    var box = null;         // and the element holding it
    var boxHeight = '';     // the height it was given
    var edited = false;     // something has been changed in it on this page
    var blurSave = false;   // changed since it last lost focus
    var composing = false;  // an input method is composing in the textarea
    var loading = null;     // promise of the bundle
    var saving = null;      // promise, while the preference is being saved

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
        box.style.fontFamily = style.fontFamily;
        box.style.fontSize = style.fontSize;
        box.style.lineHeight = style.lineHeight;
        box.style.margin = style.margin;
        box.style.width = textarea.style.width;    // set if it was dragged
        box.style.height = height ? height + 'px' : '';
        boxHeight = box.style.height;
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

    // ---- the preference ----

    function post(enabled) {
        return fetch('/__rpc_entryformsyntax', {
            method: 'POST',
            credentials: 'same-origin',
            keepalive: true,
            body: new URLSearchParams({
                enabled: enabled ? '1' : '0',
                lj_form_auth: textarea.form.elements.lj_form_auth.value
            })
        }).then(function (res) {
            return res.ok ? res.json() : {};
        }).then(function (data) {
            if (data.enabled !== (enabled ? 1 : 0)) throw new Error('not saved');
        });
    }

    // One request at a time, so they can't arrive out of order; whatever was
    // chosen while one was in flight goes next. A request is never given up on
    // here: the server could still apply it after the one that followed.
    function send() {
        var enabled = checkbox.checked;
        return post(enabled).then(function () {
            status.textContent = '';
        }, function () {
            status.textContent = status.getAttribute('data-save-failed');
        }).then(function () {
            if (checkbox.checked !== enabled) return send();
            saving = null;
        });
    }

    function save() {
        var remote = document.getElementById('js-remote');
        if (!remote || !remote.value) return;   // logged out: this page only
        if (!saving) saving = send();
    }

    window.DWSyntax = {
        release: release,
        update: update,
        isActive: function () { return !!editor; },
        insert: function (text) { if (editor) editor.insert(text); },
        focus: function () { if (editor) editor.focus(); },
        dirty: function () { return edited; },
        saving: function () { return saving; }
    };

    window.addEventListener('DOMContentLoaded', function () {
        var area = document.getElementById('entry-body');
        select = document.getElementById('editor');
        checkbox = document.getElementById('js-syntax-highlight');
        status = document.getElementById('js-syntax-status');
        if (!area || !select || !checkbox || !conf.bundle) return;

        // The control is only offered where it can work.
        if (!(window.Promise && window.fetch && window.URLSearchParams &&
              window.MutationObserver && window.getSelection && window.requestAnimationFrame)) {
            return;
        }
        textarea = area;
        Array.prototype.forEach.call(document.querySelectorAll('.js-syntax-offer'), function (el) {
            el.classList.remove('display_none');
        });

        checkbox.addEventListener('change', function () {
            update();
            save();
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
