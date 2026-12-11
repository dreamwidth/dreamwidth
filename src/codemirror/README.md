# dw-codemirror

Dreamwidth's source-code editor, built on [CodeMirror 6](https://codemirror.net/).

| File | Purpose |
|---|---|
| `src/common.js` | What every editor here shares: undo, line wrapping, class-based highlighting, and text box keys (Enter inserts a newline, Tab moves focus) unless a language adds its own |
| `src/html.js` | HTML source, including Dreamwidth's own tags. Nothing completes, closes, indents or validates |
| `src/code.js` | What the S2 and CSS editors add: line numbers, indentation, completion on request, and standing in for a form's textarea |
| `src/s2.js` | S2 layers, with CSS or markup between triple quotes |
| `src/css.js` | Custom CSS and its completions |
| `src/index.js` | The `DWCodeMirror` global: `html(parent, options)`, `s2(textarea, options)`, `css(textarea, options)` and `createEditor(parent, options)` |
| `build.js` | Bundles `src/index.js` and writes the third-party licenses at the top |

Where it is used:

- **Entry forms**, for "Enable HTML syntax highlighting": `htdocs/js/pages/entry/syntax.js`
  loads the bundle when it is wanted, and the colors are set in
  `htdocs/scss/skins/_skin-colors.scss`.
- **S2 layer editor** (`views/customize/advanced/layeredit.tt`), whose completions are in
  `htdocs/js/s2edit/s2-hint.js`.
- **Custom CSS** (`views/widget/customizetheme.tt`).

The last two take their colors from `htdocs/stc/code-editor.css`.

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
The entry forms' browser behaviour is covered by `t/browser/entry-syntax.js`.
