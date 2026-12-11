# Rust services

A Cargo workspace for Dreamwidth services written in Rust. Each service has its
own directory under `src/`, alongside the Go image proxy in `proxy/`. The
workspace manifest lists its Rust crates and sets shared dependency versions,
package metadata and lints. Shared code gets its own crate once a second service
needs it. Run these checks from `src/`:

```sh
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
```

## css-cleaner (`dw-css-cleaner`)

A proof of concept: a parser-based alternative to the Perl cleaner, rolled out by
percentage so the two can be compared on real stylesheets. The CSS proxy
(`/extcss`) can be answered by either one. [Stylesheets cleaned in
pages](#stylesheets-cleaned-in-pages), including S2 styles, and [`style`
attributes](#style-attributes) are only compared, each also [as a
fragment](#fragment-comparisons). See
[Before Rust answers real users](#before-rust-answers-real-users) for the
remaining production work.

### Running it

From `src/`:

```sh
cargo run --release -p dw-css-cleaner
```

It listens on `127.0.0.1:8190`; set `DW_CSS_CLEANER_BIND` (`host:port`) to change
that. It has no authentication, so only bind it where trusted callers alone can
reach it. It needs no secrets. Only the [fetch route](#fetching-a-stylesheet)
makes outbound requests.

What it keeps is set by a [profiles file](#profiles). It reads
`css-cleaner/profiles.json` relative to the working directory; set
`DW_CSS_CLEANER_PROFILES` to use another file.

The site does not use it until a rollout is configured; see below.

### Container image

The [CSS cleaner build workflow](../.github/workflows/css-cleaner-build.yml)
tests and publishes a Linux x86-64 image to `ghcr.io/dreamwidth/dw-css-cleaner`
when its build inputs change on `main`. It tags the image with the Git commit
and records the digest-qualified image reference in the GitHub Actions summary.

GHCR creates new packages as private. After the first publish, set the package
visibility to **Public** so ECS can pull the image anonymously. This setting
applies to future tags as well. If the package stays private, configure
[ECS private registry authentication](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/private-auth.html)
using `repositoryCredentials` in the container definition.

Use the digest-qualified reference as the `image` in the ECS container
definition. The image listens on port `8190` for requests from the private
network. The [fetch route](#fetching-a-stylesheet) also needs DNS and outbound
HTTP and HTTPS from the container.

To build the same image locally, run from the repository root:

```sh
docker build -f etc/docker/css-cleaner/Dockerfile -t dw-css-cleaner .
```

The image keeps its copy of the shipped file at
`/etc/dw-css-cleaner/profiles.json` and sets `DW_CSS_CLEANER_PROFILES` to it. To
edit profiles on a running container, mount a directory holding your own file and
point the variable at it:

```sh
docker run -v /srv/css-profiles:/profiles:ro \
    -e DW_CSS_CLEANER_PROFILES=/profiles/profiles.json \
    -p 127.0.0.1:8190:8190 dw-css-cleaner
```

Mount the directory, not the file: a file mounted on its own does not show a
replacement made by renaming over it. The service runs as uid 65534, which must
be able to read the file and any replacement (mode 0644, for example).

### Protocol

- `POST /v1/css/stylesheet` takes a complete stylesheet as its body. Without
  an explicit profile, it uses `defaults.stylesheet`.
- `POST /v1/css/declarations` takes a declaration list as its body, such as a
  `style` attribute value. Without an explicit profile, it uses
  `defaults.declarations` or returns `400` if that default is absent. The
  response is raw CSS. Callers embedding it in HTML must escape it for that
  context.
- `POST /v1/css/fragment` takes any piece of CSS and [checks it without parsing
  it](#fragment-check). Without an explicit profile, it uses `defaults.fragment`
  or returns `400` if that default is absent.
- `POST /v1/css/stylesheet/fetch` takes the URL of a stylesheet, [fetches
  it](#fetching-a-stylesheet) and cleans it. It selects a profile as
  `/v1/css/stylesheet` does.
- `POST /v1/css/batch` takes [many small cleanings at once](#batch-route) so a
  page needs one request, not one for each.

The stylesheet and declaration routes accept UTF-8, remove a leading BOM and
replace malformed bytes. The caller decides how much CSS to send. On every route,
use `?profile=NAME` to select a profile explicitly. An unknown name returns
`404`. An empty or malformed name, multiple `profile` parameters, or a profile of
the wrong [kind](#profiles) for the route returns `400`.

Success on those two routes is `200`, `Content-Type: text/css; charset=utf-8` and
these headers. An empty body is a success: nothing was kept. Any other status is a
failure.

| Header | Value |
| --- | --- |
| `X-DW-CSS-Profile` | the profile used |
| `X-DW-CSS-Profile-Revision` | its revision |
| `X-DW-CSS-Policy-Revision` | the same revision, which the Perl client reads |

A revision is the engine revision, the profile name and a SHA-256 of the
profile's normalized rules. Reordering a file or editing another profile does not
change it. The engine revision covers the filtering code and the pinned parser,
or for a fragment profile only the fragment check.

### Batch route

`POST /v1/css/batch` is private to the Perl client and exists so a page costs one
request however many values it compares. Its body is JSON, `{"items": [...]}`,
and so is the `200` answer. Each request item is:

| Field | |
| --- | --- |
| `id` | a string, unique in the request. The answer is paired with the request by this alone |
| `kind` | `stylesheet`, `declarations` or `fragment`: the route it stands for |
| `profile` | optional string, as `?profile=` on that route; without it the route's own default |
| `body_base64` | the input bytes, in canonical padded standard base64 |
| `input` | fragments only, `bytes` (the default) or `characters`, as `?input=` |

Each answer item has the `id` and a `duration_seconds` for that item alone. A
success is `status` `200`, `body_base64`, `profile` and `revision`, the same ones
that route's headers give, and for a fragment `input`, `fragment_result` (`pass`
or `reject`) and, only for `reject`, a `reject_reason`. A failure is `status` `400`,
`404`, `422` or `500` and a short `error` code, as that route would have answered
the same input. The answer to an empty request is `200` with no items; a request
which is not this shape, or an item with a missing, repeated or non-string `id`, is
`400`. Any other fault is that item's failure and does not fail the rest. The
order of the answer's items is a convenience only. The existing routes are
unchanged.

The Perl client accepts an item only if its `id` was sent and answered once, its
status is as above, its base64 decodes and re-encodes to the same text, and the
revision, profile (the one asked for, if any) and fragment fields are valid for
its kind and the input mode it asked for. Anything else is a failure of that item
alone, which the comparison counts as `incomplete`; ids it did not send are
ignored. A request which fails as a whole, or whose answer is not a batch, fails
every item. **There is no retry as separate requests**, so deploy a service which
has this route before the `css` rollout sends anything to it.

### Fetching a stylesheet

A private route, like the others: it will fetch whatever public URL its caller
names. The site does not call it; `/extcss` still fetches in Perl.

The request body is JSON, whatever its `Content-Type`. Other fields are ignored.

```json
{ "url": "https://example.com/style.css", "timeout_ms": 2000, "max_bytes": 307200 }
```

| Field | Meaning |
| --- | --- |
| `url` (required) | an `http` or `https` URL with no username or password |
| `timeout_ms` | time for the whole fetch, redirects included; 2000 if absent |
| `max_bytes` | largest stylesheet to accept from the origin; 307200 (300 KiB) if absent |

Up to 7 redirects are followed. The profile is chosen before the fetch starts, so
a reload while waiting does not change it.

Relative URLs are resolved against the final URL, after redirects, and the result
is then cleaned exactly as if it had been posted to `/v1/css/stylesheet`.
Resolving reads CSS tokens and covers `url()`, and strings in `url()`, `src()`,
`image()` and `image-set()`; `type()` and `integrity()` strings are not URLs.
Only the relative URLs are rewritten. These are left as written: URLs with a
scheme, `#fragment` URLs (they refer to the document using the stylesheet, and
the profile's `allow_without_scheme` still applies), empty URLs, and the name in
`@namespace`. Resolving a URL does not fetch it.

Success is the stylesheet route's response with these headers too:

| Header | Value |
| --- | --- |
| `X-DW-CSS-Origin-URL` | the final URL, without a fragment |
| `X-DW-CSS-Origin-Status` | the origin's 2xx status |
| `X-DW-CSS-Origin-Pragma` | the origin's `Pragma`, if it sent one |

Nothing is cached. Without a fetched stylesheet the body is empty, and
`X-DW-CSS-Fetch-Error` says why:

| Status | `X-DW-CSS-Fetch-Error` |
| --- | --- |
| `400` | `invalid_request` (not the JSON above), `invalid_url`, `unsupported_scheme`, `credentials_in_url` |
| `502` | `address_not_allowed`, `resolve`, `transport` (including TLS), `status` (with `X-DW-CSS-Origin-Status`), `invalid_redirect`, `too_many_redirects`, `unsupported_encoding`, `body_too_large`; or `invalid_url`, `unsupported_scheme` or `credentials_in_url` for a redirect |
| `504` | `timeout` |

A bad or unknown profile gets the usual `400` or `404`, with no such header, and
nothing is fetched. The service's log gives the kind of failure, not the URL.

The fetch is `dw-fetch` (`fetch/`), not the proxy's Perl user agent, and differs
from it:

- HTTPS certificates are verified, against Mozilla's roots built into the binary.
- Only public addresses are connected to, and proxy settings in the environment
  are ignored. No cookies or caller headers are sent.
- A stylesheet over `max_bytes` is an error. Perl cleans what it had read.
- Relative URLs use the final URL, where Perl uses the one asked for, and
  `#fragment` URLs stay local.
- The caller chooses the timeout; `$LJ::CSS_FETCH_TIMEOUT` is not read.
- The Perl `css_cleaner_transform` hook (HTTPS and proxy URL rewriting) is not
  applied to the output.

### Fragment check

For CSS which need not be a stylesheet, such as an S2 property value or a color
template with placeholders. It does what the Perl cleaner does: accept the whole
input as written, or replace all of it with a comment saying why. It parses
nothing, rewrites no URLs and is not a complete safety policy. The site calls it
only to [compare](#fragment-comparisons); Perl's output is always used.
Perl's string and entity behavior provides a compatibility baseline for those
comparisons. The stylesheet and declaration routes use CSS parsing and UTF-8
decoding independently of that baseline.

Use `input=bytes` (the default) for a Perl byte string, or `input=characters`
for a Perl character string encoded as UTF-8. An unknown mode, multiple
`input` parameters, or invalid UTF-8 in character mode returns `400`.

Success is `200` and `Content-Type: application/octet-stream`, with the three
headers above and:

| Header | Value |
| --- | --- |
| `X-DW-CSS-Fragment-Input` | `bytes` or `characters`, the input mode the service used |
| `X-DW-CSS-Fragment-Result` | `pass` or `reject`. Only this says which; the body does not |
| `X-DW-CSS-Reject-Reason` | on `reject` only: `low_bytes`, `html_open_tag`, `html_close_tag`, `backslash_hex`, `import_rule`, `charset_rule`, `irregular_entity` or `scripting` |

On `pass` the response returns the original bytes. A BOM stays, as does
malformed UTF-8 in byte mode. On `reject` the response is the Perl cleaner's
diagnostic comment encoded as UTF-8, such as `/* suspect CSS: import rule */`.
Any other status is a failure.
Rechecking an existing diagnostic can return the same bytes with a Rust
`reject` verdict. Perl's rollout metrics classify identical input and output
as a pass.

A profile picks the Perl cleaner to match: `lj` is `LJ::CSS::Cleaner`, which
overlooks `comment-bake-cookie`, and `plain` is `CSS::Cleaner`. The shipped
default `fragment` is `lj`; `fragment-plain` is `plain`.

The [shared cases](css-cleaner/tests/fixtures/fragment.json) compare both
input modes against the Perl cleaners. They cover the switch to Unicode
rules when decoding a numeric entity above 255 in a byte string. The
character classes and case folds come from Perl 5.34 with Unicode 13.0.
Results can differ with other Unicode versions.

- Character mode requires Unicode scalar values. Perl can also hold
  surrogate code points and values above U+10FFFF.
- A numeric entity beyond Perl's supported range, or a wide character in
  the word parsed by Perl's `hex()`, returns `422`.
- The Perl cleaner's `rule_handler` option, which nothing uses, is not provided.

### Profiles

```json
{
    "schema": 1,
    "defaults": {
        "stylesheet": "extcss",
        "declarations": "style-attribute",
        "fragment": "fragment"
    },
    "profiles": {
        "extcss": {
            "at_rules": ["media", "supports"],
            "urls": { "schemes": ["http", "https"], "allow_without_scheme": true },
            "properties": { "exclude": ["position"] }
        },
        "style-attribute": {
            "at_rules": [],
            "urls": { "schemes": ["http", "https"], "allow_without_scheme": true },
            "properties": { "exclude": ["position"] }
        },
        "fragment": { "fragment": { "compat": "lj" } }
    }
}
```

A profile is one of two kinds: rules for the stylesheet and declaration routes
(`at_rules`, `urls`, `properties`), or a [fragment check](#fragment-check)
(`fragment` alone, with `compat` set to `lj` or `plain`).

`schema` is 1. `defaults.stylesheet` is required; `defaults.declarations` and
`defaults.fragment` are optional. Each names a profile in the file of the kind its
route uses. Profile names are unique lowercase
slugs (`[a-z0-9][a-z0-9-]*`). See
[`css-cleaner/profiles.json`](css-cleaner/profiles.json) for the shipped file.
Unknown fields are errors. If releases share a profile file, deploy binaries
that understand a new field before adding it to the file.

In a profile of rules:

- `at_rules` (required): the at-rules to keep, from `media`, `supports`,
  `container`, `layer`, `scope`, `starting-style`, `nest`, `keyframes`,
  `font-face`, `page`, `counter-style`, `font-palette-values`,
  `font-feature-values`, `property` and `namespace`. All other at-rules are
  removed, including `@import`. Declaration lists apply the profile's
  property and URL rules.
- `urls` (required): the `schemes` to keep, and whether to keep URLs with none
  (relative, protocol relative or fragment).
- `properties` (optional): `include` and `exclude` lists of property names.
  When present, each list must be an array.
  - Names are lowercase, without a vendor prefix, and must be ones the parser
    knows; they match any prefix of the property. `--*` means every custom
    property.
  - With `include`, a declaration is kept only if everything it sets is covered:
    `margin` covers its four sides, and `margin: 0` is kept when all four are
    listed. With `exclude`, a declaration which sets anything listed is removed:
    excluding `margin-top` also removes `margin`. `exclude` wins.
  - No `include` means no restriction; `"include": []` keeps no declarations.
  - The lists apply to declaration lists and to declarations in style rules,
    keyframes and pages. Descriptors use their own rules: the contents of
    `@font-face`, `@counter-style`, `@property` and the font value rules, and
    `size`, `marks`, `bleed` and `page-orientation` in `@page`.
  - Properties the parser does not know, such as `zoom`, cannot be listed: they
    are removed when there is an `include` list and kept otherwise. Shorthands are
    those the parser treats as such, and logical and physical properties (such as
    `margin-inline-start` and `margin-left`) are separate names.

The service rereads the file every second and loads it when its contents change.
It switches to the new profiles only if the whole file is valid; if it is invalid
or cannot be read, the last good profiles stay in use and the log says so once. At
startup there is nothing to fall back on, so a missing or invalid file stops the
service.

### Cleaning

- Invalid rules and declarations are skipped by parser error recovery.
- The cleaner checks literal URLs in declarations and recognized URL functions.
  It removes declarations with a literal URL the profile does not allow. For
  `@property`, `@font-feature-values` and `@font-palette-values`, it removes the
  whole rule. Values assembled through custom-property substitution are outside
  this check.
- No browser targets are set and nothing is prefixed. The printer is told to
  keep older forms of media ranges (`min-width`), media resolutions (`dppx`),
  colors with alpha (`rgba()`) and gradient stops. Image sets still use `x`.
- Output is reserialized, not minified. Comments are dropped (except `/*!` ones
  at the top) and some values are written differently.
- It does not look for script-capable properties or functions such as
  `behavior`, `-moz-binding` or `expression()`.

### Before Rust answers real users

The Rust cleaner is given the stylesheet itself, not the Perl cleaner's output,
so where it answers (`rust_primary_pct`), none of the Perl cleaner's checks
apply. These differences need a decision before that happens outside local
testing:

- The Perl cleaner rejects a whole stylesheet that mentions `expression`,
  `behavior`, `-moz-binding`, `javascript` and similar, hex escapes, HTML tags
  or control bytes. The Rust policy only removes at-rules and literal URL
  schemes, so these pass through.
- Values assembled through custom-property substitution are not checked.

Shadow calls (`rust_primary_pct` 0) serve only Perl output.

Roll the service out before the site: a service without
[`/v1/css/batch`](#batch-route) answers it with an error, which makes every
comparison made in a scope `incomplete`. Perl output is unchanged, but nothing is learned
until the service is newer.

### Rolling it out

In `config-local.pl`, then restart the web server (also after any change):

```perl
%SERVICE_ROLLOUT = (
    css => {
        enabled          => 1,
        rust_url         => "http://127.0.0.1:8190",
        rust_primary_pct => 0,
        shadow_pct       => 1,
        discrepancy_log  => "/var/log/dreamwidth-private/css.jsonl",
        # rust_revision  => "...",
        # profiles       => { css_event_style_attr => "entry-beta" },
    },
);
```

The `css` entry covers every CSS operation. A site with the older `extcss` entry
and no `css` entry keeps its proxy rollout as it was, and nothing else is
compared. Once there is a `css` entry, even one with `enabled => 0`, the `extcss`
entry is ignored.

Percentages run from 0 to 100. `rust_primary_pct` applies to `/extcss` only: it
picks which stylesheet URLs Rust answers; the choice is stable for a URL, and
raising the number only adds URLs. `shadow_pct` is the chance that one cleaning
(for `/extcss`, one cache miss) also runs the other cleaner, for comparison only.
It is the same number for every source. A cleaning outside `/extcss` has [two
comparisons](#fragment-comparisons), each chosen on its own.

| `rust_primary_pct` / `shadow_pct` | Effect |
| --- | --- |
| 0 / 0 (the default once enabled) | Perl only; the service is not called |
| 0 / 1 | Perl answers; 1% of its cache misses are compared |
| 0 / 100 | Perl answers; every cache miss is compared |
| 1, 10, ... / any | that share of URLs is answered by Rust |
| 100 / 1 | Rust answers; Perl checks 1% (the reverse comparison) |

Without `enabled`, only the Perl cleaner runs and no rollout metrics are sent. The mechanism is `DW::ServiceRollout`; the stylesheet-specific parts are in
`DW::CSSCleaner`.

`profiles` is optional. It maps an `operation` name from the three tables below to
a profile in the service's [profiles file](#profiles), which the service is then
asked for by name. A source without an entry gets the service's default for its
kind: `defaults.stylesheet`, `defaults.declarations` for `style` attributes and
`css_s2_attrib`, or `defaults.fragment` for the `_fragment` names (without that
default, those calls fail). The two `HTMLCleaner` `_fragment` names ask for
[`fragment-plain`](#fragment-comparisons) instead. A `_fragment` name takes a
fragment profile and has its own entry: the entry for the name without the suffix
does not apply to it.
`/extcss` ignores `profiles` and always gets the stylesheet default. The service
picks up a profile added to its file without a restart; pointing a source at it is
a config change on the site. A response which does not name the requested profile
counts as a failure, so the comparison is `incomplete`, never `exact`.

### Stylesheets cleaned in pages

Perl's output is always what is used here, whatever `rust_primary_pct` says. Each
compared call gives the service the same input the Perl cleaner was given (a
string of characters is encoded as UTF-8 for the service; bytes are sent as they
are), then runs `css_cleaner_transform` on the service's output only where the
caller runs it on Perl's. [Color templates](#color-templates) are the exception:
both sides are filled in first. Each operation here also gets a [fragment
comparison](#fragment-comparisons) of the input as the Perl cleaner got it.

| `operation` | Input | URL rewriting |
| --- | --- | --- |
| `css_s2_custom_css` | the S2 `custom_css` property when a style context is built | yes |
| `css_s2_property` | any other S2 property with `string_mode = "css"`, when a style context is built | yes |
| `css_s2_color_template` | the S2 `custom_colors_template` property, [filled in](#color-templates), when a style context is built | yes |
| `css_s2_final_buffer` | everything an S2 style printed between `start_css()` and `end_css()` | yes |
| `css_htmlcleaner_style` | the contents of a `<style>` element in S2 output printed through `HTMLCleaner` | no |
| `css_html_style` | the contents of a `<style>` element `LJ::CleanHTML` keeps, when `css_cleaner` is enabled | yes |

- `css_s2_final_buffer` input can contain property values the Perl cleaner has
  already processed, such as `custom_css`, so it compares one cleaning pass.
  The first cleaning of a scalar `custom_css` compares what the user wrote.
  Final buffer records say `input_may_include_perl_cleaned_css`.
- `css_htmlcleaner_style` is the plain `CSS::Cleaner`. Its input can include the
  `<!-- -->` marker S2 uses to flush the parser; both cleaners see it.
- `css_html_style` is only reached where `<style>` is not removed first. Entry,
  comment and bio cleaning remove it; embed content, icon comments and
  descriptions, and mood theme descriptions do not.
- A `css_s2_property` value need not be a stylesheet: it can be a color, a
  selector, a declaration list or any other piece of one, from a property a
  layout made up. Perl cleans it as it would a stylesheet, so it is compared as
  one. The service drops what does not parse as a stylesheet, so a difference
  here says nothing about the cleaners until the record shows what the value was.
- Lists and maps are compared element by element, each with its own sampling.
  S2 can reuse those values across contexts, so these records say
  `input_may_include_perl_cleaned_css`. The same flag is set on later passes
  when multiple layers declare the same CSS property in one context.
  The property's name is in neither metrics nor records.
- Absent and empty values are not compared.

#### Color templates

`custom_colors_template` is CSS with `%%foreground%%`, `%%background%%` and
`%%new%%` placeholders. Perl cleans the template when the style context is built,
and core2's `FriendsPage::print_stylesheets` later fills in the result once for
each entry on a reading page which uses custom colors. The page gets that cleaned,
unfilled template as before.

For a sampled call, the comparison fills in made-up values, replacing every
occurrence of each placeholder in the order core2 does, including those in
strings, comments, names and URLs:

| Placeholder | Value |
| --- | --- |
| `%%foreground%%` | `#111111` |
| `%%background%%` | `#eeeeee` |
| `%%new%%` | `.journal-example` |

- Perl's side is its cleaned template, filled in.
- The service is given the template as written, filled in (never Perl's output),
  and `css_cleaner_transform` runs on what it returns. Perl's side had the hook
  before filling in, so a URL containing a placeholder can differ for that reason
  alone.
- The record says `expanded_template` and has the template (`input_base64`), the
  values (`expansion`) and the filled in template (`prepared_base64`).
- No reading page, username or friend color is involved. A template is compared
  whenever a context is built with one, whether or not custom colors are on.

This shows how the service handles the CSS a template becomes. The setup-time
cleaner needs to return a template with its placeholders intact, which the
[fragment comparison](#fragment-comparisons) covers.

### `style` attributes

These are every place the Perl cleaner cleans a declaration list. As with
stylesheets in pages, Perl's output is always what is used, and each is also
[compared as a fragment](#fragment-comparisons). The service is given the string
the Perl cleaner was given, which is not always what the user wrote:

| `operation` | Perl cleaner | Input |
| --- | --- | --- |
| `css_event_style_attr` | `LJ::CSS::Cleaner` | `style` attributes in `LJ::CleanHTML::clean_event`: entries, and FAQs and whatever else uses it |
| `css_comment_style_attr` | `LJ::CSS::Cleaner` | `style` attributes in `clean_comment` |
| `css_html_style_attr` | `LJ::CSS::Cleaner` | `style` attributes in any other `LJ::CleanHTML` call that cleans CSS, such as embed content |
| `css_htmlcleaner_style_attr` | `CSS::Cleaner` | `style` attributes in S2 output printed through `HTMLCleaner` |
| `css_s2_attrib` | `LJ::CSS::Cleaner` | an S2 `css-attrib` property, as written, when a style context is built |

- For the three `LJ::CleanHTML` sources, the value has already had its HTML
  entities decoded and tabs, newlines and NULs removed. With `cleancss` (entries,
  comments, embeds) backslashes are gone too, along with whatever the options in
  use strip, such as positioning in comments or `url()` in anonymous ones. An
  attribute the caller drops altogether is not compared, and nothing is when
  `css_cleaner` is disabled.
- `HTMLCleaner` input can already have been through a cleaner, for example a
  value a style took from a `css-attrib` property.
- A `css-attrib` value with braces is refused before the cleaner, so it is not
  compared. No shipped style declares a `css-attrib` property.
- Inputs are compared as the bytes Perl holds, which are not always valid UTF-8:
  in an entry or comment held as bytes, `LJ::CleanHTML` decodes an entity such as
  `&#233;` to a single Latin-1 byte. The declaration route replaces it, so it
  shows as a difference there.
- Comparison is of the two cleaners' output, before the caller escapes it into
  HTML or applies its own later checks. `css_cleaner_transform` runs on neither.
- Absent and empty values are not compared.

### Fragment comparisons

The Perl cleaners treat whatever they are given, stylesheets and `style`
attributes included, as a piece of CSS: it is accepted as written or replaced. So
besides the comparisons above, every cleaning outside `/extcss` is compared with
the [fragment check](#fragment-check), which does the same, under its own name:

| `operation` | Input, as the Perl cleaner got it | Profile | URL rewriting |
| --- | --- | --- | --- |
| `css_s2_custom_css_fragment` | the `custom_css` property | default | yes |
| `css_s2_color_template_fragment` | the `custom_colors_template` property, placeholders and all | default | yes |
| `css_s2_property_fragment` | any other `css` property value, or each element of a list or map | default | yes |
| `css_s2_attrib_fragment` | a `css-attrib` property value without braces | default | no |
| `css_s2_final_buffer_fragment` | what an S2 style printed between `start_css()` and `end_css()` | default | yes |
| `css_html_style_fragment` | a `<style>` element `LJ::CleanHTML` keeps | default | yes |
| `css_htmlcleaner_style_fragment` | a `<style>` element printed through `HTMLCleaner` | `fragment-plain` | no |
| `css_event_style_attr_fragment` | a `style` attribute in `clean_event` | default | no |
| `css_comment_style_attr_fragment` | a `style` attribute in `clean_comment` | default | no |
| `css_html_style_attr_fragment` | a `style` attribute in another `LJ::CleanHTML` call | default | no |
| `css_htmlcleaner_style_attr_fragment` | a `style` attribute printed through `HTMLCleaner` | `fragment-plain` | no |

- The profile matches the Perl cleaner the caller uses. For `LJ::CSS::Cleaner`
  none is named, so the service uses `defaults.fragment`, which is `fragment`
  (`lj`) as shipped. For `CSS::Cleaner`, which `HTMLCleaner` uses, the site asks
  for `fragment-plain` (`plain` as shipped) by name. A `profiles` entry for a
  `_fragment` name replaces either choice. With a profiles file of your own, keep
  an `lj` default and a `fragment-plain` profile, or map these names to your
  profiles; asking for a profile the file lacks makes the comparison `incomplete`.
- Both comparisons describe one run of the Perl cleaner: it runs once, and both
  count its result and time. Each is sampled on its own at `shadow_pct`. A failure
  of one does not affect the other.
- The service gets the bytes Perl was given with the matching input mode.
  The caller encodes a character string to UTF-8 for transport and checks
  that the service echoes the mode. `css_cleaner_transform` runs on each
  cleaner's output where the caller already uses it.
- Only the bytes are compared. The verdict in `X-DW-CSS-Fragment-Result` and
  Perl's `perl_result` are labels, not a test of equivalence: rechecking an
  existing diagnostic can give identical bytes which the service calls `reject`
  and Perl's metrics call `pass`.
- A fragment record marks `input_was_characters` as `1` for a Perl
  character string or `0` for bytes. [Known exceptions](#fragment-check)
  include differences across Unicode versions. Where the Perl cleaner
  dies, there is no result to compare.
- Records say `input_may_include_perl_cleaned_css` in the same cases as the other
  comparison of the same cleaning.

### Time added to pages

There is no queue or cache: a comparison runs inside the page request or
background job that did the cleaning. It adds one request to the service for each
[scope](#scopes) that has anything sampled (not one for each cleaning), limited to
2 seconds for the whole request, so an unresponsive service costs that much each
time. If results differ and a log is set it also adds a run of `diff` and a write
for each. The Perl cleaner runs once either way.

#### Scopes

Cleanings inside a scope are collected and compared when it ends, by one
`POST /v1/css/batch` for all of them. Each sampled comparison is an item: the
stylesheet or declaration comparison and the fragment comparison of one cleaning
are separate items. A scope with nothing sampled, one which was left by an
exception and one which was started with a process timer pending send nothing.
A scope inside another one adds its cleanings to the outer batch only after it
finishes successfully. It uses the outer scope's timer decision. The scopes are:

- `LJ::S2::s2_run`, which renders S2 pages and stylesheets under S2's alarm. It
  makes the request after rendering and cleaning finish and the alarm is gone,
  still within the page request. That includes the final stylesheet buffer and
  HTML parser flush, and every `LJ::CleanHTML::clean` and `HTMLCleaner` call the
  style makes. Only sampled inputs and outputs are kept until then, one copy for
  both comparisons of a cleaning. A failed render sends no comparisons or metrics.
- `LJ::S2::escape_all_props`, which cleans a style context's `css` and
  `css-attrib` properties when it is built: one request for all of them. It has
  no time limit of its own, so it is a scope of its own, apart from `s2_run`.
- `LJ::CleanHTML::clean`, when it was not called inside either: one request for
  every `<style>` element and `style` attribute it cleaned.

Anywhere else a cleaning is compared by itself, as it happens, by one request to
the route for its kind, exactly as before; `HTMLCleaner` used without S2 and
direct callers of `escape_prop_value` are such places. If a process timer is
pending, which includes a worker's time limit for a job and S2 code run outside
`s2_run` such as `prop_init()`, that cleaning is not compared or counted: only the
Perl cleaner runs.

Each batch has one 2-second request deadline. The number and size of sampled
items still affect transfer and processing time. A connection failure, timeout,
status other than `200`, or invalid batch envelope marks every item
`incomplete`. An item-level failure marks only that item `incomplete`.
The Perl output and the page are never affected, and nothing
the comparison does reaches the caller: not an exception, nor a change to `$@`,
`$!` or `$?`.

`style` attributes multiply the size of a request, not their number. Each one
cleaned is a separate cleaning with its own sampling: an entry with ten styled
elements is ten, a page of entries or comments is the sum of theirs, and the
`style` attributes a style prints through `HTMLCleaner` are cleaned again on every
page view. Comparisons which are not sampled only add metrics. Each scope sends
its sampled comparisons together, so start `shadow_pct` low.

One request can compare several times. A journal page with custom CSS compares
`custom_css` when the style context is built (one request) and the final buffer
when it is printed (another), each twice; its stylesheet
(`/res/.../stylesheet`), when not answered `304`, does both again; a reading page
with custom colors prints another buffer; and each `<style>` element a cleaner
keeps is one more cleaning. An element `LJ::CleanHTML` keeps which S2 then prints
through `HTMLCleaner` is compared by both. Code outside web requests that cleans
HTML or builds a style context is included, unless it has a timer pending.
Nothing remembers an earlier result, so the same CSS is compared again each time
it is cleaned.

### What happens on a proxy request

1. The proxy picks the primary for the URL and looks in that cleaner's cache.
   A hit is served without fetching or cleaning anything.
2. On a miss it fetches the stylesheet once and resolves relative `url()`s
   against its address (in `DW::Controller::CSSProxy`). The shared resolver
   removes URL quotes, so punctuation in an originally quoted URL can change
   how Rust parses the prepared CSS. The log retains both versions of the input.
3. The primary cleaner, and the other one if sampled, each get those same bytes.
   Each output separately gets the `css_cleaner_transform` hook (HTTPS and
   proxy URL rewriting). Neither sees the other's output.
4. Only the primary's output is served and cached, for the usual 5 minutes. Perl
   output keeps its usual cache key; Rust output has its own, which includes the
   expected policy revision. A response with another revision is served but not
   cached.

The proxy names no profile, so it gets the default. After an edit to that
profile, what is already cached is served until it expires; from then on the new
revision does not match the expected one, so the new output is served and not
cached. Set `rust_revision` to the new value (from the service's log or headers)
to cache it again.

Both calls happen inside the user's request, one after the other, so a compared
request takes as long as both. A call to the service is limited to 2 seconds.

When Rust is the primary and the service can't be reached, takes too long,
redirects or answers with anything but a valid success, the proxy sends an empty
stylesheet with `Cache-Control: no-store`, caches nothing and logs a warning;
there is no fallback to Perl. A failing shadow call changes nothing about the
response.

### Comparing

A result is `exact` when both bodies are the same bytes and, for `/extcss`, would
be decoded the same way: Perl output is sent without a charset and Rust output as
UTF-8, which only matters for non-ASCII content. Stylesheets in pages have no
response of their own, so only their bytes are compared. A result is `incomplete`
when either cleaner failed, and `different` otherwise. The prefixes callers add
around cleaned CSS (`/* Cleaned CSS: */` and the like) are not compared.

**Expect most non-empty stylesheets to be `different`.** The Perl cleaner
returns its input untouched (or a comment explaining a rejection), while the
service reserializes. No equivalence rules exist yet; they should follow from
the differences actually logged, and must not parse the Perl output with the
Rust cleaner's parser. A `style` attribute is `exact` only if it is already
written the way the service writes it: a trailing semicolon or an unquoted
`url()` is a difference. [Fragment comparisons](#fragment-comparisons) are not
reserialized, so a difference there is one to look at.

### Metrics

Through `DW::Stats`, all tagged `operation` and `primary`. The durations are
DogStatsD distributions, in seconds.

| `dw.service_rollout.` | Counts or measures | Other tags |
| --- | --- | --- |
| `opportunity` | `/extcss` requests that reached the rollout's cache lookup | |
| `cache_hit` | of those, answered from cache | |
| `call` | cleaner calls | `role`, `implementation`, `result`, and the classification below |
| `call_duration_seconds` | one cleaner call, with its URL rewriting | `role`, `implementation`, `result` |
| `compare` | comparisons | `result` (exact, different, incomplete) and both cleaners' classification |
| `record` | discrepancy log writes | `result` (written, error) |
| `request_duration_seconds` | the whole request in the proxy; elsewhere, one cleaning with any comparison | `mode` (paired, unpaired), `outcome` (cache_hit, success, error, origin_error) |

A scope's request is counted on its own, not tagged by `operation`:

| `dw.css_cleaner.batch.` | Counts or measures | Tags |
| --- | --- | --- |
| `call` | requests to the batch route | `status` |
| `duration_seconds` | the whole exchange, as the client saw it, as a distribution | `status` |
| `items` | the number of items sent, as a distribution | `status` |

`status` is `ok` (a valid batch with every item usable), `partial` (a valid batch
with at least one unusable item), `timeout`, `transport_error` (no usable
connection or an aborted response), `http_error` (a status other than `200`) or
`invalid_response` (not JSON, not the shape of a batch, or the wrong type or
length). The comparisons the items stand for are still counted under
`dw.service_rollout.` as before, each service call (`role:shadow`) with the
`duration_seconds` the service reported for that item, or the time of the request
if it failed.

Classification: `perl_result` (pass, reject, error), `perl_reject_reason`
(import_rule, charset_rule, scripting, backslash_hex, html_open_tag,
html_close_tag, irregular_entity, low_bytes, other), `rust_result` (nonempty,
empty, error; for fragment comparisons pass, reject, error), for fragment
rejections `rust_reject_reason` (the same reasons, without other), and
`rust_revision` (expected, unexpected). The last is only given for the default
stylesheet profile: not for `style` attributes, fragments or a source with a
`profiles` entry. `operation` is `extcss` or one of the names in the three tables
above, never a name from a style. Metrics carry no URLs, CSS or profile names.
The two comparisons of a cleaning each count its one Perl call, so Perl calls and
time summed across operations include it twice.

### Discrepancy log

Every comparison that is not `exact` appends one JSON object per line to
`<discrepancy_log>.<pid>`, one file per process, created mode 0600. It holds
users' stylesheets, `style` attributes, S2 property values and URLs, including CSS
from entries, comments and pages that are not public, so put it in a directory only the user
running the site can read; the directory is not created for you, and nothing
rotates or expires the files. A failed write is logged and counted and does not
affect the response. Because most non-empty stylesheets differ, expect nearly
every compared stylesheet or declaration list to run `diff` and add a record
holding the input, both outputs and their diff.

Each record has the bytes given to the cleaners, each cleaner's status, output,
profile, revision and time, and a unified diff. Records other than `extcss` ones
say their `kind` (`stylesheet`, `declarations` or `fragment`) and, when a profile
was asked for by name, the `requested_profile`. A fragment record also says
`input_was_characters` (`1` if Perl held the input as characters, else `0`), and
its `rust.tags` have the service's verdict and any reason. An `extcss` record also has the
source URL, the origin's status, `Content-Type`, `Pragma` and `Client-Aborted`
(set when the proxy's fetch limit cut the body short), the fetched bytes, and each
output's content type and encoding. Records from pages say nothing about where the
stylesheet came from. [Color template](#color-templates) records have extra
fields. Fields ending `_base64` are exact bytes; the other text is
for reading. To replay a record, post its decoded `prepared_base64` to
`/v1/css/declarations` for a declaration record, `/v1/css/fragment` for a
fragment one, or `/v1/css/stylesheet` for a stylesheet or `extcss` record. Set
`input=characters` for a fragment record with `input_was_characters` set to `1`.
On any route, add a `profile=NAME` query parameter if the record has a
`requested_profile`. For example, to
replay the first record if it is a stylesheet without a requested profile:

```sh
sed -n 1p css.jsonl.1234 | jq -r .prepared_base64 | base64 -d |
    curl -i --data-binary @- http://127.0.0.1:8190/v1/css/stylesheet
```

The response body shows the service's output before the URL rewriting hook.
Compare `X-DW-CSS-Profile-Revision` with the record's `rust.revision` to see
whether the same revision handled both requests.

When the filtering code, the Lightning CSS pin or the
[patch to it](vendor/lightningcss/DREAMWIDTH.md) changes, update
`ENGINE_REVISION` in `css-cleaner/src/profile.rs`. After that, or a change to the
shipped default profile, update `SHIPPED_DEFAULT_REVISION` in
`css-cleaner/tests/profiles.rs` and `$DEFAULT_REVISION` in
`../cgi-bin/DW/CSSCleaner.pm` together.

When the fragment check changes, or `CSS::Cleaner` or `LJ::CSS::Cleaner` does,
change the other to match and update `FRAGMENT_ENGINE_REVISION` in
`css-cleaner/src/fragment.rs`.
