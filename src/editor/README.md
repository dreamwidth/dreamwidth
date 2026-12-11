# dw-editor

The Dreamwidth rich text editor: a small, dependency-light WYSIWYG editor for
the entry and comment forms, built directly on [ProseMirror](https://prosemirror.net/)
(no framework, no wrapper library).

It edits a document that serializes to plain HTML plus Dreamwidth's special
tags (`<cut>`, `<user name=...>`), which is submitted through the normal
`#entry-body` textarea under the `rte1` markup format (see `DW::Formats`).
The server-side HTML cleaner remains the only sanitizer of record — the
editor's output is untrusted input like any other.

## Layout

| File | Purpose |
|---|---|
| `src/schema.js` | Document schema, including DW-specific nodes (`cut`, `user`, `html_block`), tables (`prosemirror-tables`), the `text_style` mark (color, highlight, size), and the generic pieces that carry unmodeled markup (`extra` attributes, `html_textblock`, `html_container`, `html_mark`, `html_inline`) |
| `src/serialize.js` | HTML import/export: `<user>` tag balancing, the import pre-pass that preserves unknown markup, casual-HTML/Markdown conversion, raw-HTML block capture |
| `src/paste.js` | Entries: pasted poll/embed markup becomes an HTML block. Comments: paste, drop and clipboard handling; `insertRawBlock` |
| `src/pastefilter.js` | Cuts pasted or dropped content down to what a comment can hold |
| `src/nodeviews.js` | In-editor rendering for cut tags, user mentions, and HTML blocks |
| `src/mentions.js` | `@username` autocomplete (circle-scoped; see `/__rpc_general?mode=list_circle`) |
| `src/menu.js` | Toolbar |
| `src/commands.js` | Toolbar commands: alignment, indent, text color/highlight/size, table insertion |
| `src/style.js` | Reading and editing inline `style` attributes declaration by declaration |
| `src/dialogs.js` | Link/image/user/table insertion dialogs (native `<dialog>`) |
| `src/link.js` | Finding, changing and removing links already in the document |
| `src/linkstep.js` | The editing step that changes many link marks at once |
| `src/image.js` | Making and editing images, and the width/height fields of the image dialogs |
| `src/imageresize.js` | The corner handle for drag-resizing the selected image |
| `src/inputrules.js` | Markdown-style typing shortcuts (`**bold**`, `# heading`, `- list`, ...) |
| `src/keymap.js` | Keyboard shortcuts |
| `src/index.js` | Public API: `DWEditor.mount/unmount/isActive/getHTML/flush/isDirty/insertImage/imageSizeFields/insertHTMLBlock/focus/setProfile/reset/appendQuote` |

The page-side glue that swaps the editor in and out based on the format
`<select>` lives in `htdocs/js/pages/entry/editor.js`; the editor styles live
in `htdocs/scss/components/dw-editor.scss` (compiled to
`htdocs/stc/css/components/dw-editor.css` by `bin/build-static.sh`).

## Comments

`mount(..., { profile })` takes `entry` (the default), `comment` or `anon`:

- `comment`: no poll or embed buttons, the cut button makes a collapsible
  section (`<details>`) rather than a cut tag, and indent never uses margins
  (the comment cleaner strips them).
- `anon`: also no color, size, alignment or table controls, and images are
  shown as their address and never loaded.

`allowedTags` is the comment cleaner's list, used on pasted and dropped content
only (not on text put into an HTML block, which is source); an existing comment
is imported the same way an entry is. `setProfile` changes
profile without touching the document or undo history, for when the poster
picks a different identity.

`htdocs/js/pages/comment/editor.js` is the glue for quick reply and the reply
page. It downloads the editor only once rich text is wanted; its settings come
from `DW::RichText::comment_config`.

All parsing and serialization happens in inert documents: an `<img>` built in
the page is fetched even if it is never shown.

## Existing entries are never rewritten behind your back

Opening an entry must not drop markup the editor has no button for. On import
a pre-pass rewrites the parsed HTML so that `<span style>`, `<font>`,
`<center>`, `<div>`, `<a name>`, `class`/`style`/`id` attributes and the like
become generic nodes/marks (or literal HTML blocks for polls, embeds and
elements with no model at all), and export puts them back. A table becomes an
editable table when the table nodes can hold it exactly (a rectangular grid in
one `<tbody>`, no caption or column groups, cells of all text, all blocks, or
lines of text among simple blocks); any other table stays a literal block. A `<span>` styled with only color,
background color and font size becomes the editable text-style mark when that
doesn't change its nesting; text alignment and indent are `text-align` and
`margin-left` in a block's `style`, edited in place. User tags inside
literal blocks are restored to the spelling they had. The round-trip tests in
`test/` pin this down: add a case there whenever you teach the editor a new kind
of markup.

A `<details>` that starts with a `<summary>` of running text, followed by all
running text or all blocks, is an editable collapsible section; any other stays
a literal block.

Old editors also left lists inside `<span>`s that set a font size, around cut
tags and one inside another. Where such a span holds blocks or another size span,
the size is moved inward on import: each run of text gets one span with the size
it is shown at, except that a list takes the size on its own element. Only
absolute sizes (`medium`, `12px`, ...) are moved, and not past a block that has
no editable form or sets a relative size. Nothing is moved in a top-level element
with images other than username icons, so opening one doesn't fetch them.

A `<font>`, `<b>`, `<i>` or `<span>` of inherited text styles around blocks has
that formatting moved: onto a single block's own `style`, where the block's own
declarations still win (lines beside it keep a copy of the wrapper), or for
several blocks onto one `<div>` around them, so it isn't repeated per block. It
stays literal around headings, `<pre>`, tables, a block with a relative size of
its own, or images, and where such a `<div>` would break a line or couldn't be
opened as rich text (lines among the blocks, below the top level).

A top-level `<div>` or `<center>` mixing lines of text with simple blocks (lists,
rules, quotes, paragraphs, plain `<div>`s) and cuts opens as rich text, as does a
table cell mixing the same (without cuts). Each run of loose text is a "bare"
paragraph that is saved without its `<p>`. Editing the text with the toolbar keeps
it that way; if something else is put beside it (an image, say), its lines are
saved as paragraphs so that it still opens as rich text.

One that doesn't fit stays literal, including one with images, with styles beyond
the toolbar's own formatting, hidden (by attribute, style or one of the site's
hiding classes) or not editable, or with two cuts and no line break between them,
so opening one loads and hides nothing. A `<div>` of only blocks and cuts is an
ordinary container either way, applying its attributes and showing its images, and
its cut's lines are saved as paragraphs.

The editor applies only a mixed wrapper's formatting styles and `dir` to it, taking
its alignment from an old `align` or `dir="rtl"` attribute where the style sets none;
its class and other attributes are saved unchanged but not applied.

In entries, an HTML block with text in it shows a read-only preview built from new
elements (no URL, style or handler is copied, so nothing loads or runs), with its
source under Edit HTML. "Convert to rich text" re-imports the block's source,
flattening tables and wrappers the editor can't model; text, links and images are
kept, and embeds, forms and scripts stay HTML blocks. It is one step to undo.

An entry opened and saved without edits is stored byte-for-byte as it was; the
textarea is only rewritten once the document changes (or a format conversion
makes the old text meaningless).

## Format conversion

`mount(..., { fromFormat })` and `unmount(..., { toFormat })` make the
conversions between rich text and the plain formats explicit:

- Casual HTML becomes explicit markup on the way in: newlines become `<br>`, bare URLs
  become links, and `@name` mentions become user tags, matching what the server
  would have rendered. Markdown gets the line breaks and mentions; its other
  syntax can't be converted client-side (the page asks first).
- The retired `rte0` format (which the cleaner treats as casual HTML) never
  reaches the editor unconverted: the server rewrites it with
  `LJ::CleanHTML::casual_to_explicit`, which shares the cleaner's own text rules.
- Leaving for casual HTML strips the cosmetic newlines the serializer adds, so
  the server's auto-line-breaking doesn't double them. Raw HTML and Markdown
  read the explicit HTML as it is.

## Tests

```bash
cd src/editor
npm ci
npm test        # node --test, with jsdom standing in for the browser
```

## Building

The built bundle is **checked in** at `htdocs/js/vendor/dw-editor.js` so the
site build needs no Node toolchain. After changing anything under `src/`,
rebuild and commit the bundle:

```bash
cd src/editor
npm ci
npm run build
```

Requires Node 18+. The bundle is unminified for reviewability;
`bin/build-static.sh --compress` minifies it for production along with all
other JS.
