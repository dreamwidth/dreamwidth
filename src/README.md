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

A proof of concept: a parser-based alternative to the Perl cleaner for external
stylesheets served by the CSS proxy (`/extcss`), rolled out by percentage so the
two can be compared on real stylesheets. It is not part of any production
deployment, and it is not ready to answer real users (see
[Before Rust answers real users](#before-rust-answers-real-users)). It does not
cover S2 styles or inline `style` attributes.

### Running it

```sh
cargo run --release -p dw-css-cleaner
```

It listens on `127.0.0.1:8190`; set `DW_CSS_CLEANER_BIND` (`host:port`) to change
that. It has no authentication, so only bind it where trusted callers alone can
reach it. It fetches nothing and needs no secrets.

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
network.

To build the same image locally, run from the repository root:

```sh
docker build -f etc/docker/css-cleaner/Dockerfile -t dw-css-cleaner .
```

### Protocol

`POST /v1/css/stylesheet`, with the stylesheet as the body. Input is read as
UTF-8; a leading BOM is dropped and malformed bytes are replaced. There is no
body size limit here: the CSS proxy caps what it fetches.

Success is `200`, `Content-Type: text/css; charset=utf-8` and an
`X-DW-CSS-Policy-Revision` header. An empty body is a success: nothing was kept.
Any other status is a failure.

### Policy

- Invalid rules and declarations are skipped by parser error recovery.
- Kept at-rules: `@media`, `@supports`, `@container`, `@layer`, `@scope`,
  `@starting-style`, `@keyframes`, `@font-face`, `@font-feature-values`,
  `@font-palette-values`, `@counter-style`, `@property`, `@page`, `@namespace`
  and `@nest`. All other at-rules are removed, including `@import`.
- The cleaner checks literal URLs in declarations and recognized URL functions.
  It removes declarations with a literal scheme other than `http` or `https`.
  For `@property`, `@font-feature-values` and `@font-palette-values`, it removes
  the whole rule. Values assembled through custom-property substitution are
  outside this check.
- No browser targets are set and nothing is prefixed. The printer is told to
  keep the older forms of media ranges (`min-width`), colors with alpha
  (`rgba()`) and gradient stops, since it otherwise writes newer syntax.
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

### Known limitations

These come from the pinned Lightning CSS and need an answer before this could
replace anything or be turned on for real stylesheets:

- When part of a block fails to parse, the valid declarations **before** it in
  the same block are lost too. This includes the old `*zoom: 1` hack:
  `p { color: green; *zoom: 1; margin: 0 }` keeps only `margin: 0`.
- The `dppx` resolution unit is written as `x`, which browsers older than about
  2018 (Safari: 2022) don't read. Only setting browser targets avoids this.

### Rolling it out

In `config-local.pl`, then restart the web server (also after any change):

```perl
%SERVICE_ROLLOUT = (
    extcss => {
        enabled          => 1,
        rust_url         => "http://127.0.0.1:8190",
        rust_primary_pct => 0,
        shadow_pct       => 1,
        discrepancy_log  => "/var/log/dreamwidth-private/extcss.jsonl",
        # rust_revision  => "...",
    },
);
```

Percentages run from 0 to 100. `rust_primary_pct` picks which stylesheet URLs
Rust answers; the choice is stable for a URL, and raising the number only adds
URLs. `shadow_pct` is the chance that a cache miss also runs the other cleaner,
for comparison only.

| `rust_primary_pct` / `shadow_pct` | Effect |
| --- | --- |
| 0 / 0 (the default once enabled) | Perl only; the service is not called |
| 0 / 1 | Perl answers; 1% of its cache misses are compared |
| 0 / 100 | Perl answers; every cache miss is compared |
| 1, 10, ... / any | that share of URLs is answered by Rust |
| 100 / 1 | Rust answers; Perl checks 1% (the reverse comparison) |

Without `enabled`, the proxy uses only the Perl cleaner and sends no rollout
metrics. The mechanism is `DW::ServiceRollout`; the stylesheet-specific parts are in
`DW::CSSCleaner`.

### What happens on a request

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

Both calls happen inside the user's request, one after the other, so a compared
request takes as long as both. A call to the service is limited to 2 seconds.

When Rust is the primary and the service can't be reached, takes too long,
redirects or answers with anything but a valid success, the proxy sends an empty
stylesheet with `Cache-Control: no-store`, caches nothing and logs a warning;
there is no fallback to Perl. A failing shadow call changes nothing about the
response.

### Comparing

A result is `exact` when both bodies are the same bytes and would be decoded the
same way: Perl output is sent without a charset and Rust output as UTF-8, which
only matters for non-ASCII content. It is `incomplete` when either cleaner
failed, and `different` otherwise.

**Expect most non-empty stylesheets to be `different`.** The Perl cleaner
returns its input untouched (or a comment explaining a rejection), while the
service reserializes. No equivalence rules exist yet; they should follow from
the differences actually logged, and must not parse the Perl output with the
Rust cleaner's parser.

### Metrics

Through `DW::Stats`, all tagged `operation` and `primary`. The durations are
DogStatsD distributions, in seconds.

| `dw.service_rollout.` | Counts or measures | Other tags |
| --- | --- | --- |
| `opportunity` | requests that reached the rollout's cache lookup | |
| `cache_hit` | of those, answered from cache | |
| `call` | cleaner calls | `role`, `implementation`, `result`, and the classification below |
| `call_duration_seconds` | one cleaner call, with its URL rewriting | `role`, `implementation`, `result` |
| `compare` | comparisons | `result` (exact, different, incomplete) and both cleaners' classification |
| `record` | discrepancy log writes | `result` (written, error) |
| `request_duration_seconds` | the whole request in the proxy | `mode` (paired, unpaired), `outcome` (cache_hit, success, error, origin_error) |

Classification: `perl_result` (pass, reject, error), `perl_reject_reason`
(import_rule, charset_rule, scripting, backslash_hex, html_open_tag,
html_close_tag, irregular_entity, low_bytes, other), `rust_result` (nonempty,
empty, error) and `rust_revision` (expected, unexpected). Metrics carry no URLs
or CSS.

### Discrepancy log

Every comparison that is not `exact` appends one JSON object per line to
`<discrepancy_log>.<pid>`, one file per web process, created mode 0600. It holds
users' stylesheets and URLs, so put it in a directory only the web user can
read; the directory is not created for you, and nothing rotates or expires the
files. A failed write is logged and counted and does not affect the response.

Each record has the source URL, the origin's status, `Content-Type`, `Pragma`
and `Client-Aborted` (set when the proxy's fetch limit cut the body short), the
fetched bytes and the bytes given to the cleaners, each cleaner's status,
output, content type, encoding, revision and time, and a unified diff. Fields
ending `_base64` are exact bytes; the other text is for reading. To run the
service again on one record, without fetching:

```sh
sed -n 1p extcss.jsonl.1234 | jq -r .prepared_base64 | base64 -d |
    curl --data-binary @- http://127.0.0.1:8190/v1/css/stylesheet
```

That shows the service's output before the URL rewriting hook.

When the policy or the Lightning CSS pin changes, update `POLICY_REVISION` in
`css-cleaner/src/lib.rs` and `$DEFAULT_REVISION` in
`../cgi-bin/DW/CSSCleaner.pm` together.
