# Screenshot a dev-server page

`bin/dev/screenshot` renders a page from the local Starman dev server (port 8080)
to a PNG using headless Google Chrome. Use it to *see* how a change looks rather
than only reading the HTML. To check a page in an old browser engine (Waterfox
Classic, or Firefox with old defaults), see [OLD-BROWSERS.md](OLD-BROWSERS.md).

## Prerequisites

- The page's devcontainer must be running (`docker ps --filter
  label=devcontainer.local_folder=<worktree-path>`). The script runs **inside**
  the container (as root) and talks to Starman on `127.0.0.1:8080`.
- First run installs Google Chrome (Google's signed apt repo) and `puppeteer-core`
  into `/opt/dw-screenshot` — ~1–2 min once per container, then cached.

## Run it

```bash
# Run from the checkout root on the host.
CID=$(docker ps --filter "label=devcontainer.local_folder=$(pwd)" --format '{{.ID}}')

# public page
docker exec -w /workspaces/dreamwidth $CID bin/dev/screenshot /login

# logged-in page (most pages): pass a user + password
docker exec -w /workspaces/dreamwidth $CID \
  bin/dev/screenshot --user test_user --password dreamwidth /manage/tags
```

Options: `--user`/`--password` (log in first), `--out FILE`, `--size WxH`
(default `1280x1400`), `--restart`, `--allow-error`. See
`bin/dev/screenshot --help`.

Check the exit status before you trust the PNG. It is still written for `2`
and `3`:

- `0` — captured; HTTP status below 400 or `--allow-error` was given (and
  logged in, with `--user`).
- `2` — the page returned HTTP 400 or above. Pass `--allow-error` when you
  mean to capture an error page.
- `3` — `--user` was given but the capture is not logged in (for example, a
  wrong password).
- `1` — a usage or setup error.

The PNG is written **inside the container** (default `/tmp/dw-screenshot.png`).
Copy it out, then look at it and/or send it to the user:

```bash
docker cp $CID:/tmp/dw-screenshot.png /tmp/shot.png
```

Open `/tmp/shot.png` in an image viewer to inspect the result or share it for review.

## Gotchas

- **A running Starman does not pick up a new controller/route** (it globs the FS
  at startup). After adding or changing a route, pass `--restart`, or you'll get
  a 404 for the new page.
- **Auth:** logged-in pages need `--user`/`--password`. The devcontainer seeds
  the accounts `test_user`, `test_friend` and `test_paid`, all with the password
  `dreamwidth` (see `bin/dev/seed-testdata`).
- It captures the **full page** (`fullPage: true`); pass `--size` to change the
  viewport width.
