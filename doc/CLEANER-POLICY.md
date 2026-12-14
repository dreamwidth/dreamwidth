# HTML and CSS cleaner policy

What users may put on the site, by surface. Use it to decide whether the HTML
and CSS cleaners should keep or strip something. These are goals: the current
cleaners do not enforce every one of them.

Give authors control over how their own content looks, and leave readers in
control of the page.

## Every surface

- Never permit user-supplied JavaScript, event handler attributes, or
  script-capable URLs or CSS.
- Keep embeds on the controlled, supported paths.
- Judge loading an external resource separately from formatting. A decorative
  declaration should not add a new way to load one.

## By surface

| Surface | Allow | Keep under site or reader control |
|---|---|---|
| Comments | Basic semantic formatting (emphasis, quotes, lists, code), links, and minimal text and highlight colors. Treat resources in anonymous comments more tightly. | Spacing and layout, including line height, margins and dimensions. Nothing may overlap, hide or take over other content or controls. |
| Entries | Typography, line height, richer layout, tables, and responsive media, all within the post, including in previews and on reading pages. | Surrounding entries, comments, navigation and controls stay intact and usable. |
| Journal styles | Broad page layout and CSS. | Account and moderation controls cannot be obstructed or impersonated. Reading, navigation and replying keep working, including with the keyboard and at high zoom. Readers can still fall back to a site style. |

## Reviewing a cleaner change

- Judge the actual effect by surface, property and value, including equivalent
  HTML attributes and CSS shorthands.
- Check what happens to the reader: neighboring content and controls, narrow
  widths, and reader settings such as zoom and text spacing.
- Say whether the change alters this policy or repairs its enforcement. Call out
  anything newly permitted.
- Remove a denied declaration whole, and preserve the formatting next to it.
- Check the final cleaned output, not only an intermediate step.

## Where cleaning happens today

- `LJ::CleanHTML` (Perl) cleans HTML. `clean_comment` uses a tag allowlist, a
  stricter `style` filter and positioning removal. `clean_event` (entries) and
  `clean_embed` allow more.
- `style` attributes and `<style>` blocks that `LJ::CleanHTML` keeps also go
  through `LJ::CSS::Cleaner` (Perl) when `css_cleaner` is enabled.
- S2 cleans journal style CSS and generated HTML through its own paths, using
  `LJ::CSS::Cleaner`, `CSS::Cleaner` and `HTMLCleaner`.
- A Rust CSS cleaner is being rolled out. For pages and `style` attributes its
  output is only compared, and Perl's is used; the CSS proxy (`/extcss`) can be
  answered by either. It does not have separate comment, entry and journal
  policies. See [src/README.md](../src/README.md).
