# dw-codemirror

Dreamwidth's source-code editor, built on [CodeMirror 6](https://codemirror.net/).

| File | Purpose |
|---|---|
| `src/common.js` | What every editor here shares: it behaves like a text box (Enter inserts a newline, Tab moves focus, nothing auto-closes, indents or validates), with undo, line wrapping and class-based highlighting |
| `src/html.js` | HTML source, including Dreamwidth's own tags |
| `src/index.js` | The `DWCodeMirror` global: `html(parent, options)` and `createEditor(parent, options)` |
| `build.js` | Bundles `src/index.js` and writes the third-party licenses at the top |

Today only the entry forms use it, for "Enable HTML syntax highlighting":
`htdocs/js/pages/entry/syntax.js` loads the bundle when it is wanted, and the
colors are set in `htdocs/scss/skins/_skin-colors.scss`. (The Custom CSS and S2
layer editors still use the CodeMirror 5 copy in `htdocs/js/vendor/codemirror/`.)

## Building and testing

The built bundle is **checked in** at `htdocs/js/vendor/dw-codemirror.js` so the
site build needs no Node toolchain. After changing anything under `src/`, or a
version in `package.json`, rebuild and commit the bundle:

```bash
cd src/codemirror
npm ci
npm run build
npm test
```

Requires Node 18+. `npm test` fails if the checked-in bundle isn't what the
sources and `package-lock.json` build.

`npm run build` runs `build.js`: esbuild bundles `src/index.js` into an IIFE
(`--target=es2018`), and the build script asks esbuild which packages ended up
with code in the output, including indirect dependencies, and copies each one's
license file word for word into a comment at the top. It stops if a package has
no license file. esbuild itself is a build tool and not part of the output.

The bundle is unminified for reviewability; `bin/build-static.sh --compress`
minifies it for production along with all other JS, keeping the license comment.
Browser behaviour is covered by `t/browser/entry-syntax.js`.
