# Browser support and front-end guidance

Dreamwidth should feel like a site from the early 2000s: simple, fast and predictable. Many people use it because
it doesn't behave like modern social media. Some read it in older browsers on purpose, and some are sensitive to
motion and to pages that change under them. This page sets which browsers we support and how to write front-end
code that keeps working in them.

## Principles

- **Simple layout.** Normal document flow, with flexbox or grid where a layout needs them.
- **Simple CSS.** Plain rules a volunteer can read and change. Prefer a few shared classes to one-off styles.
- **Little JavaScript.** Use scripts to improve a page, not to build it. Keep pages usable without them where you
  reasonably can.
- **Speed.** Ship less: no large libraries for small jobs, no web fonts a skin doesn't need, and give images their
  dimensions.
- **Accessibility.** We aim for [WCAG 2.2](https://www.w3.org/TR/WCAG22/) level AA. If a change can't meet it within
  the other constraints on this page, say in the pull request exactly which success criteria fail and why, and get a
  maintainer's sign-off before it merges.
- **Bad connections.** The site has to stay usable on slow, flaky connections:
  - The page's own HTML should be readable as soon as it arrives, without waiting for scripts, fonts or other files.
  - A script or request that times out or fails mustn't leave the page stuck. The plain links and forms should
    still work.
  - A failed request shouldn't cost people their work. They should be able to try again without starting over.
- **Stillness.**
  - No decorative animation, and nothing that moves or appears on a timer.
  - Content shouldn't shift after the page loads. Reserve space for images and anything inserted later.
  - If something must move, put the animation inside `@media (prefers-reduced-motion: no-preference)`. Browsers too
    old to know that query then don't animate at all.

## Supported browsers

| Tier | Browsers | What we promise |
|---|---|---|
| **Full** | Chrome and Edge 109+, Firefox 115+, Safari 15.6+ (including iOS) | Everything works and looks as designed |
| **Works** | Older engines back to about 2017: Waterfox Classic, Pale Moon, Basilisk and SeaMonkey (Firefox 52–56 Gecko); Safari 12–14 on older iPhones, iPads and Macs; Chromium-based browsers from Chrome 60 | Every feature works. Pages may look different: spacing, focus rings and similar details can be lost |
| **Readable** | Anything older, including Internet Explorer 11 | Content can be read; nothing else is guaranteed |

The **Full** cutoffs are the newest versions that groups who can't upgrade are stuck on:

- Chrome 109 is the last release for Windows 7 and 8.
- Firefox 115 is the extended-support release those machines, and older Macs, stay on.
- Safari 15.6 is the newest Safari for iPhones and iPads stuck on iOS 15 and Macs on macOS Catalina.

New front-end code must meet the **Works** promise: a newer feature is fine when its absence only changes how
something looks, never when it stops something from working. Check changes in an old engine with
[OLD-BROWSERS.md](OLD-BROWSERS.md).

## CSS

New styles go in plain CSS. The site's SCSS is being phased out, so don't add new SCSS files or grow existing ones
beyond what a fix needs.

- **Use freely:**
  - custom properties (CSS variables), flexbox, grid with `grid-gap`
  - `calc()`, `position: sticky`, `object-fit`
  - `:focus-within`
  - `min-width` and `max-width` media queries
- **Use only where losing it is cosmetic:**
  - `gap` on flex layouts, and the unprefixed `gap` on grids
  - `:is()` and `:where()`
  - `clamp()`, `min()` and `max()`
  - `inset` and `aspect-ratio`
  - `:focus-visible`
  - shorthand logical properties such as `margin-inline`
  - `prefers-color-scheme`
- **Don't use:**
  - native CSS nesting: write flat rules
  - `@layer`: old browsers drop everything inside it
  - `:has()`, container queries, `color-mix()` and relative colour syntax, none of which the **Full** tier
    fully supports
  - range media queries such as `(width >= 40em)`

Layout changes at these widths. Don't add new ones without a reason:

- **Small:** up to 40em (640px)
- **Medium:** 40.0625em to 64em (641–1024px)
- **Large:** 64.0625em (1025px) and up

## JavaScript

Development builds aren't minified or transpiled, so the scripts we write are the scripts browsers run.

- **Don't use syntax Firefox 56 can't parse.** A syntax error stops the whole file, not one feature:
  - optional chaining (`?.`) and nullish coalescing (`??`)
  - class fields and private members (`#name`)
  - regular-expression lookbehind and named groups
  - `import` and `export`: don't rely on ES modules to load a script
- **Use these freely:** `fetch`, Promises, `async`/`await`, `IntersectionObserver`, `Element.closest()` and
  `NodeList.forEach()`.
- **Feature-detect newer APIs and keep a working fallback:**
  - `<dialog>` and `showModal()`
  - `ResizeObserver`
  - `Array.prototype.flat()`, `Object.fromEntries()`, `String.prototype.replaceAll()` and anything newer
