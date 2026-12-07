// src/editor/test/comment.test.js
//
// The comment editor profiles: what's on the toolbar, what pasting and dropping
// may bring in, indenting without margins, switching who the comment is from,
// anonymous images, quoting and resetting.
//
// Authors:
//     Mark Smith <mark@qq.is>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself.  For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

import test from "node:test";
import assert from "node:assert/strict";
import { NodeSelection, TextSelection } from "prosemirror-state";
import { CellSelection } from "prosemirror-tables";
import { breakImport, normalized } from "./helpers.js";

// jsdom has no layout; scrolling the selection into view needs these.
window.Range.prototype.getClientRects = () => [];
window.Range.prototype.getBoundingClientRect = () => ({ top: 0, left: 0, right: 0, bottom: 0 });
globalThis.getComputedStyle = window.getComputedStyle.bind(window);

const { filterPastedHTML } = await import("../src/pastefilter.js");
const { mount, unmount, isActive, getHTML, flush, setProfile, appendQuote, reset, isDirty } =
    await import("../src/index.js");

// Copied from LJ::CleanHTML::get_okay_comment_tags, as the page supplies it.
const ALLOWED = (
    "table tr td th tbody tfoot thead colgroup caption col a sub sup xmp bdo q span " +
    "b i u tt s strike big small font abbr acronym cite code dfn em kbd samp strong var del ins " +
    "h1 h2 h3 h4 h5 h6 div blockquote address pre center ul ol li dl dt dd area map form " +
    "textarea img br hr p col summary details ruby rt rp"
).split(" ");

let count = 0;

// Mount an editor over a fresh textarea, run body, and clean up.
function withEditor(profile, value, body, opts) {
    const textarea = document.createElement("textarea");
    textarea.id = "comment-test-" + ++count;
    textarea.value = value;
    document.body.appendChild(textarea);
    const instance = mount(
        textarea.id,
        Object.assign({ profile, allowedTags: ALLOWED, fromFormat: "rte1" }, opts)
    );
    try {
        return body({ id: textarea.id, textarea, view: instance.view, wrapper: instance.wrapper });
    } finally {
        unmount(textarea.id);
        textarea.remove();
    }
}

const noClipboard = { clipboardData: null };

function paste(view, html) {
    view.pasteHTML(html, noClipboard);
}

function select(view, from, to) {
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, to)));
}

// The position just inside the first text node matching text.
function posOf(view, text) {
    let at = null;
    view.state.doc.descendants((node, pos) => {
        if (at == null && node.isText && node.text.indexOf(text) >= 0)
            at = pos + node.text.indexOf(text);
    });
    assert.notEqual(at, null, "no text " + text);
    return at;
}

// What the editor puts on the clipboard for its selection.
function copied(view) {
    return view.serializeForClipboard(view.state.selection.content()).dom.innerHTML;
}

const COMMANDS = [
    "undo",
    "redo",
    "strong",
    "em",
    "underline",
    "strike",
    "code",
    "text-color",
    "highlight",
    "remove-color",
    "link",
    "image",
    "user",
    "embed",
    "poll",
    "bullet-list",
    "ordered-list",
    "blockquote",
    "cut",
    "hr",
    "outdent",
    "indent",
];

function toolbarCommands(wrapper) {
    const found = COMMANDS.filter((name) => wrapper.querySelector(".dw-editor-button-" + name));
    if (wrapper.querySelector(".dw-editor-blockselect")) found.push("block");
    if (wrapper.querySelector(".dw-editor-sizeselect")) found.push("size");
    if (wrapper.querySelector(".dw-editor-dropdown-table")) found.push("table");
    if (wrapper.querySelector(".dw-editor-dropdown-align")) found.push("align");
    return found.sort();
}

test("each profile's toolbar is the entry toolbar with buttons taken away", () => {
    // The page may offer polls and embeds; a comment still has neither.
    const extras = { pollUrl: "/poll/create", canEmbed: true };
    const all = [...COMMANDS, "block", "size", "table", "align"].sort();
    const without = (names) => all.filter((name) => names.indexOf(name) < 0);
    const noComment = ["embed", "poll", "cut"];
    const noAnon = ["text-color", "highlight", "remove-color", "size", "align", "table"];

    withEditor("entry", "", ({ wrapper }) => assert.deepEqual(toolbarCommands(wrapper), all), extras);
    withEditor(
        "comment",
        "",
        ({ wrapper }) => assert.deepEqual(toolbarCommands(wrapper), without(noComment)),
        extras
    );
    withEditor(
        "anon",
        "",
        ({ wrapper }) =>
            assert.deepEqual(toolbarCommands(wrapper), without([...noComment, ...noAnon])),
        extras
    );
});

const FOREIGN =
    "<section><mark>hi</mark></section><cut>x</cut><site-embed>embedded</site-embed>" +
    "<p>after<iframe src='https://example.invalid/'></iframe></p>";

test("pasting into a comment leaves no tags the comment cleaner would show as text", () => {
    for (const profile of ["comment", "anon"]) {
        withEditor(profile, "", ({ id, view }) => {
            paste(view, FOREIGN);
            const html = getHTML(id);
            assert.doesNotMatch(html, /<\/?(section|mark|cut|site-embed|iframe)\b/);
            // an embed's tag goes; text in it stays, as a cut's does
            assert.match(html, /<p>hi<\/p>\s*<p>xembedded<\/p>/);
            assert.match(html, /after/);
        });
    }
    // Entries take the same paste as they always have.
    withEditor("entry", "", ({ id, view }) => {
        paste(view, FOREIGN);
        assert.match(getHTML(id), /<cut><p>x<\/p><\/cut>/);
    });
});

test("opening a comment and editing it keeps markup that pasting would remove", () => {
    const stored = "<section><p><mark>kept</mark></p></section><p>other</p>";
    for (const profile of ["comment", "anon"]) {
        withEditor(profile, stored, ({ id, textarea, view }) => {
            flush(id);
            assert.equal(textarea.value, stored, "an untouched comment isn't rewritten");
            view.dispatch(view.state.tr.insertText("!", posOf(view, "other")));
            flush(id);
            assert.match(textarea.value, /<section><p><mark>kept<\/mark><\/p><\/section>/);
        });
    }
});

const TABLE =
    "<table><caption>title</caption><thead><tr><th>one</th></tr></thead>" +
    "<tfoot><tr><td>last</td></tr></tfoot><tbody><tr><td>two<table><tr><td>three</td></tr></table>" +
    "</td><td><p>four</p></td></tr></tbody></table>";

test("a pasted table keeps its text in reading order for anonymous commenters", () => {
    withEditor("anon", "", ({ id, view }) => {
        paste(view, TABLE + "<p><font color='red'>red</font></p>");
        const html = getHTML(id);
        assert.doesNotMatch(html, /<\/?(table|tbody|tr|td|th|caption|font)\b/);
        assert.deepEqual(
            html.replace(/<[^>]+>/g, " ").trim().split(/\s+/),
            ["title", "one", "two", "three", "four", "last", "red"]
        );
    });
    withEditor("comment", "", ({ id, view }) => {
        paste(view, "<table><tbody><tr><td>cell</td></tr></tbody></table>");
        assert.match(getHTML(id), /<table>.*<td>cell<\/td>/);
    });
});

test("text after a legacy user tag or a poll placeholder survives a paste", () => {
    withEditor("comment", "", ({ id, view }) => {
        paste(view, "<p>a <lj user=alice site=livejournal.com> b <poll-123> c <lj-poll-45> d</p>");
        const html = getHTML(id);
        assert.match(html, /<user name="alice" site="livejournal.com">/);
        assert.match(html, /a .*b\s+c\s+d/);
        assert.doesNotMatch(html, /poll/);
    });
    withEditor("comment", "", ({ id, view }) => {
        paste(view, "<p><lj comm=somewhere> tail</p><site-embed id='3'></site-embed><p>end</p>");
        assert.match(getHTML(id), /<user name="somewhere">.*tail.*end/s);
    });
});

test("pasting leaves what looks like a tag in an attribute as it was", () => {
    const settings = { profile: "comment", allowedTags: new Set(ALLOWED) };
    for (const title of ["an <iframe/>, a <poll-1>", "see <user name=y> and </lj>"]) {
        const result = filterPastedHTML(`<a title="${title}">link</a>`, settings);
        const parsed = document.createElement("template");
        parsed.innerHTML = result.html;
        assert.equal(parsed.content.querySelector("a").getAttribute("title"), title);
        assert.equal(result.removed, false, title);
    }
});

test("copying out of a cut or table within the editor doesn't rebuild it", () => {
    const cut = '<cut text="More"><blockquote><p>hidden words</p></blockquote></cut><p>end</p>';
    withEditor("comment", cut, ({ id, view }) => {
        const from = posOf(view, "hidden");
        select(view, from, from + "hidden".length);
        const html = copied(view);
        select(view, posOf(view, "end"));
        paste(view, html);
        assert.equal(getHTML(id).match(/<cut\b/g).length, 1);
        assert.match(getHTML(id), /<\/cut>[\s\S]*hidden/);
    });

    const table =
        "<table><tbody><tr><td>aa</td><td>bb</td></tr></tbody></table><p>end</p>";
    withEditor("anon", table, ({ id, view }) => {
        const cells = [];
        view.state.doc.descendants((node, pos) => {
            if (node.type.name == "table_cell") cells.push(pos);
        });
        view.dispatch(
            view.state.tr.setSelection(CellSelection.create(view.state.doc, cells[0], cells[1]))
        );
        const html = copied(view);
        select(view, posOf(view, "end") + 3);
        paste(view, html);
        const out = getHTML(id);
        assert.equal(out.match(/<table\b/g).length, 1, "only the table already there");
        assert.match(out, /<\/table>[\s\S]*aa[\s\S]*bb/);
    });
});

test("poll and embed code pasted as text stays text in a comment", () => {
    const code = "<poll name='x'></poll>";
    const event = () => ({
        clipboardData: { getData: (type) => (type == "text/plain" ? code : "") },
    });
    withEditor("comment", "", ({ id, view }) => {
        view.pasteText(code, event());
        assert.match(getHTML(id), /&lt;poll name='x'&gt;/);
    });
    withEditor("entry", "", ({ id, view }) => {
        view.pasteText(code, event());
        assert.match(getHTML(id), /<poll name='x'><\/poll>/);
    });
});

// Drag the selection to pos (by default the end of the document) through
// ProseMirror's own drop handling. ctrlKey is what makes it a copy rather than a
// move.
function drop(view, ctrlKey, pos) {
    const slice = view.state.selection.content();
    view.dragging = { slice, move: true };
    const at = pos == null ? view.state.doc.content.size - 1 : pos;
    view.posAtCoords = () => ({ pos: at, inside: -1 });
    const event = new window.Event("drop", { bubbles: true, cancelable: true });
    Object.assign(event, { clientX: 0, clientY: 0 });
    Object.defineProperty(event, "ctrlKey", { value: ctrlKey });
    Object.defineProperty(event, "dataTransfer", { value: { getData: () => "" } });
    view.dom.dispatchEvent(event);
}

test("dragging within a comment moves content as it is, and filters a copy", () => {
    const stored =
        "<table><caption>cap</caption><tbody><tr><td>cell</td></tr></tbody></table><p>end</p>";
    const selectBlock = (view) =>
        view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, 0)));

    withEditor("anon", stored, ({ id, view }) => {
        selectBlock(view);
        drop(view, true);
        const out = getHTML(id);
        assert.equal(out.match(/<table\b/g).length, 1, "the copy is not a table");
        assert.match(out, /end[\s\S]*cap[\s\S]*cell/);
    });

    withEditor("anon", stored, ({ id, view }) => {
        selectBlock(view);
        drop(view, false);
        assert.match(getHTML(id), /end[\s\S]*<table><caption>cap<\/caption>/);
        assert.equal(getHTML(id).match(/<table\b/g).length, 1);
    });
});

test("a drag-copy dropped over an HTML block brings only what a comment can hold", () => {
    const stored =
        "<table><tbody><tr><td>cell</td></tr></tbody></table><p>mid</p>" +
        "<table><caption>raw</caption><tbody><tr><td>block</td></tr></tbody></table>";
    withEditor("anon", stored, ({ id, view }) => {
        view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, 0)));
        // over the source of the second table, which is an HTML block
        drop(view, true, posOf(view, "raw"));
        const out = getHTML(id);
        assert.equal(out.match(/<table\b/g).length, 2, "only the tables already there");
        assert.equal(out.match(/cell/g).length, 2, "the copy's text arrived");
    });
});

test("a copied HTML snippet is cut down like anything else pasted", () => {
    const snippet =
        '<table><caption>cap</caption><tbody><tr><td><site-embed id="2"></site-embed>' +
        "<section>kept</section></td></tr></tbody></table>";
    const copyBlock = (view) => {
        let at = null;
        view.state.doc.forEach((node, pos) => {
            if (node.type.name == "html_block") at = pos;
        });
        view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, at)));
        const html = copied(view);
        select(view, view.state.doc.content.size - 1);
        paste(view, html);
    };

    for (const profile of ["comment", "anon"]) {
        withEditor(profile, snippet + "<p>end</p>", ({ id, view }) => {
            copyBlock(view);
            const out = getHTML(id);
            assert.equal(out.match(/<site-embed\b/g).length, 1, "only the original embed");
            assert.equal(out.match(/<section\b/g).length, 1, "only the original section");
            assert.equal(out.match(/kept/g).length, 2);
            assert.ok(out.startsWith(snippet), "the original is untouched: " + out);
            const tables = profile == "anon" ? 1 : 2;
            assert.equal(out.match(/<table\b/g).length, tables);
        });
    }

    // A snippet that is nothing but an embed pastes as nothing.
    withEditor("comment", '<site-embed id="3"></site-embed><p>end</p>', ({ id, view }) => {
        copyBlock(view);
        assert.equal(getHTML(id).match(/<site-embed\b/g).length, 1);
    });

    // A snippet with nothing to remove is copied exactly as written.
    const plain = "<table><caption>c</caption><tr><td>d</td></tr></table>";
    withEditor("comment", plain, ({ id, view }) => {
        copyBlock(view);
        assert.equal(getHTML(id).match(/<table><caption>c<\/caption>/g).length, 2);
    });
});

test("a mount that fails leaves the text box as it was", () => {
    const form = document.body.appendChild(document.createElement("form"));
    const textarea = form.appendChild(document.createElement("textarea"));
    textarea.id = "comment-test-fail";
    const source = "before\n<cut>inside</cut>";
    textarea.value = source;
    const submit = form.submit;

    const repair = breakImport();
    try {
        assert.throws(() =>
            mount(textarea.id, {
                profile: "comment",
                allowedTags: ALLOWED,
                fromFormat: "html_casual1",
            })
        );
    } finally {
        repair();
    }
    assert.equal(textarea.style.display, "");
    assert.equal(textarea.value, source);
    assert.equal(form.querySelector(".dw-editor"), null);
    assert.equal(form.submit, submit);
    assert.equal(isActive(textarea.id), false);
    form.remove();
});

// A paste or an outside drop as the browser delivers one, holding both forms.
function deliver(view, type, data, pos) {
    const event = new window.Event(type, { bubbles: true, cancelable: true });
    const transfer = { getData: (kind) => data[kind] || "" };
    if (type == "drop") {
        view.posAtCoords = () => ({ pos, inside: -1 });
        Object.assign(event, { clientX: 0, clientY: 0 });
        Object.defineProperty(event, "dataTransfer", { value: transfer });
    } else {
        Object.defineProperty(event, "clipboardData", { value: transfer });
    }
    view.dom.dispatchEvent(event);
    return event;
}

// Add an HTML block holding source, and return a reader for what it holds now.
function addSource(view, source) {
    const { schema, tr, doc } = view.state;
    view.dispatch(
        tr.insert(doc.content.size, schema.nodes.html_block.create(null, schema.text(source)))
    );
    return () => {
        let found = null;
        view.state.doc.descendants((node) => {
            if (node.type.name == "html_block") found = node.textContent;
        });
        return found;
    };
}

test("text pasted or dropped into an HTML block goes in as it is, like typing", () => {
    // Markup the comment cleaner has views on: that's between it and the poster.
    const pasted =
        '</b><site-embed id="1"></site-embed><<script></script>font><xmp><iframe></xmp>' +
        "<table><tr><td>a</td><td>b</td></tr></table><b>";
    const expected = "<b>" + pasted + "source</b>";
    const data = { "text/plain": pasted, "text/html": "<p>something else</p>" };

    for (const profile of ["comment", "anon"]) {
        for (const type of ["paste", "drop"]) {
            withEditor(profile, "<p>words</p>", ({ view }) => {
                const source = addSource(view, "<b>source</b>");
                const at = posOf(view, "source");
                select(view, at);
                deliver(view, type, data, at);
                assert.equal(source(), expected, `${profile} ${type}`);
            });
        }

        // dragged there from a paragraph, as a copy
        const literal = "<p>&lt;poll name='p'&gt;&lt;/poll&gt;</p>";
        withEditor(profile, literal, ({ view }) => {
            const source = addSource(view, "<b>source</b>");
            const from = posOf(view, "<poll");
            select(view, from, from + "<poll name='p'></poll>".length);
            drop(view, true, posOf(view, "source"));
            assert.equal(source(), "<b><poll name='p'></poll>source</b>", profile);
        });
    }
});

test("a paste with no plain text stays inside the HTML block, as its text", () => {
    const cases = [
        ["<p>one</p>\n<p>two</p>", "one\ntwo"],
        ["<p>a</p><p></p><p>b</p>", "a\n\nb"],
        ["<p></p><p>middle</p><p></p>", "middle"],
        // nothing to read, so the selection stays as it was
        ['<p><img src="one.png"></p><p><img src="two.png"></p>', "source"],
        ['<p><user name="person">Visible username</user> after</p>', "Visible username after"],
        ['<p data-pm-slice="1 1 []">one    two</p>', "one    two"],
        // as a word processor sends it
        [
            '<html>\r\n<head>\r\n<meta charset="utf-8">\r\n<title>Document</title>\r\n' +
                "<style>\r\np.MsoNormal { margin: 0 }\r\n</style>\r\n</head>\r\n<body>\r\n" +
                '<!--StartFragment-->\r\n<p class="MsoNormal">one</p>\r\n<!--EndFragment-->\r\n' +
                "</body>\r\n</html>",
            "one",
        ],
    ];
    for (const profile of ["comment", "anon"]) {
        for (const [html, text] of cases) {
            withEditor(profile, "<p>words</p>", ({ view }) => {
                const source = addSource(view, "<b>source</b>");
                const blocks = view.state.doc.childCount;
                const at = posOf(view, "source");
                select(view, at, at + "source".length);
                deliver(view, "paste", { "text/html": html });
                assert.equal(source(), `<b>${text}</b>`, `${profile} ${html}`);
                assert.equal(view.state.doc.childCount, blocks, "the block was not split");
            });
        }
    }
});

test("a paste with no plain text stays inside a code block, in every profile", () => {
    for (const profile of ["entry", "comment", "anon"]) {
        withEditor(profile, "<pre>some source</pre>", ({ view }) => {
            const blocks = view.state.doc.childCount;
            const at = posOf(view, "source");
            select(view, at, at + "source".length);
            deliver(view, "paste", { "text/html": "<p>one</p><p>two</p>" });
            assert.equal(view.state.doc.firstChild.textContent, "some one\ntwo", profile);
            assert.equal(view.state.doc.childCount, blocks, "the block was not split");
        });
    }
});

test("a paste with no plain text stays inside an entry's HTML block", () => {
    withEditor("entry", "<p>words</p>", ({ view }) => {
        const source = addSource(view, "<b>source</b>");
        const blocks = view.state.doc.childCount;
        const at = posOf(view, "source");
        select(view, at, at + "source".length);
        deliver(view, "paste", { "text/html": "<p>one</p><p>two</p>" });
        assert.equal(source(), "<b>one\ntwo</b>");
        assert.equal(view.state.doc.childCount, blocks, "the block was not split");
    });
});

test("what follows a self-closed embed in a copied snippet is kept", () => {
    const sources = [
        '<site-embed id="3" /><p>Keep me</p>',
        '<lj-embed id="3" /><p>Keep me</p>',
        // what an embed holds is still filtered
        '<lj-embed><iframe src="x"></iframe><object>o</object></lj-embed><p>Keep me</p>',
    ];
    for (const source of sources) {
        let html;
        withEditor("entry", "", ({ view }) => {
            addSource(view, source);
            let at = null;
            view.state.doc.descendants((node, pos) => {
                if (node.type.name == "html_block") at = pos;
            });
            view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, at)));
            html = copied(view);
        });
        withEditor("comment", "", ({ id, view }) => {
            paste(view, html);
            assert.equal(getHTML(id), "<p>Keep me</p>", source);
        });
    }
});

test("a pasted poll goes altogether, questions and all", () => {
    const settings = { profile: "comment", allowedTags: new Set(ALLOWED) };
    for (const poll of [
        '<poll name="n"><poll-question type="radio">Which?<poll-item>one</poll-item>' +
            "</poll-question></poll>",
        '<lj-poll><lj-pq type="radio">Which?<lj-pi>one</lj-pi></lj-pq></lj-poll>',
    ]) {
        const result = filterPastedHTML("<p>a</p>" + poll, settings);
        assert.equal(result.html, "<p>a</p>", poll);
        assert.equal(result.removed, true, poll);
    }
});

test("a paste whose slice record isn't a list still goes in", () => {
    for (const context of ["{}", "null", "5", "&quot;cut&quot;"]) {
        withEditor("comment", "", ({ id, view }) => {
            paste(view, `<p data-pm-slice="1 1 ${context}">words</p>`);
            assert.equal(getHTML(id), "<p>words</p>", context);
        });
    }
});

test("a paste or drop that filters to nothing leaves the selection alone", () => {
    const nothing = [
        '<site-embed id="1"></site-embed>',
        "<p><iframe src='x'></iframe></p>",
        "<ul><li><site-embed id='1'></site-embed></li></ul>",
    ];
    for (const html of nothing) {
        for (const type of ["paste", "drop"]) {
            withEditor("comment", "<p>keep this</p>", ({ id, view }) => {
                select(view, 1, 5);
                const before = view.state.doc;
                const event = deliver(view, type, { "text/html": html, "text/plain": "x" }, 6);
                assert.equal(event.defaultPrevented, true);
                assert.ok(view.state.doc.eq(before), `${type} ${html}: ${getHTML(id)}`);
                assert.deepEqual([view.state.selection.from, view.state.selection.to], [1, 5]);
            });
        }
    }
});

test("indent and outdent in a comment never touch margins", () => {
    for (const profile of ["comment", "anon"]) {
        withEditor(profile, "<p>plain</p>", ({ id, view, wrapper }) => {
            select(view, posOf(view, "plain"));
            const indent = wrapper.querySelector(".dw-editor-button-indent");
            assert.equal(indent.disabled, true);
            // The key is still taken, so the browser doesn't act on it.
            const key = new window.KeyboardEvent("keydown", { key: "]", ctrlKey: true });
            assert.equal(
                !!view.someProp("handleKeyDown", (f) => f(view, key)),
                true,
                "Mod-] is swallowed"
            );
            assert.equal(getHTML(id), "<p>plain</p>");
        });
    }

    const indented = '<blockquote><p style="margin-left: 40px;">q</p></blockquote>';
    withEditor("comment", indented, ({ id, view, wrapper }) => {
        select(view, posOf(view, "q"));
        wrapper.querySelector(".dw-editor-button-outdent").click();
        assert.equal(getHTML(id), '<p style="margin-left: 40px;">q</p>', "lifted out of the quote");
    });

    withEditor("comment", "<ul><li>one</li><li>two</li></ul>", ({ id, view, wrapper }) => {
        select(view, posOf(view, "two"));
        wrapper.querySelector(".dw-editor-button-indent").click();
        assert.equal(
            normalized(getHTML(id)),
            normalized("<ul><li>one<ul><li>two</li></ul></li></ul>")
        );
    });
});

const MIXED =
    '<p><span style="color: #ff0000;">red</span> <img src="https://example.invalid/a.png"></p>' +
    "<table><tbody><tr><td>cell</td></tr></tbody></table>";

test("switching who the comment is from keeps the document, selection and history", () => {
    withEditor("comment", MIXED, ({ id, textarea, view, wrapper }) => {
        // The cleaner would take an anonymous comment's table and its text;
        // what's posted keeps the text, and the draft keeps the table.
        setProfile(id, "anon");
        flush(id);
        assert.doesNotMatch(textarea.value, /<t(?:able|r|d)\b/);
        assert.match(textarea.value, /<p>cell<\/p>/);
        assert.match(textarea.value, /<span style="color: [^"]+">red<\/span>/);
        assert.equal(isDirty(id), false);
        setProfile(id, "comment");
        flush(id);
        assert.match(normalized(textarea.value), /<table><tbody><tr><td>cell<\/td>/);
        setProfile(id, "anon");

        // An empty HTML block too, then a selection to keep.
        const html_block = view.state.schema.nodes.html_block;
        view.dispatch(view.state.tr.insert(view.state.doc.content.size, html_block.create()));
        const from = posOf(view, "cell");
        select(view, from, from + 3);
        const doc = view.state.doc;
        const selection = view.state.selection;

        for (const profile of ["comment", "anon"]) {
            setProfile(id, profile);
            assert.ok(view.state.doc.eq(doc));
            assert.ok(view.state.selection.eq(selection));
        }
        assert.equal(wrapper.querySelector(".dw-editor-dropdown-table"), null);
        assert.equal(view.dom.querySelector("img[src]"), null);
        setProfile(id, "comment");
        assert.ok(wrapper.querySelector(".dw-editor-dropdown-table"));
        assert.ok(view.dom.querySelector('img[src="https://example.invalid/a.png"]'));

        // Paste follows the profile now in force.
        setProfile(id, "anon");
        select(view, view.state.doc.content.size - 3);
        paste(view, "<table><tr><td>new</td></tr></table>");
        assert.equal(getHTML(id).match(/<table\b/g).length, 1);

        const undo = wrapper.querySelector(".dw-editor-button-undo");
        assert.equal(undo.disabled, false);
        while (!undo.disabled) undo.click();
        assert.equal(view.state.doc.textContent.indexOf("new"), -1);
    });
});

test("an anonymous comment's images are shown as their address and saved as images", () => {
    const stored = '<p>a <img src="https://example.invalid/b.png"></p>';
    withEditor("anon", stored, ({ id, view }) => {
        assert.equal(view.dom.querySelector("img[src]"), null);
        assert.equal(
            view.dom.querySelector(".dw-editor-image-link").textContent,
            "https://example.invalid/b.png"
        );

        // Serializing must not make an <img> in the page's own document,
        // which would fetch it.
        const create = document.createElement;
        const made = [];
        document.createElement = function (tag) {
            made.push(String(tag).toLowerCase());
            return create.apply(this, arguments);
        };
        try {
            view.dispatch(view.state.tr.insertText("!", 1));
            flush(id);
            assert.match(getHTML(id), /<img src="https:\/\/example.invalid\/b.png">/);
            paste(view, '<p><img src="https://example.invalid/c.png"></p>');
            assert.match(getHTML(id), /c\.png/);
        } finally {
            document.createElement = create;
        }
        assert.ok(made.indexOf("img") < 0, "no <img> in the page");
        assert.equal(view.dom.querySelector("img[src]"), null);
    });
});

test("with no clipboard HTML, the browser never pastes rich content into the page", () => {
    withEditor("anon", "<p>x</p>", ({ view, wrapper }) => {
        const send = (clipboardData) => {
            const event = new window.Event("paste", { bubbles: true, cancelable: true });
            Object.defineProperty(event, "clipboardData", { value: clipboardData });
            view.dom.dispatchEvent(event);
            return event;
        };
        const editable = () => wrapper.querySelectorAll("[contenteditable=true]").length;
        const before = editable();

        // A clipboard holding only a picture, say.
        assert.equal(send({ getData: () => "" }).defaultPrevented, true);
        assert.equal(editable(), before);

        // No clipboard API: the native paste goes into a textarea.
        assert.equal(send(null).defaultPrevented, false);
        assert.equal(editable(), before);
        assert.equal(wrapper.querySelectorAll("textarea").length, 1);
    });
});

test("quoting adds the text at the end, as text", () => {
    withEditor("comment", "<p>mine</p>", ({ id, view }) => {
        appendQuote(id, "a <b> c");
        assert.equal(normalized(getHTML(id)), normalized("<p>mine</p><p><q>a &lt;b&gt; c</q></p>"));
        view.dispatch(view.state.tr.insertText(" reply"));
        assert.match(getHTML(id), /<\/q> reply<\/p>/);

        appendQuote(id, "first <i>\nsecond");
        assert.match(
            getHTML(id),
            /<blockquote><p>first &lt;i&gt;<br>second<\/p><\/blockquote>$/
        );
    });
});

test("reset empties the editor and its undo history", () => {
    withEditor("comment", "", ({ id, textarea, view, wrapper }) => {
        view.dispatch(view.state.tr.insertText("posted"));
        flush(id);
        reset(id);
        assert.equal(textarea.value, "");
        assert.equal(getHTML(id), "");
        assert.equal(isDirty(id), false);
        assert.equal(wrapper.querySelector(".dw-editor-button-undo").disabled, true);
        view.dispatch(view.state.tr.insertText("next"));
        flush(id);
        assert.equal(textarea.value, "<p>next</p>");
    });
});

test("casual HTML converts bare URLs only for commenters whose URLs get linked", () => {
    const casual = "see https://example.com/x\n@alice";
    const convert = (profile, autolink) =>
        withEditor(profile, casual, ({ id }) => getHTML(id), {
            fromFormat: "html_casual1",
            autolink,
        });

    const regular = convert("comment", true);
    assert.match(regular, /<a href="https:\/\/example.com\/x">/);
    for (const html of [convert("anon", false), convert("comment", false)]) {
        assert.doesNotMatch(html, /<a /);
        assert.match(html, /see https:\/\/example.com\/x<br><user name="alice">/);
    }
});

test("a commenter without a circle gets no mention suggestions", () => {
    withEditor("anon", "", () => {
        assert.equal(document.querySelector(".dw-editor-mentions"), null);
    });
    withEditor(
        "comment",
        "",
        () => assert.ok(document.querySelector(".dw-editor-mentions")),
        { circleUrl: "/circle" }
    );
});

test("an anonymous commenter's editor loads no images from styles", () => {
    const source =
        '<p style="background-image:url(https://x.example/a.png)">t</p>' +
        '<div style="color: red; background: url(https://x.example/b.png)">u</div>' +
        '<p><span style="background-image: url(https://x.example/c.png)">v</span></p>' +
        '<table background="https://x.example/d.png"><tbody><tr>' +
        '<td style="background-image:url(https://x.example/e.png)">w</td></tr></tbody></table>';
    withEditor("anon", source, ({ id, textarea, view }) => {
        assert.equal(view.dom.querySelector("p").textContent, "t");
        assert.doesNotMatch(view.dom.innerHTML, /x\.example/);
        assert.equal(view.dom.querySelector("div[style]").style.color, "red");

        // Logged in, the same text is drawn as written; anonymous again, not.
        setProfile(id, "comment");
        assert.match(view.dom.innerHTML, /x\.example\/a\.png/);
        setProfile(id, "anon");
        assert.doesNotMatch(view.dom.innerHTML, /x\.example/);

        // What gets posted is the source, untouched, but for the table, which
        // goes as its text (the cleaner would drop it whole).
        view.dispatch(view.state.tr.insertText("!", 2));
        flush(id);
        const posted = textarea.value;
        ["a", "b", "c"].forEach((name) =>
            assert.match(posted, new RegExp("x\\.example/" + name + "\\.png"))
        );
        assert.match(posted, /<p>w<\/p>$/);
    });
});
