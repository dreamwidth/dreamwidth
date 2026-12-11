/* htdocs/js/pages/comment/editor.js
 *
 * Glue between the comment forms (quick reply and the reply page's talkform) and
 * the rich text editor (DWEditor, the ProseMirror bundle in
 * js/vendor/dw-editor.js). Mounts the editor over the form's text box whenever
 * the format select is on 'rte1', and unmounts it (writing the HTML back into
 * the box) for any other format.
 *
 * The editor, its stylesheet, and its labels and icons are only downloaded once
 * rich text is wanted. Until they all arrive the old format stays selected with
 * the old text in the box, so whatever is posted in the meantime still means
 * what it says.
 *
 * Who the comment is from picks the toolbar: anonymous commenters get the
 * smaller one.
 *
 * Entries and comments are on the same page, and can hold forms, ids and data
 * attributes that look like ours. So the settings, including what to load, are
 * read only from a <script> data block, which user HTML can't contain, and the
 * form bound is the one around it.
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

// A global of its own from the start, so that an <img name="DWEditor">, say,
// can't stand in for the editor before it has loaded.
var DWEditor;

(function () {
    var loads = {};         // url -> promise of what's there
    var resources = null;   // the labels and icons, once all of it is here

    function loadOnce(url, load) {
        if (!loads[url]) {
            loads[url] = load(url).catch(function (error) {
                delete loads[url];      // so that it can be tried again
                throw error;
            });
        }
        return loads[url];
    }

    function addElement(element) {
        return new Promise(function (resolve, reject) {
            element.onload = resolve;
            element.onerror = function () {
                element.parentNode.removeChild(element);
                reject(new Error('could not load ' + (element.src || element.href)));
            };
            document.head.appendChild(element);
        });
    }

    function loadScript(url) {
        var script = document.createElement('script');
        script.src = url;
        return addElement(script);
    }

    function loadStylesheet(url) {
        var link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = url;
        return addElement(link);
    }

    function loadJSON(url) {
        return window.fetch(url, { credentials: 'same-origin' }).then(function (response) {
            if (!response.ok) throw new Error('could not load ' + url);
            return response.json();
        });
    }

    function loadEditor(conf) {
        return Promise.all([
            loadOnce(conf.resources, loadJSON),
            loadOnce(conf.js, loadScript),
            loadOnce(conf.css, loadStylesheet)
        ]).then(function (arrived) {
            if (!window.DWEditor) throw new Error('no editor');
            resources = arrived[0];
        });
    }

    // marker: the script element in a comment form holding the editor's settings.
    function setup(marker) {
        var form = marker.closest('form');
        var textarea = form && form.querySelector('textarea[name="body"]');
        var select = form && form.querySelector('select[name="prop_editor"]');
        if (!textarea || !select) return;

        var conf = JSON.parse(marker.textContent);
        var id = textarea.id;
        var lastFormat = select.value;
        var pending = null;         // { cancel: function } while loading
        var mountedValue = null;    // the box's text when the editor took over

        // Radio buttons where there's a choice, a hidden field where not.
        function usertype() {
            var field = form.querySelector('input[name="usertype"]:checked') ||
                form.querySelector('input[type="hidden"][name="usertype"]');
            return field ? field.value : '';
        }

        // The server cleans a comment from an OpenID commenter without access
        // to the journal as it does an anonymous one (LJ::Talk::treat_as_anon),
        // and that's the same test as for linking their bare URLs.
        function profile() {
            return autolink() ? 'comment' : 'anon';
        }

        // Whose bare URLs the server links in casual HTML. It doesn't for
        // anonymous commenters, nor for OpenID ones without access to the
        // journal being replied to (for one not yet logged in, that can't be
        // known before posting). conf.linkJournals lists those journals for a
        // viewer logged in with OpenID.
        function autolink() {
            var type = usertype();
            if (type == 'user') return true;
            if (type != 'cookieuser' && type != 'openid_cookie') return false;
            // quick reply changes the journal as it moves
            var journal = form.querySelector('input[name="journal"]');
            return !conf.linkJournals ||
                (!!journal && conf.linkJournals.indexOf(journal.value) != -1);
        }

        function isActive() {
            return !!window.DWEditor && DWEditor.isActive(id);
        }

        // False if the editor couldn't be put over this text, which is then
        // still in the box as it was.
        function mount(fromFormat) {
            var hadFocus = document.activeElement == textarea;
            mountedValue = textarea.value;
            try {
                DWEditor.mount(id, {
                    textarea: textarea,
                    profile: profile(),
                    allowedTags: conf.allowedTags,
                    circleUrl: conf.circleUrl,
                    strings: resources.strings,
                    icons: resources.icons,
                    fromFormat: fromFormat,
                    autolink: autolink(),
                    // Editing here fires nothing on the text box; quick reply
                    // listens there for the poster's changes.
                    onInput: function () {
                        textarea.dispatchEvent(new window.Event('input', { bubbles: true }));
                    }
                });
            } catch (e) {
                if (window.console) console.error(e);
                window.alert(conf.strings.convertFailed);
                return false;
            }

            // Anything that focuses the text box (opening quick reply, closing
            // the icon browser) means the editor now.
            textarea.focus = function () {
                DWEditor.focus(id);
                textarea.previousElementSibling.scrollIntoView({ block: 'nearest' });
            };
            if (hadFocus) textarea.focus();
            return true;
        }

        function unmount(toFormat) {
            delete textarea.focus;
            DWEditor.unmount(id, { toFormat: toFormat });
        }

        // Cover the text box and keep it read-only until the editor arrives.
        // fromFormat is what the box holds. If the poster just picked rich text
        // the select still shows that; otherwise the form came up in rich text.
        function loadThenMount(fromFormat) {
            var host = textarea.parentNode;
            var layer = document.createElement('div');
            layer.className = 'dw-editor-busy';
            layer.setAttribute('role', 'status');
            var label = document.createElement('span');
            label.textContent = conf.strings.converting;
            var cancel = document.createElement('button');
            cancel.type = 'button';
            cancel.textContent = conf.strings.cancel;
            layer.appendChild(label);
            layer.appendChild(cancel);
            host.classList.add('dw-editor-busy-host');
            host.appendChild(layer);
            textarea.readOnly = true;

            // The browser can refill the form, without a change event, while we
            // wait. A click that adds to the box (Quote) writes in the format
            // it already holds, so only a change no click made is a refill, and
            // that brought the select's format with it.
            var text = textarea.value;
            var holds = fromFormat;
            function look() {               // before a click's own handlers
                if (textarea.value != text) {
                    holds = select.value;
                    text = textarea.value;
                }
            }
            function edited() {             // after them
                text = textarea.value;
            }
            // Whenever it matters before the editor is here (the form is sent,
            // the poster goes to the select, the editor isn't coming), the
            // select and lastFormat have to say what the box holds.
            function stay() {
                look();
                select.value = lastFormat = holds;
            }
            form.addEventListener('click', look, true);
            form.addEventListener('click', edited);
            form.addEventListener('submit', stay, true);
            select.addEventListener('focus', stay);
            // form.submit() fires no event (quick reply's More Options).
            var submit = form.submit;
            if (typeof submit == 'function') {
                form.submit = function () {
                    stay();
                    return submit.apply(form, arguments);
                };
            }

            var attempt = {
                cancel: function () {
                    if (pending != attempt) return;
                    pending = null;
                    form.removeEventListener('click', look, true);
                    form.removeEventListener('click', edited);
                    form.removeEventListener('submit', stay, true);
                    select.removeEventListener('focus', stay);
                    // before the editor, which wraps it too, is mounted
                    if (typeof submit == 'function') delete form.submit;
                    layer.parentNode.removeChild(layer);
                    host.classList.remove('dw-editor-busy-host');
                    textarea.readOnly = false;
                }
            };
            pending = attempt;
            cancel.addEventListener('click', function () {
                attempt.cancel();
                stay();
            });

            loadEditor(conf).then(function () {
                if (pending != attempt) return;     // cancelled meanwhile
                attempt.cancel();
                // Mount only if rich text is still what's wanted: the select on
                // it, or still on the format we're switching from.
                var chosen = select.value;
                if (chosen != 'rte1' && chosen != fromFormat) {
                    lastFormat = chosen;
                    return;
                }
                look();
                select.value = lastFormat = mount(holds) ? 'rte1' : holds;
            }, function () {
                if (pending != attempt) return;
                attempt.cancel();
                stay();
                // The format and text stay as they are. Rich text is HTML, so
                // a form that came up in it can still be edited and posted.
                window.alert(conf.strings.convertFailed);
            });
        }

        select.addEventListener('change', function (event) {
            var format = select.value;
            var prev = lastFormat;

            // Whatever was loading is no longer what was asked for.
            if (pending) pending.cancel();
            if (format == prev) return;

            if (format != 'rte1') {
                lastFormat = format;
                if (isActive()) unmount(format);
                return;
            }

            // An empty box has no Markdown to lose, so there's nothing to ask.
            if (prev == 'markdown0' && /\S/.test(textarea.value) &&
                !window.confirm(conf.strings.markdownConfirm)) {
                select.value = prev;
                event.stopImmediatePropagation();
                return;
            }

            if (resources) {
                if (mount(prev)) {
                    lastFormat = format;
                } else {
                    select.value = prev;
                    event.stopImmediatePropagation();
                }
            } else {
                select.value = prev;
                loadThenMount(prev);
            }
        });

        function updateProfile() {
            if (isActive()) DWEditor.setProfile(id, profile());
        }
        Array.prototype.forEach.call(
            form.querySelectorAll('input[name="usertype"]'),
            function (input) {
                input.addEventListener('change', updateProfile);
            }
        );
        // quick reply moving to another journal's entry
        form.addEventListener('dw-retarget', updateProfile);

        // Coming back to the page, the browser may refill the form's fields
        // after the editor has already read them, without saying so.
        window.addEventListener('pageshow', function () {
            if (isActive()) {
                DWEditor.setProfile(id, profile());
                var restored = textarea.value;
                var refilled = !DWEditor.isDirty(id) && restored != mountedValue;
                lastFormat = select.value;
                if (refilled || lastFormat != 'rte1') {
                    // Taking the editor down can write its own document into
                    // the box (one it converted, say), over what the browser
                    // put back.
                    unmount();
                    if (refilled) textarea.value = restored;
                    if (lastFormat == 'rte1') mount(lastFormat);
                }
            } else if (!pending && select.value != lastFormat) {
                lastFormat = select.value;
                if (lastFormat == 'rte1') loadThenMount(lastFormat);
            }
        });

        if (lastFormat == 'rte1') loadThenMount(lastFormat);
    }

    function init() {
        Array.prototype.forEach.call(
            document.querySelectorAll('script[type="application/json"][data-dw-comment-editor]'),
            setup
        );
    }

    if (document.readyState == 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
