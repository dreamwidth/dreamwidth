// src/editor/test/mixed.test.js
//
// An old-editor <div> mixing lines of text with a cut tag: its text is
// editable, an edit elsewhere must not change what it says, and what the
// toolbar writes in it has to open as rich text again.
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
import { EditorState, NodeSelection, Selection, TextSelection } from "prosemirror-state";
import { splitBlock, setBlockType } from "prosemirror-commands";
import { wrapInList } from "prosemirror-schema-list";
import { schema, importHTML, exportHTML, roundTrip } from "./helpers.js";

const { mount, unmount, getHTML } = await import("../src/index.js");
const { setAlignment, blockAlignment } = await import("../src/commands.js");
const { keepBareBreaks } = await import("../src/paste.js");

const LINKS =
    '<a href="http://example.com/1">One</a><br>' +
    '<a href="http://example.com/2" title="second">Two</a><br>';
const CUT = '<cut text="Drabbles">' + LINKS + "</cut>";
const CUT_LIST =
    '<div style="text-align:center; *zoom:1" class="ml"><strong>Master List</strong><br>' +
    CUT + "</div>";
// A style the browser writes back unchanged, for edits that end with the
// <div> read as an ordinary container.
const PLAIN =
    '<div style="text-align: center;"><strong>Master List</strong><br>' + CUT + "</div>";

test("the editor mounts and keeps wrapper attributes without newer built-ins", () => {
    const textarea = document.createElement("textarea");
    textarea.id = "legacy-browser-mixed";
    document.body.appendChild(textarea);
    const { matchAll } = String.prototype;
    const { fromEntries } = Object;
    try {
        delete String.prototype.matchAll;
        delete Object.fromEntries;
        assert.ok(mount(textarea.id)?.view, "a blank editor can mount");
        unmount(textarea.id);
        const source = PLAIN.replace("<div ", '<div title="kept" __proto__="also kept" ');
        const saved = roundTrip(source);
        assert.match(saved, /title="kept"/);
        assert.match(saved, /__proto__="also kept"/);
        assert.equal(snippets(importHTML(schema, saved)).length, 0);
    } finally {
        String.prototype.matchAll = matchAll;
        Object.fromEntries = fromEntries;
        unmount(textarea.id);
        textarea.remove();
    }
});

function snippets(doc) {
    const found = [];
    doc.descendants((node) => {
        if (node.type.name == "html_block") found.push(node.textContent);
    });
    return found;
}

// Position just inside the first occurrence of `text`.
function find(doc, text) {
    let at = null;
    doc.descendants((node, pos) => {
        if (at === null && node.isText && node.text.indexOf(text) >= 0)
            at = pos + node.text.indexOf(text);
    });
    return at;
}

// Run editor commands, each on a selection starting at some text.
function edit(html, ...steps) {
    const doc = importHTML(schema, html);
    let state = EditorState.create({ doc });
    steps.forEach(([text, length, command]) => {
        const from = find(state.doc, text);
        state = state.apply(
            state.tr.setSelection(TextSelection.create(state.doc, from, from + length))
        );
        assert.ok(command(state, (tr) => (state = state.apply(tr))), "command applies");
    });
    return exportHTML(schema, state.doc);
}

const enter = splitBlock;
const color = (state, dispatch) => {
    const { from, to } = state.selection;
    const mark = schema.marks.text_style.create({ color: "rgb(255, 0, 0)" });
    dispatch(state.tr.addMark(from, to, mark));
    return true;
};
const remove = (state, dispatch) => {
    dispatch(state.tr.deleteSelection());
    return true;
};
const type = (text) => (state, dispatch) => {
    dispatch(state.tr.insertText(text));
    return true;
};
const picture = (state, dispatch) => {
    dispatch(state.tr.replaceSelectionWith(schema.nodes.image.create({ src: "/pic.png" })));
    return true;
};

test("lines above a cut of links in a div are editable and saved as written", () => {
    assert.deepEqual(snippets(importHTML(schema, CUT_LIST)), []);
    assert.equal(roundTrip(CUT_LIST), CUT_LIST);
    assert.equal(edit(CUT_LIST, ["wo", 0, type("x")]), CUT_LIST.replace(">Two<", ">Txwo<"));
});

test("what the toolbar writes in the div opens as rich text again", () => {
    const loose = /<cut text="Drabbles"><a [^>]*>One<\/a><br>/;
    const cases = {
        "Enter in the heading": [[["ster", 0, enter]], /<p><strong>Ma<\/strong><\/p>/, loose],
        "Enter in the cut": [[["Two", 0, enter]], /<cut [^>]*><p>/],
        "Enter in both": [[["ster", 0, enter], ["Two", 0, enter]], /<cut [^>]*><p>/],
        "text color on the heading": [
            [["Master", 6, color]],
            /<span style="color: rgb\(255, 0, 0\);"><strong>Master<\/strong><\/span>/,
            loose,
        ],
        "text color on a link in the cut": [
            [["Two", 3, color]],
            /<a [^>]*><span style="color[^>]*>Two<\/span><\/a><br><\/cut>/,
            loose,
        ],
        "alignment": [[["Master", 0, setAlignment("right")]], /<p style="text-align: right;">/, loose],
        "a heading": [[["Master", 0, setBlockType(schema.nodes.heading, { level: 2 })]], /<h2>/, loose],
        // No loose form for one: the lines become paragraphs.
        "an image": [[["ster", 0, picture]], /<img src="\/pic\.png">/, /<cut [^>]*><p>/],
        // The line break between the heading and the cut.
        "deleting a line break": [[[" List", 6, remove]], /<p><strong>Master<\/strong><\/p><cut/, loose],
        "a list": [[["Master", 0, wrapInList(schema.nodes.bullet_list)]], /<ul><li>/, loose],
    };
    Object.entries(cases).forEach(([name, [steps, ...expected]]) => {
        const out = edit(PLAIN, ...steps);
        expected.forEach((pattern) => assert.match(out, pattern, name));
        assert.deepEqual(snippets(importHTML(schema, out)), [], name + ": reopens");
        assert.equal(roundTrip(out), out, name + ": stable");
        assert.equal(out.match(/<div /g).length, 1, name);
    });
});

// Color over bold inside a link comes back as a verbatim piece of the line,
// which must not turn the other lines into paragraphs at the next edit.
test("a piece kept verbatim in a line leaves the lines loose", () => {
    const source = PLAIN.replace(">Two<", "><strong>Part</strong> two<");
    const out = edit(source, ["Part", 5, color]);
    const doc = importHTML(schema, out);
    assert.deepEqual(snippets(doc), []);
    assert.equal(exportHTML(schema, doc), out);
    assert.match(out, /<cut text="Drabbles"><a [^>]*>One/);
});

test("anything else in the div leaves all of it literal", () => {
    const cut = "<br><cut>x</cut>";
    [
        // A list, with or without line breaks between its items.
        "<div>Before<br><ul><br><!-- keep </user> --><li>x</li></ul>After</div>",
        // A cut that doesn't start and end at a line break, or crosses elements.
        "<div>see <cut>hidden</cut> after</div>",
        "<div>a<br><cut><b>b<br></cut></b></div>",
        // Anchors, comments, other attributes, unsafe values, kept whitespace.
        '<div id="top">a' + cut + "</div>",
        '<div><a name="top"></a>a' + cut + "</div>",
        "<div><!-- note -->a" + cut + "</div>",
        '<div><span class="x">a</span>' + cut + "</div>",
        '<div><p class="x">a</p>b' + cut + "</div>",
        '<div><a href="javascript:alert(1)">a</a>' + cut + "</div>",
        '<div><a href="http://example.com/" target="_blank">a</a>' + cut + "</div>",
        '<div onclick="alert(1)">a' + cut + "</div>",
        '<div style="white-space: pre;">a' + cut + "</div>",
        // Anything that would load or hide in the editor.
        '<div><img src="/pic.png">a' + cut + "</div>",
        '<div style="background-image: url(/bg.png);">a' + cut + "</div>",
        "<div><p style='text-align: center /*\"*/; background-image: url(/p.png); /*\"*/'>a</p>" +
            cut + "</div>",
        "<div><span style='color: red /*\"*/; background-image: url(/s.png); /*\"*/'>a</span>" +
            cut + "</div>",
        '<div style="display: none;">a' + cut + "</div>",
        "<div hidden>a" + cut + "</div>",
        '<div contenteditable="false">a' + cut + "</div>",
        '<div class="ml hide">a' + cut + "</div>",
        '<div class="show-for-small-only">a' + cut + "</div>",
        // A direction or alignment the toolbar couldn't report.
        '<div dir="auto">a' + cut + "</div>",
        '<div><p style="text-align: end;">a</p>b' + cut + "</div>",
        // Cuts with only space between them.
        "<div>a<br><cut>b</cut> <cut>c</cut></div>",
        // Not a top-level <div> or <center>.
        "<blockquote><div>a" + cut + "</div></blockquote>",
    ].forEach((html) => {
        const found = snippets(importHTML(schema, html));
        assert.equal(found.length, 1, html);
        assert.match(found[0], /^<(?:div|center)/, html);
    });
});

// The editor already opened these, with the cut's lines becoming paragraphs.
test("a div of blocks and cuts that can't be a mixed wrapper stays a container", () => {
    const body = "<cut><p>Chapter<br></p></cut></div>";
    for (const [html, saved] of [
        [
            '<div><p>Heading</p><cut><span class="byline">Chapter</span><br></cut></div>',
            '<div><p>New Heading</p><cut><p><span class="byline">Chapter</span><br></p></cut></div>',
        ],
        [
            '<div><p class="x">Heading</p><cut>Chapter<br></cut></div>',
            '<div><p class="x">New Heading</p>' + body,
        ],
        [
            '<div dir="auto"><p>Heading</p><cut>Chapter<br></cut></div>',
            '<div dir="auto"><p>New Heading</p>' + body,
        ],
        [
            '<div><p style="text-align: end">Heading</p><cut>Chapter<br></cut></div>',
            '<div><p style="text-align: end;">New Heading</p>' + body,
        ],
        [
            '<div class="hide" id="top"><p>Heading</p><cut>Chapter<br></cut></div>',
            '<div class="hide" id="top"><p>New Heading</p>' + body,
        ],
    ]) {
        assert.equal(importHTML(schema, html).firstChild.type.name, "html_container", html);
        assert.equal(edit(html, ["Heading", 0, type("New ")]), saved);
        assert.deepEqual(snippets(importHTML(schema, saved)), [], html);
        assert.equal(roundTrip(saved), saved);
    }
});

test("unsupported tags and nested superscripts stay literal in a legacy cut list", () => {
    for (const title of [
        '<constructor title="example">Two</constructor>',
        'Two<sup><sup>2</sup></sup>',
        'Two<sup><sub>2</sub></sup>',
    ]) {
        const source = PLAIN.replace(">Two<", ">" + title + "<");
        const doc = importHTML(schema, source);
        assert.deepEqual(snippets(doc), [source], title);
        assert.equal(exportHTML(schema, doc), source, title);
    }
});

test("explicitly empty image and link attributes survive full export", () => {
    for (const line of [
        '<img src="/pic.png" alt="">Caption',
        '<a href="/chapter" title="">Chapter</a>',
    ]) {
        const source = '<div title="List">Heading<br><cut>' + line + '</cut></div>';
        assert.equal(roundTrip(source), source, line);
    }
});

// Change a paragraph after the markup, then save, reopen and save again.
function savedTwice(html) {
    const out = edit(html + "\n\n<p>Tail</p>", ["Tail", 0, type("The ")]);
    assert.equal(roundTrip(out), out, html);
    return out;
}

test("only real user tags are rewritten, and only those are restored", () => {
    [
        '<p><a href="/x" title="<user name=bob>">go</a></p>',
        // Written in the entry, not made by import: nonempty, and posing as ours.
        '<div>Head<br><cut><dw-user name="alice">text</dw-user><br></cut></div>',
        '<div>Head<br><cut><user name="bob"><dw-user data-dw-made="user" data-dw-made0="user" ' +
            'name="eve"></dw-user><br></cut></div>',
        '<p><user name="bob"> <dw-user data-dw-tag="lj" name="eve"></dw-user></p>',
        // User tags with more than the editor's user node holds.
        '<div>Head<br><cut><user name="alice" title="a"><br></cut></div>',
        '<div>Head<br><cut><user name="alice" data-dw-tag="user"><br></cut></div>',
        // A table kept as written, and one inside a list kept as written.
        '<table><cut><tr><td><user name="alice" title="a>b"></td></tr></cut></table>',
        "<div>Head<br><cut>a<br></cut><table><cut><tr><td>kept</td></tr></cut></table></div>",
        '<table><cut><tr><td title="</table>">kept</td></tr></cut></table>',
    ].forEach((html) => assert.equal(savedTwice(html), html + "\n\n<p>The Tail</p>"));
    // Text in a textarea comes back escaped, still text, even where a quoted
    // value looks like the end of the textarea.
    [
        ["<textarea>", '<user name="alice">'],
        ['<textarea title="</textarea>">', "<table><cut><tr><td>kept</td></tr></cut></table>"],
        ['<textarea title="a>b</textarea>">', "<cut>x</cut>"],
    ].forEach(([open, text]) => {
        const escaped = text.replace(/</g, "&lt;").replace(/>/g, "&gt;");
        assert.equal(
            savedTwice(open + text + "</textarea>"),
            open + escaped + "</textarea>\n\n<p>The Tail</p>"
        );
    });
});

// The mark goes into every placeholder, so a name that grew with what the
// source already uses would multiply a long one by the number of user tags.
test("what is parsed stays in proportion to the source", () => {
    const source =
        "<p>data-dw-made" + "x".repeat(2000) + " DATA-DW-MADE0</p>" +
        '<user name="a">'.repeat(200);
    const proto = window.Element.prototype;
    const real = Object.getOwnPropertyDescriptor(proto, "innerHTML");
    let parsed = 0;
    Object.defineProperty(proto, "innerHTML", {
        ...real,
        set(html) {
            parsed = Math.max(parsed, html.length);
            real.set.call(this, html);
        },
    });
    try {
        importHTML(schema, source);
    } finally {
        Object.defineProperty(proto, "innerHTML", real);
    }
    assert.ok(parsed > source.length && parsed < 5 * source.length, String(parsed));
});

test("cuts with a line break between them stay apart, and reopen without one", () => {
    const source = "<div>a<br><cut>b</cut><br><cut>c</cut></div>";
    const doc = importHTML(schema, source);
    assert.deepEqual(snippets(doc), []);
    assert.equal(exportHTML(schema, doc), source);

    // Remove the line between the two cuts.
    let between = null;
    doc.descendants((node, pos, parent, index) => {
        if (node.type.name == "paragraph" && index && parent.child(index - 1).type.name == "cut")
            between = [pos, pos + node.nodeSize];
    });
    const out = exportHTML(schema, EditorState.create({ doc }).tr.delete(...between).doc);
    assert.equal(out, "<div><p>a<br></p><cut><p>b</p></cut><cut><p>c</p></cut></div>");
    assert.deepEqual(snippets(importHTML(schema, out)), []);
    assert.equal(roundTrip(out), out);
});

test("the editor and the clipboard get a wrapper's formatting only", () => {
    const textarea = document.body.appendChild(document.createElement("textarea"));
    textarea.id = "mixed-view";
    textarea.value = CUT_LIST;
    const { view } = mount("mixed-view");
    const copied = view.serializeForClipboard(view.state.doc.slice(0)).dom;
    [view.dom, copied].forEach((root) => {
        const wrapper = root.querySelector("[data-dw-mixed]");
        assert.equal(wrapper.getAttribute("class"), null);
        assert.equal(wrapper.getAttribute("style"), "text-align: center;");
    });
    unmount("mixed-view");
    textarea.remove();
});

// Mount source, with the caret in its first line.
function mountAt(source) {
    const textarea = document.body.appendChild(document.createElement("textarea"));
    textarea.id = "mixed-align";
    textarea.value = source;
    const { view } = mount("mixed-align");
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 3)));
    const done = () => {
        unmount("mixed-align");
        textarea.remove();
    };
    return { view, done, wrapper: view.dom.querySelector("[data-dw-mixed]") };
}

test("the toolbar reports the alignment a wrapper is shown with", () => {
    // The wrapper's attributes, what the editor applies, what the toolbar says.
    for (const [attrs, applied, reported] of [
        ['align="CENTER"', "center", "center"],
        ['align="right" style="text-align:left; *zoom:1"', "left", "left"],
        ['style="text-align:center; *zoom:1"', "center", "center"],
        ['align="center" style="text-align: start;"', "start", "left"],
        ['style="text-align: end;"', "end", "right"],
        ['dir="rtl"', "right", "right"],
        ['dir="rtl" style="text-align: end;"', "end", "left"],
    ]) {
        const { view, wrapper, done } = mountAt("<div " + attrs + ">Head<br><cut>a<br></cut></div>");
        assert.equal(wrapper.style.textAlign, applied, attrs);
        assert.equal(wrapper.getAttribute("align"), null);
        assert.equal(blockAlignment(view.state), reported, attrs);
        done();
    }
});

test("a right-to-left wrapper keeps its direction, and Left is saved against it", () => {
    const source =
        '<div dir="rtl" style="text-align:start">\u05e9\u05dc\u05d5\u05dd: Word!<br>' +
        "<cut>More<br></cut></div>";
    const { view, wrapper, done } = mountAt(source);
    assert.equal(wrapper.getAttribute("dir"), "rtl");
    assert.equal(blockAlignment(view.state), "right");
    assert.ok(setAlignment("left")(view.state, view.dispatch));
    const out = getHTML("mixed-align");
    done();
    assert.equal(out, source.replace(/(\u05e9[^<]*<br>)/, '<p style="text-align: left;">$1</p>'));

    const again = mountAt(out);
    assert.ok(again.wrapper, "reopens as rich text");
    assert.equal(blockAlignment(again.view.state), "left");
    again.done();
    assert.equal(roundTrip(out), out);
});

// A pasted wrapper's attributes come from data-dw-x, or from the record in
// data-pm-slice, which ProseMirror builds a node from without parseDOM. Neither
// need be what the editor wrote.
test("wrapper attributes that no element can take are left off", () => {
    const x = {
        "bad name": "a",
        "": "b",
        "1st": "c",
        title: "kept",
        ["__proto__"]: "also kept",
        lang: 5,
        dir: ["rtl"],
        align: { toString: 1 },
    };
    const quoted = (value) => JSON.stringify(value).replace(/"/g, "&quot;");
    const arrive = {
        "pasted data-dw-x": (view, value) =>
            view.pasteHTML(
                '<div data-dw-mixed="1" data-dw-x="' + quoted(value) + '">' +
                    "<p data-dw-bare>Pasted<br></p></div>",
                { clipboardData: null }
            ),
        // Slice context can reconstruct this node without using the DOM parser.
        "a node made with them": (view, value) => {
            const { schema: s } = view.state;
            const line = s.nodes.paragraph.create({ bare: true }, s.text("Pasted"));
            const wrapper = s.nodes.html_mixed.create({ extra: value }, line);
            view.dispatch(view.state.tr.replaceSelectionWith(wrapper));
        },
    };
    for (const [how, put] of Object.entries(arrive)) {
        for (const [value, wrapper] of [
            [x, '<div title="kept" __proto__="also kept">'],
            [["title"], "<div>"],
            ["title", "<div>"],
            [7, "<div>"],
        ]) {
            const label = how + " " + JSON.stringify(value);
            const { view, done } = mountAt("<p>Before</p>");
            // On an empty line after it.
            view.dispatch(view.state.tr.setSelection(Selection.atEnd(view.state.doc)));
            splitBlock(view.state, view.dispatch);
            put(view, value);
            const start = find(view.state.doc, "Pasted");
            if (how == "pasted data-dw-x" && value === x) {
                const selection = TextSelection.create(view.state.doc, start + 1, start + 3);
                view.dispatch(view.state.tr.setSelection(selection));
                const { dom } = view.serializeForClipboard(selection.content());
                const metadata = dom.firstElementChild.getAttribute("data-pm-slice");
                const context = JSON.parse(metadata.replace(/^\d+ \d+ /, ""));
                assert.deepEqual(context, [
                    "html_mixed",
                    { tag: "div", extra: { title: "kept", ["__proto__"]: "also kept" } },
                ], label);
            }
            const at = start + "Pasted".length;
            view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, at)));
            view.dispatch(view.state.tr.insertText(" typed"));
            assert.ok(view.dom.querySelector("[data-dw-mixed]"), label);
            assert.equal(blockAlignment(view.state), "left", label);
            const out = getHTML("mixed-align");
            done();
            assert.ok(out.includes(wrapper), label + ": " + out);
            assert.match(out, /Before[\s\S]*Pasted typed/, label);
            assert.deepEqual(snippets(importHTML(schema, out)), [], label);
            if (value === x) assert.ok(roundTrip(out).includes('__proto__="also kept"'), label);
        }
    }
});

// An engine takes only so many arguments in one call, and a list within the
// entry size limit can have more lines than that. A low limit stands in for it.
test("a long list still reaches the draft and the form", () => {
    const proto = window.Element.prototype;
    const real = { append: proto.append, replaceWith: proto.replaceWith };
    Object.entries(real).forEach(([name, method]) => {
        proto[name] = function (...nodes) {
            if (nodes.length > 100) throw new RangeError("too many arguments");
            return method.apply(this, nodes);
        };
    });
    const textarea = document.body.appendChild(document.createElement("textarea"));
    textarea.id = "mixed-long";
    textarea.value = "<div>Head<br><cut>" + "line<br>".repeat(200) + "</cut></div>";
    try {
        const { view } = mount("mixed-long");
        view.dispatch(view.state.tr.insertText("new ", find(view.state.doc, "Head")));
        assert.match(getHTML("mixed-long"), /^<div>new Head<br><cut>line<br>/);
        unmount("mixed-long");
        assert.match(textarea.value, /^<div>new Head<br><cut>line<br>/);
    } finally {
        Object.assign(proto, real);
        textarea.remove();
    }
});

test("converting casual HTML leaves wrappers literal", () => {
    const found = snippets(importHTML(schema, CUT_LIST, { casual: {} }));
    assert.equal(found.length, 1);
});

// Mount, copy a selection through ProseMirror's clipboard code, and paste it
// at another one.
function copyPaste(source, select, target) {
    const textarea = document.body.appendChild(document.createElement("textarea"));
    textarea.id = "mixed-paste";
    textarea.value = source;
    const { view } = mount("mixed-paste");
    view.dispatch(view.state.tr.setSelection(select(view.state.doc)));
    const copied = view.serializeForClipboard(view.state.selection.content()).dom.innerHTML;
    view.dispatch(view.state.tr.setSelection(target(view.state.doc)));
    view.pasteHTML(copied, {}); // jsdom has no ClipboardEvent
    const out = getHTML("mixed-paste");
    unmount("mixed-paste");
    textarea.remove();
    return out;
}

test("a copied wrapper, or part of one, pastes with its line breaks", () => {
    const whole = copyPaste(CUT_LIST, (doc) => NodeSelection.create(doc, 0), Selection.atEnd);
    assert.deepEqual(whole.split("\n\n"), [CUT_LIST, CUT_LIST]);

    // "List" and the line break after it, pasted back into the same line.
    const part = copyPaste(
        CUT_LIST,
        (doc) => TextSelection.create(doc, find(doc, "List"), find(doc, "List") + 5),
        (doc) => TextSelection.create(doc, find(doc, "Master"))
    );
    assert.match(part, /^<div [^>]*><strong>List<\/strong><br><strong>Master List<\/strong><br><cut/);
});

test("a wrapper pasted inside another still opens as rich text", () => {
    const out = copyPaste(
        PLAIN,
        (doc) => NodeSelection.create(doc, 0),
        (doc) => TextSelection.create(doc, find(doc, "ster"))
    );
    assert.equal(out.match(/<div /g).length, 2);
    assert.deepEqual(snippets(importHTML(schema, out)), []);
});

test("pasting other HTML is left alone", () => {
    [
        // The marker's spelling inside an attribute value or text.
        "<p title='a data-dw-bare=\"1\"'>x<br></p>",
        "<p>data-dw-bare=\"1\"<br></p>",
        "<p>x<br></p>",
        // A bare line that doesn't end in a break.
        "<p data-dw-bare=\"1\">a<br>b</p>",
    ].forEach((html) => assert.equal(keepBareBreaks(html), html));
    assert.equal(
        keepBareBreaks('<p data-dw-bare="1">a<br></p>'),
        '<p data-dw-bare="1">a<br><span></span></p>'
    );
});

// Font sizes old editors left wrapped around cuts and inside one another.
function shownSizes(html) {
    const tpl = document.createElement("template");
    tpl.innerHTML = html;
    const shown = [];
    const walk = (node, size) => {
        node.childNodes.forEach((child) => {
            if (child.nodeType == 3 && child.data.trim()) shown.push([child.data.trim(), size]);
            else if (child.nodeType == 1) walk(child, child.style.fontSize || size);
        });
    };
    walk(tpl.content, "");
    return shown;
}

function assertOpens(source) {
    const doc = importHTML(schema, source);
    assert.deepEqual(snippets(doc), []);
    doc.descendants((node) => assert.notEqual(node.type.name, "html_inline"));
    const saved = exportHTML(schema, doc);
    assert.deepEqual(shownSizes(saved), shownSizes(source));
    assert.equal(roundTrip(saved), saved);
}

test("a cut list inside nested font-size spans opens as editable links", () => {
    const medium = '<span style="font-size: medium;">';
    const small = '<span style="font-size: small">';
    assertOpens(
        medium + '<u>Master List</u><br><cut text="Drabbles">' +
            medium + small + medium + LINKS + "</span>after</span></span>" +
            "<p>" + small + medium + "<span><span>Three</span></span></span></span></p>" +
            "</cut></span>" + medium + '<cut text="More">' + LINKS + "</cut></span>"
    );
    assertOpens(
        medium + '<cut text="x">' + '<a href="http://example.com/" style="font-size: large">' +
            medium + "linked</span></a><br>" + small + "small</span></cut></span>"
    );
});

test("moving a size inward keeps casual HTML's line breaks", () => {
    const source =
        '<span style="font-size: large"><b>One</b>\n<span style="font-size: small">Two</span></span>';
    assert.match(roundTrip(source, { casual: {} }), /One.*<br>.*Two/);
});

test("a size that can't be moved inward leaves the markup as it was", () => {
    const source =
        '<span style="font-size: medium;"><h2>Heading</h2><cut text="x">' + LINKS + "</cut></span>";
    assert.deepEqual(snippets(importHTML(schema, source)), [source]);
});

test("moving a size inward doesn't start loading images", () => {
    const wrap = (inside) =>
        '<span style="font-size: medium;"><cut text="x">' + LINKS + inside + "</cut></span>";
    [
        '<img src="https://example.com/a.png">',
        '<img src="https://www.dreamwidth.org.example.com/img/silk/identity/user.png">',
        '<b style="background: url(https://example.com/a.png)">b</b>',
    ].forEach((inside) => {
        const source = wrap(inside);
        assert.deepEqual(snippets(importHTML(schema, source)), [source]);
    });
    // A <div> that the size span alone keeps literal stays that way too.
    const div =
        '<div><span style="font-size: medium;"><cut text="x">' + LINKS + "</cut></span>" +
        '<p><img src="https://example.com/a.png"></p></div>';
    assert.deepEqual(snippets(importHTML(schema, div)), [div]);
    assertOpens(wrap('<img src="http://www.dreamwidth.org/img/silk/identity/community.png">'));
});

test("a list takes the size around it, not each of its items", () => {
    const items = "<li>One</li><li>Two<ul><li>Three</li></ul></li>";
    const source =
        '<span style="font-size: medium;"><cut text="x"><ul>' + items + "</ul></cut></span>";
    const saved = roundTrip(source);
    assert.match(saved, /<ul style="font-size: medium;">/);
    assert.doesNotMatch(saved, /<span/);
});

// Paste HTML over the selection of an empty or one-line entry or comment.
function pasteOver(profile, source, html, selectAll, plain) {
    const textarea = document.body.appendChild(document.createElement("textarea"));
    textarea.id = "align-paste";
    textarea.value = source;
    const { view } = mount("align-paste", profile ? { profile, allowedTags: ["p", "div", "h2"] } : {});
    const { doc } = view.state;
    view.dispatch(
        view.state.tr.setSelection(
            selectAll
                ? TextSelection.create(doc, 1, doc.content.size - 1)
                : Selection.atStart(doc)
        )
    );
    const event = { clipboardData: null };
    if (plain != null) event.clipboardData = { getData: (type) => (type == "text/plain" ? plain : "") };
    view.pasteHTML(html, event);
    const out = getHTML("align-paste");
    unmount("align-paste");
    textarea.remove();
    return out;
}

test("a pasted aligned paragraph keeps its alignment in an empty or replaced paragraph", () => {
    for (const profile of [null, "anon"]) {
        for (const [source, all] of [["", false], ["<p>old</p>", true]]) {
            const out = pasteOver(profile, source, '<p align="center">new</p>', all);
            assert.match(out, /text-align: center;[^>]*>new/, profile + " " + source);
            assert.doesNotMatch(out, /old/);
        }
        assert.match(
            pasteOver(profile, "", '<div align="right">new</div>', false),
            /text-align: right;[^>]*>new/
        );
        // The first block of several, into an empty line.
        assert.match(
            pasteOver(profile, "", '<div align="right">new</div><p>more</p>', false),
            /text-align: right;[^>]*>new[\s\S]*more/
        );
        // Into a paragraph that keeps other text, it's just text.
        assert.doesNotMatch(
            pasteOver(profile, "<p>keep</p>", '<p align="center">new</p>', false),
            /text-align/
        );
    }
});

test("a pasted alignment keeps the destination's direction and other styles", () => {
    for (const profile of [null, "anon"]) {
        const out = pasteOver(
            profile,
            '<p dir="rtl" class="k" style="color: red; text-align: left;">old</p>',
            '<p align="center">new</p>',
            true
        );
        assert.match(out, /dir="rtl"/, profile);
        assert.match(out, /class="k"/, profile);
        assert.match(out, /color: red/, profile);
        assert.match(out, /text-align: center;/, profile);
        assert.doesNotMatch(out, /text-align: left/, profile);
    }
});

test("a poll copied from an aligned paragraph still becomes a poll in an entry", () => {
    const poll = "<poll name='x'><choice>a</choice></poll>";
    const out = pasteOver(null, "", '<p align="center">' + poll.replace(/</g, "&lt;") + "</p>", false, poll);
    assert.match(out, /<poll name='x'>/);
    assert.doesNotMatch(out, /&lt;poll/);
});
