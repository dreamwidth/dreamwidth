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
// The tokenizer jsdom parses with; here to check ours against, never bundled.
import { Tokenizer, TokenizerMode } from "parse5";
import { roundTrip } from "./helpers.js";
import { replaceTags } from "../src/tags.js";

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

// ---- Against a real tokenizer --------------------------------------------

// A tokenizer on its own doesn't know which elements hold text; a parser tells
// it, as here (noscript as a browser running scripts has it).
const TEXT_MODES = {
    textarea: TokenizerMode.RCDATA,
    title: TokenizerMode.RCDATA,
    iframe: TokenizerMode.RAWTEXT,
    noembed: TokenizerMode.RAWTEXT,
    noframes: TokenizerMode.RAWTEXT,
    noscript: TokenizerMode.RAWTEXT,
    style: TokenizerMode.RAWTEXT,
    xmp: TokenizerMode.RAWTEXT,
    script: TokenizerMode.SCRIPT_DATA,
    plaintext: TokenizerMode.PLAINTEXT,
};

// The [start, end] of every tag, as the real tokenizer and then ours see it.
function realTags(html) {
    const tags = [];
    const add = (token) => tags.push([token.location.startOffset, token.location.endOffset]);
    const ignore = () => {};
    const tokenizer = new Tokenizer(
        { sourceCodeLocationInfo: true },
        {
            onStartTag(token) {
                add(token);
                if (Object.hasOwn(TEXT_MODES, token.tagName))
                    tokenizer.state = TEXT_MODES[token.tagName];
            },
            onEndTag: add,
            onComment: ignore,
            onDoctype: ignore,
            onCharacter: ignore,
            onNullCharacter: ignore,
            onWhitespaceCharacter: ignore,
            onEof: ignore,
        }
    );
    tokenizer.write(html, true);
    return tags;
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

test("tags are found where a browser's tokenizer finds them", () => {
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
    ];
    let seed = 1; // the same jumbles every run
    const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
    for (let i = 0; i < 20000; i++) {
        let html = "";
        for (let length = 1 + random(14); length; length--) html += pieces[random(pieces.length)];
        agree(html);
    }
});
