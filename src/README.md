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
attributes](#style-attributes) are only compared. See
[Before Rust answers real users](#before-rust-answers-real-users) for the
remaining production work.

### Following a cleaning request

Start in [DW::CSSCleaner](../cgi-bin/DW/CSSCleaner.pm) for decisions about
sampling, batching, comparing results and recording discrepancies.
[DW::CSSCleaner::Client](../cgi-bin/DW/CSSCleaner/Client.pm) sends the request
and validates the reply. It has no say in which result reaches the page.

In Rust, [main.rs](css-cleaner/src/main.rs) registers the routes.
[service.rs](css-cleaner/src/service.rs) selects profiles, dispatches cleaning
and optional comparison, and maps failures to HTTP status codes.
[batch.rs](css-cleaner/src/batch.rs) handles item IDs and per-item failures.
[fetch.rs](css-cleaner/src/fetch.rs) fetches a stylesheet and arranges for
relative URLs to be resolved before cleaning.

For the cleaning policy, start with the two entry points in
[lib.rs](css-cleaner/src/lib.rs). They parse and print CSS.
[filter.rs](css-cleaner/src/filter.rs) walks rules and declarations against
the selected profile. [urls.rs](css-cleaner/src/urls.rs) checks functions
and URL tokens in the serialized values. [compare.rs](css-cleaner/src/compare.rs)
checks the finished result against an independent reprint for shadow comparisons.
It never changes the cleaned CSS. Its [structure check](css-cleaner/src/compare/structure.rs)
tracks rules and declarations, while the [token walk](css-cleaner/src/compare/tokens.rs)
applies [spelling rules](css-cleaner/src/compare/spellings.rs) in the contexts
where they are valid.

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
- `POST /v1/css/stylesheet/fetch` takes the URL of a stylesheet, [fetches
  it](#fetching-a-stylesheet) and cleans it. It selects a profile as
  `/v1/css/stylesheet` does.
- `POST /v1/css/batch` takes [many small cleanings at once](#batch-route) so a
  cleaning scope needs one request for all its comparisons.

The stylesheet and declaration routes accept UTF-8, remove a leading BOM and
replace malformed bytes. The caller decides how much CSS to send. Select a
profile with `?profile=NAME` on the single-item routes, including fetch.
An unknown name returns `404`. An empty or malformed name, or multiple
`profile` parameters, returns `400`. In a batch, set `profile` on each item
that needs a named profile.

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
change it. The engine revision covers the filtering code and the pinned parser.

### Batch route

`POST /v1/css/batch` is private to the Perl client. Each cleaning scope sends
all its sampled comparisons in one batch. Both the request and the `200`
response are JSON objects of the form `{"items": [...]}`. Each request item has
these fields.

| Field | |
| --- | --- |
| `id` | a string, unique in the request. The answer is paired with the request by this alone |
| `kind` | `stylesheet` or `declarations`: the route it stands for |
| `profile` | optional string, as `?profile=` on that route; without it the route's own default |
| `body_base64` | the input bytes, in canonical padded standard base64 |
| `compare` | optional boolean. When true, compare the unfiltered print of the input with the cleaned CSS |

CSS is passed as bytes, which are not always valid UTF-8, and a JSON string can
only hold text, so inputs and outputs travel as base64.

Each answer item has the `id` and a `duration_seconds` for that item alone. A
success is `status` `200`, `body_base64`, `profile` and `revision`, the same ones
that route's headers give. A failure is `status` `400`,
`404`, `422` or `500` and a short `error` code, as that route would have answered
the same input. The answer to an empty request is `200` with no items; a request
which is not this shape, or an item with a missing, repeated or non-string `id`, is
`400`. Any other fault is that item's failure and does not fail the rest. The
order of the answer's items is a convenience only.

With `compare: true`, a successful answer includes `comparison`. A `different`
answer also includes `normalized_base64`, the unfiltered print for the diff.
On the individual stylesheet and declaration routes, `X-DW-CSS-Compare: 1`
requests the result in `X-DW-CSS-Comparison`. The body and profile are unchanged.
Older services omit these fields and the client keeps its byte comparison.

The Perl client accepts an item only if its `id` was sent and answered once, its
status is as above, its base64 decodes and re-encodes to the same text, and the
revision and profile (the one asked for, if any) are valid. Anything else is a failure of that item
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

### Profiles

```json
{
    "schema": 1,
    "defaults": { "stylesheet": "extcss", "declarations": "style-attribute" },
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
        }
    }
}
```

`schema` is 1. `defaults.stylesheet` is required and `defaults.declarations`
is optional. Both name profiles in the file. Profile names are unique lowercase
slugs (`[a-z0-9][a-z0-9-]*`). See
[`css-cleaner/profiles.json`](css-cleaner/profiles.json) for the shipped file.
Unknown fields are errors. If releases share a profile file, deploy binaries
that understand a new field before adding it to the file.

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

- Before parsing, both routes remove ordinary declarations with no value, such as
  `background:;`, `color: !important` or one holding only a comment. Lightning CSS
  would otherwise print some of them with one (`background: none`), overriding
  what a browser would have kept. Custom properties (`--x:;` is a value) and
  descriptors are not touched, and nothing is removed from a rule's selector.
- The workspace pins the [upstream Lightning CSS fix](https://github.com/parcel-bundler/lightningcss/pull/1374)
  so valid declarations on either side of a malformed item in a style rule
  survive parsing and go through the usual filters. An invalid declaration
  in a keyframe can still cause the parser to discard the entire step.
- The cleaner checks literal URLs in declarations and recognized URL functions.
  It removes declarations with a literal URL the profile does not allow. For
  `@property`, `@font-feature-values` and `@font-palette-values`, it removes the
  whole rule. Values assembled through custom-property substitution are outside
  this check.
- No browser targets are set and nothing is prefixed. The printer keeps older
  forms of media ranges (`min-width`), colors with alpha (`rgba()`) and gradient
  stops. It can print `dppx` resolution media queries with `x`, which Waterfox
  Classic ignores. Image sets also use `x`.
- Output is reserialized, not minified. Comments are dropped (except `/*!` ones
  at the top) and some values are written differently.
- Every profile drops declarations named `behavior`, `-ms-behavior` or
  `-moz-binding`. The value check rejects the `expression()` function wherever
  it checks URLs, with the same scope of removal. These checks use decoded CSS
  names and ignore ASCII case. Ordinary text and names such as
  `scroll-behavior` remain available.
- After printing a stylesheet, Rust escapes the slash in HTML `style` end tags,
  including those in strings and preserved comments. This can change the tokens
  of a bare custom property. Declaration lists are CSS for a caller to escape
  when writing an HTML attribute.

### Before Rust answers real users

With `rust_primary_pct` at zero, Perl supplies every response. Shadow agreement
measures compatibility. Both cleaners can agree on a result that violates the
[site policy](../doc/CLEANER-POLICY.md).

#### What replaces the Perl checks

- Perl can reject the entire input. Rust removes a denied declaration or rule
  and keeps its neighbors. It drops imports and charset directives, reads
  UTF-8 with replacement, and applies the profile to literal URL schemes.
  The shipped profiles allow HTTP, HTTPS and references without a scheme.
- CSS parsing handles escapes, whitespace and comments. Rust does not reject
  every hex escape, control byte or piece of HTML-looking text. It does not
  repeat Perl's numeric entity decoding or reject leftover entity syntax.
  The HTML parser handles entities in attributes. Stylesheet text and external
  CSS have different parsing rules.
- Rust checks specific properties and functions. It does not strip slashes or
  search reduced text for scripting words like `eval`, `cookie`, `window` or
  `parent`. It needs no exception for `comment-bake-cookie`. The checks above
  do not cover every historical browser extension.
- The separate HTML attribute checks remain. The word checks in
  `LJ::CleanHTML` depend on `cleancss`. Neither those checks nor the attribute
  checks in `HTMLCleaner` cover stylesheets. When Rust answers `/extcss`, the
  Perl cleaner never filters that answer. The same would apply to an inline
  stylesheet if Rust supplied it.

#### Conditions for serving Rust output

1. For each surface, verify the final embedded result after URL rewriting and
   HTML escaping. The Perl URL hook edits text after cleaning. Check it
   separately, including any markup and URLs it can introduce. Decide how to
   constrain resources whose targets depend on variable substitution.
   S2 checks braces in `css-attrib` but stores the result for the layout to
   print. HTML attribute escaping at that point remains unverified.
2. Keep entry, comment and anonymous restrictions in place. The shipped CSS
   profiles alone do not enforce them. Check containment, resource loading,
   and access to controls on journal and site pages at narrow widths and zoom.
3. Keep the Perl setup pass for S2 templates and arbitrary CSS fragments until
   they have a defined cleaning context. Layouts can print them outside the
   final stylesheet buffer.
4. Inline calls only compare today. Before serving their results, define and
   test failure handling for individual items, whole batches and S2 deadlines.
   Never substitute raw input on failure. A failed Rust-primary `/extcss`
   request already returns empty, uncacheable CSS.

Run the [Rust policy tests](css-cleaner/tests/policy.rs) directly. The
[HTML XSS suite](../t/cleaner-xss.t) can pass without reaching a CSS cleaner
because earlier filters handle its cases. Verify actual calls through each
surface and check decoded attributes as well as the service response.

Deploy the service first. The fixed checks above require `css-7`. A revision
mismatch still serves a Rust-primary response on a cache miss and skips caching
it. Update any `rust_revision` override to match the service.

A service without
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
It is the same number for every source.

| `rust_primary_pct` / `shadow_pct` | Effect |
| --- | --- |
| 0 / 0 (the default once enabled) | Perl only; the service is not called |
| 0 / 1 | Perl answers; 1% of its cache misses are compared |
| 0 / 100 | Perl answers; every cache miss is compared |
| 1, 10, ... / any | that share of URLs is answered by Rust |
| 100 / 1 | Rust answers; Perl checks 1% (the reverse comparison) |

Without `enabled`, only the Perl cleaner runs and no rollout metrics are sent. The mechanism is `DW::ServiceRollout`; the stylesheet-specific parts are in
`DW::CSSCleaner`.

`profiles` is optional. It maps an `operation` name from the two tables below to
a profile in the service's [profiles file](#profiles), which the service is then
asked for by name. A source without an entry gets the service's default for its
kind: `defaults.stylesheet`, or `defaults.declarations` for `style` attributes and
`css_s2_attrib`. `/extcss` ignores `profiles` and always gets the stylesheet
default. The service picks up a profile added to its file without a restart;
pointing a source at it is a config change on the site. A response which does not
name the requested profile counts as a failure, so the comparison is
`incomplete`, never `exact`.

### Stylesheets cleaned in pages

Perl's output is always what is used here, whatever `rust_primary_pct` says. Each
compared call gives the service the same input the Perl cleaner was given (a
string of characters is encoded as UTF-8 for the service; bytes are sent as they
are), then runs `css_cleaner_transform` on the service's output only where the
caller runs it on Perl's.

| `operation` | Input | URL rewriting |
| --- | --- | --- |
| `css_s2_custom_css` | the S2 `custom_css` property when a style context is built | yes |
| `css_s2_final_buffer` | everything an S2 style printed between `start_css()` and `end_css()` | yes |
| `css_htmlcleaner_style` | the contents of a `<style>` element in S2 output printed through `HTMLCleaner` | no |
| `css_html_style` | the contents of a `<style>` element `LJ::CleanHTML` keeps, when `css_cleaner` is enabled | yes |

- `css_s2_final_buffer` input can contain property values the Perl cleaner has
  already processed, such as `custom_css`, so it compares one cleaning pass.
  The first cleaning of `custom_css` compares what the user wrote. Final buffer
  records say `input_may_include_perl_cleaned_css`, as do later passes when
  multiple layers declare the same property in one context.
- `css_htmlcleaner_style` is the plain `CSS::Cleaner`. Its input can include the
  `<!-- -->` marker S2 uses to flush the parser; both cleaners see it.
- `css_html_style` is only reached where `<style>` is not removed first. Entry,
  comment and bio cleaning remove it; embed content, icon comments and
  descriptions, and mood theme descriptions do not.
- Absent and empty values are not compared.

#### Other S2 properties

Other properties with `string_mode = "css"`, including `custom_colors_template`,
need not be whole stylesheets: they can be a color, a selector, a declaration or
a template with placeholders. Perl cleans them and runs `css_cleaner_transform`
when the style context is built, and nothing is compared then.

What a style prints between `start_css()` and `end_css()`, such as core2's custom
colors on a reading page, is compared as part of `css_s2_final_buffer`. That is
the stylesheet after Perl's earlier cleaning: a value Perl rejected is there only
as the comment which replaced it, so the comparison cannot show what the service
would have made of the original. If a style prints the value into a `style`
attribute or `<style>` element handled by `HTMLCleaner`, that CSS can be sampled
at that stage.

### `style` attributes

These are every place the Perl cleaner cleans a declaration list. As with
stylesheets in pages, Perl's output is always what is used. The service is given
the string the Perl cleaner was given, which is not always what the user wrote:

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
- For UTF-8 HTML supplied as bytes, `LJ::CleanHTML` reads the original style
  attribute in UTF-8 mode when it contains non-ASCII text and the tag has
  character references. This keeps literal text and decoded references in the
  same encoding. Invalid source bytes still follow the original parser path.
- Comparison is of the two cleaners' output, before the caller escapes it into
  HTML or applies its own later checks. `css_cleaner_transform` runs on neither.
- Absent and empty values are not compared.

### Time added to pages

There is no queue or cache: a comparison runs inside the page request or
background job that did the cleaning. It adds one request to the service for each
[scope](#scopes) that has anything sampled (not one for each cleaning), limited to
2 seconds for the whole request, so an unresponsive service costs that much each
time. If results differ and a log is set it also adds a run of `diff` and a write
for each. The Perl cleaner runs once either way.

#### Scopes

Cleanings inside a scope are collected and compared when it ends, by one
`POST /v1/css/batch` for all of them. Each sampled cleaning is one item. A scope with nothing sampled, one which was left by an
exception and one which was started with a process timer pending send nothing.
A scope inside another one adds its cleanings to the outer batch only after it
finishes successfully. It uses the outer scope's timer decision. The scopes are:

- `LJ::S2::s2_run`, which renders S2 pages and stylesheets under S2's alarm. It
  makes the request after rendering and cleaning finish and the alarm is gone,
  still within the page request. That includes the final stylesheet buffer and
  HTML parser flush, and every `LJ::CleanHTML::clean` and `HTMLCleaner` call the
  style makes. Only sampled inputs and outputs are kept until then. A failed render sends no comparisons or metrics.
- `LJ::S2::escape_all_props`, which cleans a style context's `css` and
  `css-attrib` properties when it is built: one request for the ones it compares.
  It has no time limit of its own, so it is a scope of its own, apart from
  `s2_run`.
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
when it is printed (another); its stylesheet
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
response of their own, so only their bytes matter. A failure of either cleaner
is `incomplete`. The prefixes callers add around cleaned CSS are excluded.

For a sampled call where Perl passed through the original bytes, the service
can print those bytes with Lightning CSS using the same printer settings and
no policy filters. It compares that print to the actual Rust answer. There is
no second request. When Rust serves `/extcss`, comparisons stay byte-based so the
extra parse cannot use up the serving deadline. Perl ignores the service comparison
if it rejected the input or the encoding differs. For shadow calls, Perl can also
recognize a reprint across the URL hook. Both cleaners must start with the same
ordered URL targets and end with the same ordered targets, and the hook must
leave everything outside those calls unchanged. URL-like text in a string or
comment and ambiguous escapes keep the discrepancy visible.

- `equivalent` means the unfiltered print matches, including changes such as
  shorter colors, different quoting and omitted trailing semicolons.
- `uncomparable` means the service could not safely make that print. It requires
  valid UTF-8 without a leading BOM or literal NUL and disables error recovery.
  As in cleaning, ordinary declarations with no value are removed before the
  print; custom properties and descriptors are not. An independent token check
  compares rule boundaries, selectors, ordered property names (including
  duplicates), priorities, and values the parser treats as token streams. Within
  a block, the print moves `!important` declarations after normal ones, so order
  is only compared between declarations of the same priority. Comments before a
  rule are ignored; a comment inside a selector or query is not. Except for
  custom properties, a value which is empty but for comments, and was not
  removed, is refused.
  - In selectors, `@media` queries and those values, the check allows the same
    string written with other quotes or escapes, `url(a)` for `url("a")`, and
    whitespace which separates nothing.
  - In selectors, outside brackets and parentheses, `::before`, `::after`,
    `::first-line` and `::first-letter` may be printed with one colon, or the
    reverse. `*:before` and `*:after`, with one colon or two, may lose the `*`
    when it starts a member of the selector list. The check also recognizes
    `:nth-child(1)` as `:first-child` and quotes around an identifier used as
    an attribute selector value.
  - In those values it also allows hex colors, color names and opaque integer
    `rgb()` to be respelled, only in color properties and their `var()` and
    gradient arguments. The `rule` shorthand, `-webkit-text-fill-color` and
    `-webkit-text-stroke-color` count as color properties.
  - For top-level numbers in opaque property values, leading and trailing
    zeros may change (`0.50s` and `.5s`). Sign and unit must match. A dimension
    such as `12.0pt` can print as `12pt`, but unitless `1.0` stays distinct
    from `1`. Exponents and numbers inside functions stay as written.
  - In `@font-face`, plain ASCII names in `font-family` and `local()` may gain
    or lose quotes unless they are generic families or contain CSS-wide
    keywords or `default`. Known `format()` keywords may be quoted. Each
    `unicode-range` must have the same bounds in the same order.
  - Custom properties keep their whitespace and comments. A string may be
    written with other quotes or escapes. Outside any function or block:
    - `url(a)` may become `url("a")` when the target has no spaces, escapes,
      parentheses, quotes or control characters, and there is no modifier;
    - a 3 or 6 digit hex color may change case or length, but not become a
      name or gain alpha;
    - `rgba()` with three integers and a decimal alpha, separated by commas,
      may change the spaces around the commas and the zeros of the alpha;
    - in relative `rgb(from …)`, a decimal opacity after the slash may
      change only by redundant zeros.

    Nothing else in them may change. `scrollbar-color` allows the same
    `rgba()` respelling.
  - The check handles style rules, `@media`, `@font-face` (at the top level or
    in `@media`, with descriptors held to the same test and no `!important`) and
    `<!--` and `-->` between top-level rules. Other at-rules and changes the
    check cannot account for, such as other respelled numbers or translucent
    colors in token streams, remain visible for investigation.
- `different` includes policy removals, any other mismatch with a trusted print
  and byte differences where the service comparison is unavailable or ignored.

Each Perl cleaning gets one comparison, with the parser based cleaner. The service
does not reproduce the Perl cleaners' checks on a stylesheet's text, some of
which depend on how the words are spelled or how Perl holds the string. For
example, Perl rejects `.medieval { color: maroon }` because it contains `eval`,
and rejects `.parenté` as `parent` when it holds it as UTF-8 bytes but accepts it
as characters. Neither is about the rules, declarations and URLs a profile
chooses between, so they are not behavior for the service to copy.

### Metrics

Through `DW::Stats`, all tagged `operation` and `primary`. The durations are
DogStatsD distributions, in seconds.

| `dw.service_rollout.` | Counts or measures | Other tags |
| --- | --- | --- |
| `opportunity` | `/extcss` requests that reached the rollout's cache lookup | |
| `cache_hit` | of those, answered from cache | |
| `call` | cleaner calls | `role`, `implementation`, `result`, and the classification below |
| `call_duration_seconds` | one cleaner call, with its URL rewriting | `role`, `implementation`, `result` |
| `compare` | comparisons | `result` (exact, equivalent, different, uncomparable, incomplete) and both cleaners' classification |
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
empty, error) and `rust_revision` (expected, unexpected). The last is only given
for the default stylesheet profile: not for `style` attributes or a source with a
`profiles` entry. `operation` is `extcss` or one of the names in the two tables
above, never a name from a style. Metrics carry no URLs, CSS or profile names.

### Discrepancy log

Every comparison except `exact` and `equivalent` appends one JSON object per line to
`<discrepancy_log>.<pid>`, one file per process, created mode 0600. It holds
users' stylesheets, `style` attributes, S2 property values and URLs, including CSS
from entries, comments and pages that are not public, so put it in a directory only the user
running the site can read; the directory is not created for you, and nothing
rotates or expires the files. A failed write is logged and counted and does not
affect the response. The original `delta` compares the two outputs as before. When a
batch item includes the unfiltered print, `normalized_delta` compares that
print to the Rust output as well.

Each record has the bytes given to the cleaners, each cleaner's status, output,
profile, revision and time, and a unified diff. Records other than `extcss` ones
say their `kind` (`stylesheet` or `declarations`) and, when a profile was asked
for by name, the `requested_profile`. An `extcss` record also has the source URL,
the origin's status, `Content-Type`, `Pragma` and `Client-Aborted` (set when the
proxy's fetch limit cut the body short), the fetched bytes, and each output's
content type and encoding. Records from pages say nothing about where the
stylesheet came from. Fields ending `_base64` are exact bytes; the other text is
for reading. To replay a record, post its decoded `prepared_base64` to
`/v1/css/declarations` for a declaration record, or `/v1/css/stylesheet` for a
stylesheet or `extcss` record, adding a `profile=NAME` query parameter if the
record has a `requested_profile`. For example, to replay the first record if it
is a stylesheet without a requested profile:

```sh
sed -n 1p css.jsonl.1234 | jq -r .prepared_base64 | base64 -d |
    curl -i --data-binary @- http://127.0.0.1:8190/v1/css/stylesheet
```

The response body shows the service's output before the URL rewriting hook.
Compare `X-DW-CSS-Profile-Revision` with the record's `rust.revision` to see
whether the same revision handled both requests.

When the filtering code or the Lightning CSS pin changes, update
`ENGINE_REVISION` in `css-cleaner/src/profile.rs`. After that, or a change to the
shipped default profile, update `SHIPPED_DEFAULT_REVISION` in
`css-cleaner/tests/profiles.rs` and `$DEFAULT_REVISION` in
`../cgi-bin/DW/CSSCleaner.pm` together.
