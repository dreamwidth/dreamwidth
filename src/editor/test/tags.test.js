// src/editor/test/tags.test.js
//
// Finding the tags in source ahead of the browser's own parse: it has to agree
// with that parse about what is a tag, or rewriting tags (user names, polls,
// embeds) damages what a poster wrote.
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
// The parser jsdom parses with; here to check ours against, never bundled.
import { Parser } from "parse5";
import { roundTrip } from "./helpers.js";
import { replaceTags } from "../src/tags.js";
import { parseWithPlaceholders } from "../src/serialize.js";

const { filterPastedHTML } = await import("../src/pastefilter.js");

const pasted = (html) =>
    filterPastedHTML(html, { profile: "comment", allowedTags: new Set(["p"]) }).html;

// Each is followed by a user tag and a poll, which have to be seen as such.
const TAGS = "<user name=y> and <poll-1> after</p>";
const SAVED = '<user name="y"> and <poll-1> after</p>';

test("a quote inside an unquoted value doesn't open a quoted one", () => {
    assert.equal(roundTrip("<p title=query='spring>" + TAGS), '<p title="query=\'spring">' + SAVED);
    assert.equal(
        pasted("<p title=query='spring>before</p><iframe/><p>after</p>"),
        '<p title="query=\'spring">before</p><p>after</p>'
    );
});

test("tags are found again after every ending a browser accepts", () => {
    assert.equal(roundTrip("<!-- note --!><p>" + TAGS), "<p>" + SAVED);
    assert.equal(roundTrip("<xmp>x</xmp/><p>" + TAGS), "<xmp>x</xmp>\n\n<p>" + SAVED);
    assert.match(pasted("<!-- note --!><iframe/><p>after</p>"), /<p>after<\/p>$/);
    assert.match(pasted("<xmp>x</xmp/><iframe/><p>after</p>"), /<p>after<\/p>$/);
});

test("an end tag in the start tag's own attribute doesn't end the element", () => {
    const html = "<textarea title=\"a </textarea> <site-embed id='1'/>\">sample</textarea>";
    assert.equal(roundTrip(html), html);
});

test('a user tag with ">" in a value survives a table kept as source', () => {
    const table = (cell) =>
        "<table><caption>c</caption><tbody><tr><td>" + cell + " hi</td></tr></tbody></table>";
    assert.equal(
        roundTrip(table('<user name=alice title="a > b">')),
        table('<user name="alice" title="a > b">')
    );
});

test("SVG's <title> doesn't turn what follows into text", () => {
    const svg = "<svg><title/></svg>";
    const saved = "<svg><title></title></svg>\n\n";
    assert.equal(
        roundTrip(svg + "<p>Visible <cut>first hidden</p><p>second hidden</cut></p>"),
        saved + "<p>Visible <cut>first hidden</p><p>second hidden</p></cut>"
    );
    assert.equal(roundTrip(svg + "<p>" + TAGS), saved + "<p>" + SAVED);
});

test('a script\'s "<!--<script>" keeps the next </script> inside it', () => {
    const html = '<script type="text/html"><!--<script></script/><cut>Template text</cut></script>';
    assert.equal(roundTrip(html), html);
});

const TEMPLATE = '<script type="text/html"><cut>Template text</cut></script>';

test("a character reference in annotation-xml's encoding is read", () => {
    const math = (encoding) =>
        `<math><annotation-xml encoding="${encoding}">${TEMPLATE}</annotation-xml></math>`;
    assert.equal(roundTrip(math("text&#47;html")), math("text/html"));
});

// The end of a table also ends the SVG left open in it, which isn't followed
// here: the script after it is taken for more SVG.
test("where tags are misjudged, a script is still left as written", () => {
    const before = "<table><tr><td><svg><desc><svg>Chart</table>";
    const saved =
        "<table><tbody><tr><td><svg><desc><svg>Chart</svg></desc></svg></td></tr></tbody></table>\n\n";
    for (const script of [
        TEMPLATE,
        '<script type="text/html"><user name=x></user><lj user=y></lj><poll-1>' +
            '<site-embed id="1"/><lj-cut text="a">t</lj-cut></script>',
        '<script type="text/html"><table><cut><tr><td>x</td></tr></cut></table></script>',
    ])
        assert.equal(roundTrip(before + script), saved + script);

    // and the tags after it are still found
    assert.equal(
        roundTrip(before + "<textarea><cut>t</cut></textarea><p>a <cut>b</cut></p>"),
        saved + "<textarea>&lt;cut&gt;t&lt;/cut&gt;</textarea>\n\n<p>a <cut>b</cut></p>"
    );
});

test("a placeholder written where no tag could be is taken back out", () => {
    // swaps every <cut>, wherever it is, as a scanner that had lost its place would
    const blind = (html, swap) =>
        html.replace(/<cut>/g, (cut) =>
            swap(cut, '<dw-cut-open data-dw-tag="cut"></dw-cut-open>')
        );
    for (const [source, read] of [
        ["<script><cut></script>", (root) => root.querySelector("script").textContent],
        ["<textarea><cut></textarea>", (root) => root.querySelector("textarea").textContent],
        ['<p title="<cut>">x</p>', (root) => root.querySelector("p").title],
        ["<p title='<cut>'>x</p>", (root) => root.querySelector("p").title],
        ["<p title=<cut>>x</p>", (root) => root.querySelector("p").title + ">"],
        ["<!--<cut>-->", (root) => root.firstChild.data],
    ]) {
        const { tpl } = parseWithPlaceholders(source + "<p><cut></p>", [blind]);
        assert.equal(read(tpl.content), "<cut>", source);
        // the one that is a tag still has its placeholder
        assert.equal(tpl.content.querySelectorAll("dw-cut-open").length, 1, source);
    }
});

// ---- Against a real parser -----------------------------------------------

// The [start, end] of every tag, as the real parser and then ours see it. The
// whole parser, since it tells its tokenizer which elements hold text.
function realTags(html) {
    const tags = new Map(); // a tag can be handled twice
    const add = ({ location }) => tags.set(location.startOffset, location.endOffset);
    class Recorder extends Parser {
        onStartTag(token) {
            add(token);
            super.onStartTag(token);
        }
        onEndTag(token) {
            add(token);
            super.onEndTag(token);
        }
    }
    // in a <template>, as the importer parses
    Recorder.getFragmentParser(null, { sourceCodeLocationInfo: true }).tokenizer.write(html, true);
    return [...tags];
}

function ourTags(html) {
    const tags = [];
    replaceTags(html, (tag, at) => {
        tags.push([at, at + tag.length]);
        return tag;
    });
    return tags;
}

const agree = (html) => assert.deepEqual(ourTags(html), realTags(html), JSON.stringify(html));

test("tags are found where a browser finds them", () => {
    [
        "<p title=query='spring>before</p><iframe/><p>after</p>",
        "<!-- note --!><user name=y><poll-1>",
        "<xmp>x</xmp/><user name=y>",
        "<textarea title=\"a </textarea> <site-embed id='1'/>\">sample</textarea><b>",
        '<user name=alice title="a > b"></user>',
        '<p title="a > <b>" data-x=\'<i>\'>x</p>',
        "<p><b>unclosed <i",
        '<p title="never closed> <b>y</b>',
        "<a href=x",
        "a < b <3 <= x<y> << z <",
        "<!-- a <!-- b --> <c> --><d>",
        "<!--><b><!---><i><!----><u><!---!><s>--!><q>",
        "<!-- never closed <b>",
        "<!x <b>><?xml <i>?></ <u>></3 <s>></><q></",
        "<![CDATA[<b>]]><i>",
        '<!DOCTYPE html PUBLIC "a>b"><p>',
        "<TextArea><B></TEXTAREA ><I></I>",
        "<style>a::after { content: '</stylex><b>' }</style><i>",
        "<script>if (a</b) x = '<i>';</SCRIPT\n><u>",
        '<title></title x="</title><b>"><i>',
        "<noscript><b></noscript><noembed><i></noembed><noframes><u></noframes><s>",
        "<iframe src=a/><b></iframe><i>",
        "<plaintext></plaintext><b>",
        // a start tag whose own text ends like its end tag
        "<style </style><b></style><i>",
        "<textarea/.</textarea><b></b>",
        '<a =x="1" b= "2"c=\'3\'/d e = f>g',
        "<p a=b/c d=e/><br/ ><hr / ><x/=y>",
        '<p a="1"b="2" c="3"/><d>',
        "</p class='>' ><q>",
        "<user\nname=\n'a>b'\n/>",
    ].forEach(agree);
});

test("a script's text ends where a browser ends it", () => {
    [
        '<script type="text/html"><!--<script></script/><cut>Template text</cut></script><b>',
        "<script><!--></script><b>",
        "<script><!---><script></script><b>",
        "<script><!--<script>--></script><b>",
        "<script><!--<script></script></script><b>",
        "<script><!--<scripts></script><b>",
        "<script><!--x--><script></script><b>",
        "<script><!--<SCRIPT\n></script x><i></script/><b>",
        "<script><!--<!--<script></script></script><b>",
        "<script><!--<script --!></script><i>--></script><b>",
        "<script><script></script><b>",
        "<script><!--<script><b>",
    ].forEach(agree);
});

test("inside <svg> and <math>, and out of them again", () => {
    [
        "<svg><title/></svg><b>",
        "<svg><title><b></b></title></svg><title><i></title><u>",
        "<svg><style><b></style><script><i></script></svg><textarea><u></textarea><s>",
        "<svg><textarea></svg><textarea><b></textarea><i>",
        "<svg/><style><b></style><math/><xmp><i></xmp><u>",
        "<math><style><b></style></math><style><i></style><u>",
        "<math><mi><style><b></style></mi><style><i></style></math><u>",
        "<math><mtext><mglyph><style><b></style></mglyph></mtext></math><u>",
        '<math><annotation-xml encoding="TEXT/HTML"><style><b></style></annotation-xml></math>',
        "<math><annotation-xml><style><b></style></annotation-xml></math>",
        ...[
            "text&#47;html",
            "text&#x2F;html",
            "text&#47html",
            "&#116;ext/html",
            "text&sol;html",
            "application&sol;xhtml&plus;xml",
            "text&solhtml",
            "text&#99999999;html",
            "text&amp;#47;html",
        ].map((type) => `<math><annotation-xml encoding="${type}"><style><b></style></math>`),
        "<math><annotation-xml><svg><title/></svg></annotation-xml><xmp><b></xmp></math>",
        "<svg><foreignObject><textarea><b></textarea><svg><style><i></style></svg>" +
            "</foreignObject><style><u></style></svg><xmp><s></xmp><q>",
        "<svg><desc><title><b></title></desc><title><i></title></svg>",
        "<svg><foreignObject><p><div></div></foreignObject><style><b></style></svg>",
        "<svg><foreignObject><br><img></foreignObject><style><b></style></svg>",
        "<svg><foreignObject></svg><style><b></style></foreignObject><style><i></style>",
        "<svg><p><style><b></style><i>",
        "<svg></p><style><b></style><i>",
        "<svg></br><style><b></style><i>",
        "<svg><font color=red><style><b></style><i>",
        "<svg><font x='color='><style><b></style><i>",
        "<div><svg><g></div><style><b></style><i>",
        "<div><svg><foreignObject></div><style><b></style></foreignObject><style><i></style>",
        "<table><tr><td><svg></td></tr></table><style><b></style><i>",
        "<div><table><tr><td></table><svg></div><style><b></style><i>",
        "<svg><g a=1/><style><b></style></g><g a='1'/><style><i></style></svg><style><u></style>",
        "<svg><![CDATA[<b>]]><i></svg><![CDATA[<u>]]><s>",
        "<svg><script><!--<script></script><b></script></svg><i>",
    ].forEach(agree);
});

// Jumbles of the pieces, the same ones every run.
function jumbles(pieces, count, longest, check) {
    let seed = 1;
    const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
    for (let i = 0; i < count; i++) {
        let html = "";
        for (let length = 1 + random(longest); length; length--)
            html += pieces[random(pieces.length)];
        check(html);
    }
}

test("and in any jumble of the pieces that make that awkward", () => {
    const pieces = [
        ..."< > / ! - = \" ' ? a b".split(" "),
        " ",
        "\n",
        "<p",
        "</p",
        "<!--",
        "-->",
        "--!>",
        "<textarea",
        "</textarea",
        "<xmp>",
        "</xmp",
        "<title",
        "</title",
        "<script",
        "<script>",
        "</script",
        "</script>",
        "<!--<script>",
    ];
    jumbles(pieces, 20000, 14, agree);
});

test("and in any nesting of foreign and HTML elements", () => {
    const names = "svg math title style textarea script foreignObject desc mi g p div".split(" ");
    const pieces = names.flatMap((name) => [`<${name}>`, `</${name}>`]);
    jumbles([...pieces, "<g/>", "<title/>", "<br>", "x", "<cut>"], 20000, 12, agree);
});
