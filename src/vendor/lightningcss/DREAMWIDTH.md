# Lightning CSS, patched

A copy of the [Lightning CSS](https://github.com/parcel-bundler/lightningcss)
crate with local compatibility fixes, used by `dw-css-cleaner` through the
`[patch.crates-io]` entry in [`src/Cargo.toml`](../../Cargo.toml). It is
third-party code under the Mozilla Public License 2.0 ([`LICENSE`](LICENSE)).

## Where it came from

- Crate: `lightningcss` 1.0.0-alpha.72 from crates.io
- SHA-256 of the `.crate` file:
  `d31b760f96e8fdfe1d0c295e4bf76c503d6f15d2d470d53bd8cd1f7aa8c7d934`
- Upstream commit recorded in the package:
  `c6a0c3cebf3395635e61075d2c81a96a710d4910`

Copied from the package: `Cargo.toml`, `LICENSE` and all of `src/`, which is what
building it needs. Everything else in the package (tests, benches, examples, the
Node and CLI wrappers and the website) is left out, so some targets `Cargo.toml`
names are not here. Apart from the changes below the copied files are as
published; don't reformat them.

## Changes

When an item in a style rule's block failed to parse, the release also dropped
the valid declarations before it in that block. For example,
`.entry { margin: 12px; *zoom: 1; color: red }` lost `margin`. The errors are
still collected and reported as before.

```diff
--- a/src/parser.rs
+++ b/src/parser.rs
@@ -494,8 +494,6 @@
         Ok(()) => {}
         Err((e, _)) => {
           if parse_declarations {
-            iter.parser.declarations.clear();
-            iter.parser.important_declarations.clear();
             errors.push(e);
           } else {
             if iter.parser.options.error_recovery {
```

`NestedRuleParser` also passes the stylesheet's parser options to
`KeyframeListParser` in `src/rules/keyframes.rs`. This lets keyframe declarations
use the existing recovery behavior in `DeclarationBlock::parse`, so one
malformed declaration can be skipped without discarding the keyframe.

In `src/media_query.rs`, media features use `dppx` when no browser targets
are set. Waterfox Classic ignores `x` in this context. The shared resolution
printer still writes `x` in `image-set()`, where older Safari expects it.

## Changing it

Bump `dw.N` in `ENGINE_REVISION` whenever the copy changes, as described in
[`src/README.md`](../../README.md). To move to a release which no longer needs
the change, delete this directory, the `exclude` and `[patch.crates-io]` entries
in `src/Cargo.toml`, the `COPY src/vendor/` line in
`etc/docker/css-cleaner/Dockerfile` and `src/vendor/**` in the build workflow.
