// src/editor/test/convert.test.js
//
// Switching an entry between plain formats and the rich editor must neither
// lose line breaks nor change what the server will render.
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
import { roundTrip, normalized } from "./helpers.js";
import { rawBlockFromText, flattenNewlines } from "../src/serialize.js";

const casual = { links: true, mentions: true, sites: ["livejournal.com"] };

test("casual newlines become explicit line breaks", () => {
    assert.match(roundTrip("one\ntwo\n\nthree", { casual }), /one<br>two<br><br>three/);
});

test("newlines inside <pre> are left alone when converting", () => {
    assert.match(roundTrip("<pre>a\nb</pre>", { casual }), /a\nb/);
});

test("raw chunks keep their newlines when converting", () => {
    const html = "<dl>\n<dt>x</dt>\n</dl>";
    assert.match(roundTrip(html, { casual }), /<dl>\n<dt>/);
});

test("converting leaves a table's layout whitespace alone but breaks lines in its cells", () => {
    const html = "<table>\n<tr>\n<td>a\nb</td>\n</tr>\n</table>";
    assert.equal(
        normalized(roundTrip(html, { casual })),
        normalized("<table><tbody><tr><td>a<br>b</td></tr></tbody></table>")
    );
});

test("casual HTML's auto-links and @mentions become explicit markup", () => {
    const out = roundTrip("see http://example.com/x and @alice, not a@b.com", { casual });
    assert.match(out, /<a href="http:\/\/example\.com\/x">http:\/\/example\.com\/x<\/a>/);
    assert.match(out, /<user name="alice">/);
    assert.match(out, /a@b\.com/);
});

test("external @user.site mentions convert only for known sites", () => {
    assert.match(roundTrip("@bob.livejournal.com hi", { casual }), /<user name="bob" site="livejournal.com">/);
    assert.doesNotMatch(roundTrip("@bob.nowhere hi", { casual }), /<user/);
});

test("format conversion preserves the full handle in a Bluesky mention", () => {
    const casual = { mentions: true, sites: ["bsky", "bsky.app", "bsky.social"] };
    assert.match(roundTrip("@dreamwidth.org.bsky", { casual }), /<user name="dreamwidth\.org" site="bsky">/);
    assert.match(roundTrip("@dreamwidth.org.bsky.app", { casual }), /<user name="dreamwidth\.org" site="bsky\.app">/);
    assert.match(roundTrip("@writer.bsky.social", { casual }), /<user name="writer" site="bsky\.social">/);
});

test("markdown conversion keeps line breaks and mentions but does not link URLs", () => {
    const out = roundTrip("a\nb http://example.com @carol", {
        casual: { links: false, mentions: true, sites: [] },
    });
    assert.match(out, /a<br>b http:\/\/example\.com <user name="carol">/);
});

test("raw HTML needs no conversion: newlines are only whitespace", () => {
    assert.doesNotMatch(roundTrip("<p>one\ntwo</p>"), /<br/);
});

test("flattening for casual HTML removes source newlines except in <pre>", () => {
    const html = "<p>a</p>\n\n<p>b</p>\n<pre>x\ny</pre>\n<table>\n<tr>\n</tr></table>";
    assert.equal(flattenNewlines(html), "<p>a</p> <p>b</p> <pre>x\ny</pre> <table> <tr> </tr></table>");
});

test("export for casual HTML writes plain paragraphs as lines of text", () => {
    // The casual cleaner turns each newline into <br />: a blank line between
    // paragraphs, a newline for a line break, and none beside other markup,
    // where it would add a stray break.
    const html =
        "<p>First.</p><p>Second, with a<br>break.</p><ul><li>item</li></ul><p>After.</p>" +
        '<p style="text-align: center;">Centered.</p><pre>keep\nme</pre>';
    const out = roundTrip(html, {}, { flatten: true });
    assert.equal(
        out,
        "First.\n\nSecond, with a\nbreak.<ul\n><li>item</li\n></ul>After." +
            '<p style="text-align: center;">Centered.</p><pre><code>keep\nme</code></pre>'
    );
    // Read back as casual HTML, the same lines come out.
    assert.match(roundTrip(out, { casual }), /First\.<br><br>Second, with a<br>break\./);
});

test("pasted poll and embed code is recognized as a block", () => {
    assert.ok(rawBlockFromText('  <poll name="x" id="poll1"><poll-question type="text"> q </poll-question></poll>\n'));
    assert.ok(rawBlockFromText('<iframe src="http://example.com/v"></iframe>'));
    assert.ok(rawBlockFromText('<embed src="http://example.com/v.swf">'));
    assert.equal(rawBlockFromText("just <poll> talk"), null);
    assert.equal(rawBlockFromText("<poll>never closed"), null);
});

test("a bare <embed> is accepted as pasted block markup, unchanged", () => {
    assert.equal(rawBlockFromText('<embed src="http://example.com/v.swf">'), '<embed src="http://example.com/v.swf">');
});

test("raw chunks come back exactly as they were, including embed-like text", () => {
    // The server accepts a bare <embed>, so nothing is rewritten on export;
    // text that merely mentions one inside a raw-text element stays literal.
    const chunks = [
        '<embed src="http://example.com/v.swf">',
        '<xmp>example <embed> tag</xmp>',
        '<iframe src="http://example.com/">fallback <embed> text</iframe>',
        '<script>var s = "<embed src=x>";</script>',
        '<embed title="a > b" src="x">',
    ];
    chunks.forEach((chunk) => {
        const out = roundTrip("<p>a</p>" + chunk + "<p>b</p>");
        assert.ok(out.includes(chunk), "kept: " + chunk + " in " + out);
    });
});

test("server-converted source for an unclosed iframe keeps its text through the editor", () => {
    // Fixture: LJ::CleanHTML::casual_to_explicit("before\nx <iframe src=\"http://e.com/\">after\nthe iframe")
    // omits the opener the cleaner discards and writes the recovered text as
    // ordinary text, so nothing in it can hide the rest of the entry.
    const fixture = "before<br />x after<br />the iframe";
    const out = roundTrip(fixture);
    assert.match(out, /after<br>the iframe/);
    assert.doesNotMatch(out, /iframe>/);
});

test("server-converted source for an unclosed script/style keeps its text through the editor", () => {
    // Fixture: LJ::CleanHTML::casual_to_explicit("before\n<script>tail\ntext") and the
    // same for <style>: the opener that was never closed is left out, so no
    // </script> can be added around the text when the editor saves it.
    const out = roundTrip("before<br />tail<br />text");
    assert.match(out, /tail<br>text/);
    assert.doesNotMatch(out, /script|style/);
});

test("blank lines and inline HTML blocks keep their lines in casual HTML", () => {
    const html =
        '<pre>code</pre><p><br></p><a href="https://example.com/">link</a>' +
        "<p><br></p><p>one</p><p>two</p><p><br></p><p>three</p>";
    assert.equal(
        roundTrip(html, {}, { flatten: true }),
        '<pre><code>code</code></pre>\n<a href="https://example.com/">link</a>\n\n\none\n\ntwo\n\n\nthree'
    );
});
