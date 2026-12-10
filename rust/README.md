# Rust services

A Cargo workspace for Dreamwidth services written in Rust. Each service is a
package under `services/`. Shared dependency versions, package metadata and
lints are set in `Cargo.toml` here. Shared code gets its own crate once a second
service needs it.

```sh
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
```

## css-cleaner (`dw-css-cleaner`)

A proof of concept: an extra, parser-based cleaning pass over external
stylesheets served by the CSS proxy (`/extcss`). It does not replace the Perl
cleaner, which still runs first, and it is not part of any production
deployment. It does not cover S2 styles or inline `style` attributes.

### Running it

```sh
cargo run --release -p dw-css-cleaner
```

It listens on `127.0.0.1:8190`; set `DW_CSS_CLEANER_BIND` (`host:port`) to change
that. It has no authentication, so only bind it where trusted callers alone can
reach it. It fetches nothing and needs no secrets.

Then point the site at it in `config-local.pl`:

```perl
$CSS_CLEANER_URL = "http://127.0.0.1:8190";
```

Restart the web server after changing this.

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
  `behavior`, `-moz-binding` or `expression()`. The Perl cleaner does that.

### Known limitations

These come from the pinned Lightning CSS and need an answer before this could
replace anything or be turned on for real stylesheets:

- When part of a block fails to parse, the valid declarations **before** it in
  the same block are lost too. This includes the old `*zoom: 1` hack:
  `p { color: green; *zoom: 1; margin: 0 }` keeps only `margin: 0`.
- The `dppx` resolution unit is written as `x`, which browsers older than about
  2018 (Safari: 2022) don't read. Only setting browser targets avoids this.

### How `/extcss` uses it

The CSS proxy fetches, resolves URLs, runs the Perl cleaner and the HTTPS
rewriting hook as before, then sends the result to the service. When the Perl
cleaner rejects a stylesheet, its explanatory comment is dropped by the service,
so the result is empty.

- Results are cached for the usual 5 minutes, keyed apart from Perl-only output
  and by the expected policy revision. If the service reports a different
  revision, its response is served but not cached.
- If the service can't be reached, takes more than 2 seconds, redirects, or
  answers with anything but a valid success, the proxy sends an empty stylesheet
  with `Cache-Control: no-store`, caches nothing, and logs a warning.

When the policy or the Lightning CSS pin changes, update `POLICY_REVISION` in
`services/css-cleaner/src/lib.rs` and `$DEFAULT_REVISION` in
`cgi-bin/DW/CSSCleaner.pm` together.
