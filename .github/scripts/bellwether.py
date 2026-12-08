#!/usr/bin/env python3
"""
bellwether.py

Acts on maintainer commands in pull request comments (/merge, /approve, /hold,
/unhold, /fix++) and on Bellwether's grace period, for PRs that Bellwether's
triage has already checked. A /fix that triage hasn't run yet holds the merge.
It also keeps the PR's `bw:` status label in step with what it decides.

Bellwether's triage runs elsewhere: it reviews and tests each PR, then keeps
a status comment on it. That comment carries a hidden state line saying which
commit it checked and whether that commit passed. This script trusts only
comments written by the Bellwether app, never checks out or runs PR code, and
re-checks CI, the head commit and main right before merging.

A status comment is edited in place only until a person replies or the PR is
pushed. The next change then goes in a new status comment, and the old one gets
a line linking to it. A new one posted here is made from the newest one triage
wrote, with its state line marked `copy`; only the states triage wrote itself
are acted on.

Usage: bellwether.py event        handle the GitHub event in $GITHUB_EVENT_PATH
       bellwether.py pr N         evaluate one PR
       bellwether.py sweep        evaluate every open PR (the grace period)
       add --dry-run to print what would happen without changing anything

Authors:
    Mark Smith <mark@dreamwidth.org>

Copyright (c) 2026 by Dreamwidth Studios, LLC.

This program is free software; you may redistribute it and/or modify it under
the same terms as Perl itself. For a copy of the license, please reference
'perldoc perlartistic' or 'perldoc perlgpl'.
"""

import hashlib
import http.client
import json
import os
import re
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

API = "https://api.github.com"
REPO = os.environ.get("GITHUB_REPOSITORY", "dreamwidth/dreamwidth")
TOKEN = os.environ.get("GH_TOKEN", "")
BOT = "dw-bellwether[bot]"
MARKER = "<!-- bellwether:status -->"
STATE = re.compile(r"<!-- bellwether:state (\{.*?\}) -->")
NEXT_START, NEXT_END = "<!-- bellwether:next -->", "<!-- /bellwether:next -->"
NEXT = re.compile(re.escape(NEXT_START) + r".*?" + re.escape(NEXT_END), re.S)
# `/fix` asks triage to fix review items on the branch; `/fix++` also approves.
COMMAND = re.compile(r"^\s*/(approve|lgtm|merge|hold|unhold|fix\+\+|fix)(?!\w)", re.I | re.M)
SUPERSEDED = "Superseded by [this newer status]("
SUPERSEDED_LINE = re.compile(r"\A" + re.escape(SUPERSEDED) + r"[^)\n]*\)\r?\n\r?\n")
# An `@login` that notifies. A word joiner after the `@` makes it inert.
MENTION = re.compile(r"(?<![\w@/`])@([A-Za-z0-9][A-Za-z0-9-]*)\b")
INERT = "@\u2060"
HTML_COMMENT = re.compile(r"(<!--.*?-->)", re.S)
DRY_RUN = "--dry-run" in sys.argv
# GitHub's API sometimes answers 5xx or times out for a moment. Reads are retried with backoff;
# writes are not, since a write that timed out may have happened (merge checks for that itself).
RETRY_DELAYS = (2, 5, 15)
TIMEOUT = 30
# After a merge request that errored or timed out, how long to watch for the merge to show up.
MERGE_SETTLE = (3, 5, 10)
# What a request that never got a full answer raises: the request may or may not have happened.
NO_ANSWER = (urllib.error.URLError, TimeoutError, ConnectionError, ssl.SSLError,
             http.client.HTTPException)
# The sweep also finishes the status of PRs merged this recently, in case the run that merged one
# lost GitHub's answer.
RECENT_MERGES = timedelta(hours=6)


def transient(e):
    if isinstance(e, urllib.error.HTTPError):
        return e.code >= 500
    return isinstance(e, NO_ANSWER)


def error_detail(e):
    """GitHub's message for an HTTP error, or its status if the body can't be read."""
    try:
        return json.loads(e.read() or b"{}").get("message") or f"HTTP {e.code} {e.reason}"
    except Exception:
        return f"HTTP {e.code} {e.reason}"


def env_count(name, default):
    """A whole-number repository variable, or `default` when it's unset or not a whole number."""
    raw = (os.environ.get(name) or "").strip()
    if not raw:
        return default
    try:
        return max(0, int(raw))
    except ValueError:
        print(f"{name}={raw!r} isn't a whole number; using {default}")
        return default


# Repository variables. BELLWETHER_AUTO_MERGE turns on merging after the grace period with no
# maintainer's go-ahead; BELLWETHER_AUTO_PER_HOUR caps those merges so they don't all land at once.
# Merges a maintainer asked for aren't capped.
AUTO_MERGE = os.environ.get("BELLWETHER_AUTO_MERGE", "") == "true"
AUTO_PER_HOUR = env_count("BELLWETHER_AUTO_PER_HOUR", 2)
# Merges after the grace period happen only in a sweep, which counts them here: Bellwether's merges
# in the last hour (maintainer-requested ones too, so the hour's total stays low), read when the
# first one comes due. Sweeps share one concurrency group, so they never overlap; runs for comments
# on different PRs can run side by side, so they leave these merges to the sweep. None outside a
# sweep, and until something comes due. The cap spreads merges out; it isn't a safety check, so
# rare races (a merge whose answer was lost showing up only after the next sweep counted, or PRs
# shifting between pages while it counts) can let one extra through.
SWEEPING = False
auto_merged = None
dry_merged = 0


def api(method, path, data=None, read=False):
    """A REST call. GETs, and other calls marked `read` (GraphQL queries), are retried."""
    for delay in (*RETRY_DELAYS, None):
        try:
            return request(method, path, data)
        except Exception as e:
            if (method != "GET" and not read) or delay is None or not transient(e):
                raise
            print(f"  GitHub API {method} {path.split('?')[0]} failed ({e}); retrying in {delay}s")
            time.sleep(delay)


def request(method, path, data=None):
    req = urllib.request.Request(
        path if path.startswith("http") else API + path, method=method,
        data=json.dumps(data).encode() if data is not None else None,
        headers={"Authorization": f"Bearer {TOKEN}", "Accept": "application/vnd.github+json",
                 "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "dw-bellwether",
                 "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
        return json.loads(r.read() or b"null")


def paged(path, key=None):
    out, page = [], 1
    while True:
        sep = "&" if "?" in path else "?"
        got = api("GET", f"{path}{sep}per_page=100&page={page}")
        items = got[key] if key else got
        out += items
        if len(items) < 100:
            return out
        page += 1


def graphql(query, **variables):
    got = api("POST", "/graphql", {"query": query, "variables": variables}, read=True)
    if got.get("errors"):
        raise RuntimeError(f"GraphQL: {got['errors'][0].get('message')}")
    return got["data"]


def now():
    return datetime.now(timezone.utc)


def parse_time(s):
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


_writers = {}


def can_write(user):
    """Maintainers are the people with write access to the repository."""
    if user not in _writers:
        # Only "not a collaborator" means no access. Any other error stops this PR, rather than
        # counting a maintainer's /hold or review as nobody's.
        try:
            perm = api("GET", f"/repos/{REPO}/collaborators/{user}/permission")["permission"]
        except urllib.error.HTTPError as e:
            if e.code != 404:
                raise
            perm = "none"
        _writers[user] = perm in ("admin", "maintain", "write")
    return _writers[user]


def current_state(comment):
    """The state line's JSON as written, or None."""
    m = STATE.search(comment["body"] or "")
    return m.group(1) if m else None


def parse_state(raw):
    try:
        return json.loads(raw) if raw else {}
    except ValueError:
        return {}


def is_person(item):
    return (item.get("user") or {}).get("type") == "User"


def statuses_in(comments):
    """Bellwether's status comments among a PR's comments, oldest first; the newest is the one shown
    and edited."""
    return sorted((c for c in comments
                   if c["user"]["login"] == BOT and MARKER in (c["body"] or "")),
                  key=lambda c: c["id"])


def list_statuses(number):
    return statuses_in(paged(f"/repos/{REPO}/issues/{number}/comments"))


def status_comments(number):
    """`list_statuses`, after giving each one that a newer one replaced a line linking to the next,
    if it lacks it. That is best effort: a failure is logged, and a later call tries again."""
    found = list_statuses(number)
    if DRY_RUN:
        return found
    for old, new in zip(found, found[1:]):
        if old["body"].startswith(SUPERSEDED):
            continue
        try:
            path = f"/repos/{REPO}/issues/comments/{old['id']}"
            # Read again: it may have been edited, or linked, since the list was read.
            body = api("GET", path)["body"]
            if not body.startswith(SUPERSEDED):
                body = api("PATCH", path,
                           {"body": f"{SUPERSEDED}{new['html_url']})\n\n{body}"})["body"]
            old["body"] = body
        except Exception as e:
            print(f"  couldn't mark status comment {old['id']} superseded: {e!r}")
    return found


def triage_source(statuses):
    """The status comment triage last wrote: the newest one that isn't a copy, or None."""
    return next((c for c in reversed(statuses)
                 if not parse_state(current_state(c)).get("copy")), None)


def triage_state(statuses):
    """The state line triage last wrote, or None."""
    source = triage_source(statuses)
    return current_state(source) if source else None


def status_comment(number, repair=True):
    """The PR's newest status comment and the state triage last recorded, or (None, None). Without
    `repair`, nothing is written.

    The comment also carries the PR number (`pr`) and that state line (`triage_state`), which
    `set_next` checks are still current."""
    statuses = (status_comments if repair else list_statuses)(number)
    if not statuses:
        return None, None
    raw = triage_state(statuses)
    comment = {**statuses[-1], "pr": number, "triage_state": raw}
    return comment, parse_state(raw) or None


def commands(pr, since, fixes_done=(), go_since=None, comments=None, reviews=None):
    """Maintainers' go-aheads on the current head, whether the PR is on hold, who has requested
    changes, and who has a `/fix` that triage hasn't dealt with yet.

    /approve, /lgtm, /merge and approving reviews count only after `since`, when Bellwether first
    saw this head, so a new push needs a new go-ahead. An edited comment counts from when it was
    edited. /hold and /unhold persist; the latest wins. Each reviewer's latest review is the one
    that counts. Bots never count; a maintainer's commands count on their own PR too.

    A `/fix` posted after `since` that isn't in the state's `fixes_done` hasn't run yet. Merging
    then would merge the commit without the fix, so the PR waits for triage to push it.

    `go_since`, when later than `since`, is when a `/fix` on this head failed: go-aheads from before
    it asked for the fix, so only later ones count.

    `comments` and `reviews` are the PR's, when the caller has just read them."""
    since = parse_time(since)
    go_since = max(since, parse_time(go_since)) if go_since else since
    go, hold, fixing = [], None, []
    if comments is None:
        comments = paged(f"/repos/{REPO}/issues/{pr['number']}/comments")
    for c in sorted(comments, key=lambda c: parse_time(c["updated_at"])):
        who = c["user"]["login"]
        found = [m.lower() for m in COMMAND.findall(c["body"] or "")]
        if not found or c["user"]["type"] == "Bot" or not can_write(who):
            continue
        for cmd in found:
            if cmd in ("approve", "lgtm", "merge", "fix++") and parse_time(c["updated_at"]) > go_since:
                go.append(who)
            if cmd in ("fix", "fix++") and parse_time(c["updated_at"]) > since \
                    and c["id"] not in fixes_done:
                fixing.append(who)
            elif cmd == "hold":
                hold = who
            elif cmd == "unhold":
                hold = None
    latest = {}
    if reviews is None:
        reviews = paged(f"/repos/{REPO}/pulls/{pr['number']}/reviews")
    for r in reviews:
        who = (r.get("user") or {}).get("login")
        if r["state"] in ("APPROVED", "CHANGES_REQUESTED", "DISMISSED"):
            latest[who] = r  # the API lists reviews oldest first
    changes = []
    for who, r in latest.items():
        if not can_write(who):
            continue
        if r["state"] == "CHANGES_REQUESTED":
            changes.append(who)
        elif (r["state"] == "APPROVED" and r["commit_id"] == pr["head"]["sha"]
              and parse_time(r["submitted_at"]) > go_since):
            go.append(who)
    return list(dict.fromkeys(go)), hold, changes, list(dict.fromkeys(fixing))


# The same windows triage reads, so the key below is built from the same comments.
REQUESTERS_QUERY = """
query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      author { login }
      reviews(last: 50) { nodes { author { login } state body submittedAt lastEditedAt } }
      comments(last: 100) { nodes { author { login } body createdAt lastEditedAt databaseId } }
      reviewThreads(last: 50) { nodes { path line originalLine
        comments(last: 100) { nodes { author { login } body createdAt publishedAt lastEditedAt
          databaseId } } } }
    }
  }
}"""


def requester_key(pr, requesters):
    """A hash of the comments, review bodies and inline comments on the diff `requesters` (people
    who asked for the change and aren't maintainers) have written on the PR, from a GraphQL `pr`
    node; None if there are none. An inline comment's `where` isn't in the key: it moves as
    commits land.

    Triage judges whether these ask to hold the merge and records the key of the comments it judged
    in the state line. This must build exactly the same key as triage's `requester_comments` and
    `requester_key`; both are tested against the same fixture and hash."""
    def login(node):
        return ((node or {}).get("author") or {}).get("login")
    who = set(requesters) - {login(pr)}
    found = [{"id": f"comment-{c.get('databaseId')}", "by": login(c),
              "at": max(c["createdAt"], c.get("lastEditedAt") or ""),
              "body": (c.get("body") or "").strip()} for c in pr["comments"]["nodes"]]
    found += [{"id": f"review-{r.get('submittedAt')}", "by": login(r),
               "at": max(r.get("submittedAt") or "", r.get("lastEditedAt") or ""),
               "state": r.get("state"), "body": (r.get("body") or "").strip()}
              for r in pr["reviews"]["nodes"]]
    # An inline comment's createdAt is when it was drafted; a review can publish it much later.
    found += [{"id": f"inline-{c.get('databaseId')}", "by": login(c),
               "at": max(c.get("publishedAt") or c["createdAt"], c.get("lastEditedAt") or ""),
               "where": f"{t.get('path')}:{t.get('line') or t.get('originalLine')}",
               "body": (c.get("body") or "").strip()}
              for t in pr["reviewThreads"]["nodes"] for c in t["comments"]["nodes"]]
    comments = sorted((c for c in found if c["by"] in who
                       and (c["body"] or c.get("state") == "CHANGES_REQUESTED")),
                      key=lambda c: c["at"])
    if not comments:
        return None
    raw = json.dumps([[c["id"], c["by"], c["at"], c.get("state"), c["body"]] for c in comments])
    return hashlib.sha256(raw.encode()).hexdigest()[:16]


def unread_requesters(number, state):
    """Whether people who asked for the change have commented since triage judged their comments.
    A state line without `requesters` comes from before triage recorded them: nothing to check."""
    if not state.get("requesters"):
        return False
    owner, name = REPO.split("/")
    got = graphql(REQUESTERS_QUERY, owner=owner, name=name, number=number)
    pr = got["repository"]["pullRequest"]
    return requester_key(pr, state["requesters"]) != state.get("requester_key")


def ci_state(sha, ignore, required):
    """passing, pending, failing, missing or awaiting approval for the commit.

    Each required workflow's latest run on the commit must have succeeded; a skipped or absent one
    blocks. Every other check must not be failing or still running."""
    runs = paged(f"/repos/{REPO}/actions/runs?head_sha={sha}", "workflow_runs")
    if any(r["status"] == "action_required" or r["conclusion"] == "action_required" for r in runs):
        return "awaiting approval"
    for name in required:
        mine = sorted((r for r in runs if r["name"] == name and r["event"] == "pull_request"),
                      key=lambda r: r["created_at"])
        if not mine:
            return f"missing {name}"
        if mine[-1]["status"] != "completed":
            return "pending"
        if mine[-1]["conclusion"] != "success":
            return "failing"
    states = set()
    for run in paged(f"/repos/{REPO}/commits/{sha}/check-runs", "check_runs"):
        if run["name"] in ignore:
            continue
        if run["status"] != "completed":
            states.add("pending")
        elif run["conclusion"] in ("success", "neutral", "skipped"):
            states.add("passing")
        else:
            states.add("failing")
    for s in paged(f"/repos/{REPO}/commits/{sha}/status", "statuses"):
        if s["context"] not in ignore:
            states.add({"success": "passing", "pending": "pending"}.get(s["state"], "failing"))
    for result in ("failing", "pending"):
        if result in states:
            return result
    return "passing"


def branch_commit(ref):
    """The commit a branch is at, read from the branch itself: a PR's `base.sha` can lag behind."""
    got = api("GET", f"/repos/{REPO}/git/ref/heads/{urllib.parse.quote(ref)}")
    return got["object"]["sha"]


def main_drift(state, base_ref):
    """Files the PR touches that main has changed since Bellwether's tests ran on it, and the
    commit of main they were compared with."""
    tip = branch_commit(base_ref)
    if not state.get("base"):
        return ["(no record of the tested base)"], tip
    cmp = api("GET", f"/repos/{REPO}/compare/{state['base']}...{tip}")
    files = ({f["filename"] for f in cmp.get("files") or []}
             | {f["previous_filename"] for f in cmp.get("files") or [] if f.get("previous_filename")})
    if len(files) >= 300:
        return ["(main has changed too much to compare)"], tip
    return sorted(set(state.get("files") or []) & files), tip


class StateChanged(Exception):
    """The status comment, triage's state or the head changed while this run was deciding."""


def frozen(number, comment):
    """Whether a person has replied since the status comment was posted, or the branch was
    force-pushed, so it has to stay as it is. Bots don't count."""
    # Already replaced: only if the one that replaced it has since been deleted.
    if comment["body"].startswith(SUPERSEDED):
        return True
    posted = parse_time(comment["created_at"])
    after = False
    for e in paged(f"/repos/{REPO}/issues/{number}/timeline"):
        if e.get("event") == "commented":
            # The timeline's order settles comments posted in the same second.
            if e["id"] == comment["id"]:
                after = True
            elif after and is_person(e):
                return True
        elif e.get("event") == "head_ref_force_pushed":
            # Either one places it after: the order covers a push in the same second.
            if after or parse_time(e["created_at"]) > posted:
                return True
    # Reviews are read separately: the timeline leaves out published inline replies.
    return any(r["state"] != "PENDING" and is_person(r) and parse_time(r["submitted_at"]) >= posted
               for r in paged(f"/repos/{REPO}/pulls/{number}/reviews"))


def quiet(body, older):
    """`body` with anyone an older status comment already notified written inert. Hidden comments
    notify nobody, and the state line must stay as triage wrote it, so they're left alone."""
    pinged = {name.lower() for c in older for part in HTML_COMMENT.split(c["body"])[::2]
              for name in MENTION.findall(part)}
    parts = HTML_COMMENT.split(body)
    parts[::2] = [MENTION.sub(lambda m: INERT + m[1] if m[1].lower() in pinged else m[0], part)
                  for part in parts[::2]]
    return "".join(parts)


def with_next(body, text):
    return NEXT.sub(lambda _: f"{NEXT_START}\n{text}\n{NEXT_END}", body)


def as_copy(body):
    """The body of a new status comment made from an older one's: no superseded line, and its state
    line marked as a copy. The state stays that comment's, so its `head` is the commit the rest of
    the text describes."""
    body = SUPERSEDED_LINE.sub("", body)
    raw = current_state({"body": body}) or "{}"
    if not parse_state(raw).get("copy"):
        # Added to the text as written: triage escapes `<` and `>` so nothing closes the comment.
        raw = raw[:-1] + ("," if raw != "{}" else "") + '"copy":true}'
    line = f"<!-- bellwether:state {raw} -->"
    return STATE.sub(lambda _: line, body) if STATE.search(body) else f"{body}\n{line}"


def set_next(comment, text, unless=()):
    """Replace the "what happens next" part of the status comment, if it changed and doesn't start
    with one of `unless`. A frozen comment is left as it was and a new one posted; `comment` then
    becomes the new one.

    Triage owns the state line. This only ever rewrites the next part of the comment as it is now,
    and reads it again right before writing, so it can't put back a state that triage has since
    replaced. If triage's state, the newest status comment or its text, or an open PR's head has
    changed, the decision this run made is stale."""
    number = comment["pr"]
    if DRY_RUN:
        statuses = [comment]
    else:
        statuses = status_comments(number)
        if (not statuses or statuses[-1]["id"] != comment["id"]
                or triage_state(statuses) != comment["triage_state"]):
            raise StateChanged()
    fresh = statuses[-1]
    # A recorded merge is final: another run may have merged it meanwhile.
    if says_merged(fresh):
        return print("  comment already records the merge")
    m = NEXT.search(fresh["body"] or "")
    if unless and m and m.group(0)[len(NEXT_START):].lstrip().startswith(unless):
        return print("  comment shows a merge under way; left alone")
    body = with_next(fresh["body"], text)
    # Whether a mention notifies doesn't make it a different comment.
    if body.replace(INERT, "@") == fresh["body"].replace(INERT, "@"):
        return
    print(f"  comment -> {text.splitlines()[0]}")
    if DRY_RUN:
        return
    replied = frozen(number, fresh)
    pr = api("GET", f"/repos/{REPO}/pulls/{number}")
    head = pr["head"]["sha"]
    if pr["state"] == "open" and parse_state(comment["triage_state"]).get("head") != head:
        raise StateChanged()
    # The comments are read last, right before writing, so an edit can't put back an older state
    # than triage's latest: `body` is only good if the comment it was built from is unchanged. A
    # push during this read can leave this text on the old head's comment; the final check before
    # a merge reads the head again.
    comments = paged(f"/repos/{REPO}/issues/{number}/comments")
    statuses = statuses_in(comments)
    if (not statuses or statuses[-1]["id"] != fresh["id"] or statuses[-1]["body"] != fresh["body"]
            or triage_state(statuses) != comment["triage_state"]):
        raise StateChanged()
    # Someone may have replied since the timeline was read.
    replied = replied or any(is_person(c) and c["id"] > fresh["id"] for c in comments)
    if not replied and parse_state(current_state(fresh)).get("head") == head:
        comment["body"] = api("PATCH", f"/repos/{REPO}/issues/comments/{comment['id']}",
                              {"body": quiet(body, statuses[:-1])})["body"]
        return
    print("  replied to or pushed since; posting a new status comment")
    # Made from triage's newest, since the one on display may be a copy of an older one.
    source = triage_source(statuses) or statuses[-1]
    body = quiet(as_copy(with_next(source["body"], text)), statuses)
    comment.update(api("POST", f"/repos/{REPO}/issues/{number}/comments", {"body": body}))
    try:
        status_comments(number)  # links the one just replaced
    except Exception as e:
        print(f"  couldn't mark the old status comment superseded: {e!r}")


# Triage sets every status label on each pass. Between passes this keeps the label in step with
# what this script just decided. `risk:` labels and anyone else's labels are left alone.
STATUS_LABELS = ("bw: needs approval", "bw: blocking item", "bw: fix failed", "bw: merging",
                 "bw: waiting on author", "bw: in progress", "bw: on hold")


def set_label(pr, label):
    """Make `label` the PR's only status label; None removes them all (once it has merged)."""
    have = {x["name"] for x in pr.get("labels") or []}
    stale = sorted((have & set(STATUS_LABELS)) - {label})
    add = [label] if label and label not in have else []
    if not stale and not add:
        return
    print(f"  labels -> " + ", ".join([*(f"+{x}" for x in add), *(f"-{x}" for x in stale)]))
    if DRY_RUN:
        return
    for x in stale:
        try:
            api("DELETE", f"/repos/{REPO}/issues/{pr['number']}/labels/{urllib.parse.quote(x, safe='')}")
        except urllib.error.HTTPError as e:
            if e.code != 404:
                raise
    if add:
        api("POST", f"/repos/{REPO}/issues/{pr['number']}/labels", {"labels": add})
    # Later calls in this run see the labels as they now are.
    pr["labels"] = [{"name": x} for x in sorted((have - set(stale)) | set(add))]


def evaluate(number):
    for _ in range(3):
        try:
            return decide(number)
        except StateChanged:
            print("  the comment or head changed meanwhile; re-evaluating")
    raise RuntimeError("the comment or head kept changing; gave up for this run")


def says_merged(comment):
    m = NEXT.search(comment["body"] or "")
    return bool(m) and m.group(0)[len(NEXT_START):].lstrip().startswith("**Merged**")


def finish_merge(number, comment, sha, reason=None):
    """Record a merge on the status comment and clear the status labels. `reason` is left out
    when the merge wasn't this run's (another run, or a person)."""
    text = f"**Merged** as {sha[:11]}" + (f" after {reason}." if reason else ".")
    for _ in range(3):
        try:
            set_next(comment, text)
            break
        except StateChanged:
            comment, _ = status_comment(number)
    else:
        raise RuntimeError("the comment kept changing while recording the merge")
    set_label(api("GET", f"/repos/{REPO}/pulls/{number}"), None)


WAITING = ("**Ready to merge.** I merge PRs that waited out the grace period on my hourly check, "
           f"at most {AUTO_PER_HOUR} an hour." if AUTO_PER_HOUR else
           "**Ready to merge.** Merging after the grace period is paused "
           "(`BELLWETHER_AUTO_PER_HOUR` is 0). Maintainers: reply `/merge` to merge it.")


def merge_commit(number, waits=()):
    """The merge commit if the PR has merged, waiting `waits` seconds between looks, else None."""
    for wait in (0, *waits):
        time.sleep(wait)
        pr = api("GET", f"/repos/{REPO}/pulls/{number}")
        if pr["merged"]:
            return pr.get("merge_commit_sha") or ""
    return None


def still_stands(number, comment, state, pr, said, tip):
    """Whether the PR's head and base, the requesters' comments, the maintainers' commands and
    triage's state are still what the final check decided on: its slower reads (CI, main) leave
    time for them to change.

    These are the last reads before merging, and write nothing. The comments are read last, and
    answer for both the commands and triage's state, so a /hold or a blocker from triage is missed
    only if it arrives between that read and the merge request: the API can't make the merge
    conditional on them."""
    def target(p):
        return p["state"], p["draft"], p["head"]["sha"], p["base"]["ref"]

    if target(api("GET", f"/repos/{REPO}/pulls/{number}")) != target(pr):
        return False
    reviews = paged(f"/repos/{REPO}/pulls/{number}/reviews")
    # The final check passes only with the requesters' comments as triage judged them.
    if unread_requesters(number, state):
        return False
    # If main moved since its drift was checked, that has to be done again.
    if branch_commit(pr["base"]["ref"]) != tip:
        return False
    comments = paged(f"/repos/{REPO}/issues/{number}/comments")
    now_said = commands(pr, state["head_seen_at"], state.get("fixes_done") or [],
                        state.get("fix_failed_at"), comments=comments, reviews=reviews)
    return now_said == said and triage_state(statuses_in(comments)) == comment["triage_state"]


def decide(number, final_check=False):
    """Evaluate one PR. `final_check` is the last look before merging, after the comment and label
    say it's merging: if it may still merge, return (comment, state, pr, commands, main's commit,
    reason) having written nothing; if not, say why on the comment."""
    global auto_merged, dry_merged
    pr = api("GET", f"/repos/{REPO}/pulls/{number}")
    print(f"#{number}:")
    if pr["state"] != "open":
        print("  closed")
        # A merge recorded nowhere (an earlier run lost GitHub's answer, or a person merged it)
        # gets its comment finished now, and its status labels cleared even if the comment was.
        if DRY_RUN:
            return
        comment, _ = status_comment(number)  # also links any replaced status comments
        if not pr.get("merged"):
            if final_check and comment:
                set_label(pr, None)
                set_next(comment, "**Not merged: it was closed.**")
            return
        if comment and NEXT.search(comment["body"] or "") and not says_merged(comment):
            return finish_merge(number, comment, pr.get("merge_commit_sha") or "")
        return set_label(pr, None)
    # Linking replaced comments is a write, so the final check leaves it to the writes before and
    # after it.
    comment, state = status_comment(number, repair=not final_check)
    if not comment or not state or state.get("v") != 1:
        return print("  no Bellwether status")

    def label(name):
        # A state from before triage sent its label has none, and then triage's own labels stand.
        if name:
            set_label(pr, name)
    if pr["head"]["sha"] != state["head"]:
        # New commits since triage checked it. Triage re-checks and updates the comment.
        if final_check:
            label(state.get("label"))
        return print("  head has moved on since triage")
    if pr["base"]["ref"] != pr["base"]["repo"]["default_branch"]:
        # Triage tests PRs merged onto the default branch only.
        print(f"  targets {pr['base']['ref']}, not the default branch")
        if final_check:
            label(state.get("label"))
            set_next(comment, f"**Not merged: it targets {pr['base']['ref']}, "
                              "not the default branch.**")
        return
    waiting = None
    said = commands(pr, state["head_seen_at"], state.get("fixes_done") or [],
                    state.get("fix_failed_at"))
    go, hold, changes, fixing = said
    print(f"  gates_ok={state['gates_ok']} needs_approval={state['needs_approval']} "
          f"ready={state['ready']} go={go} hold={hold} changes_requested={changes} fixing={fixing}")
    if changes:
        label("bw: waiting on author")
        return set_next(comment, f"**Changes requested by {', '.join(changes)}.** I won't merge "
                                 "it until they approve.")
    if hold:
        label("bw: on hold")
        return set_next(comment, f"**On hold: {hold} replied `/hold`.**\n\n"
                                 "Maintainers: reply `/unhold` to let it merge.")
    if fixing:
        label("bw: in progress")
        return set_next(comment, f"**Waiting on the `/fix` from {', '.join(fixing)}.** I'll push "
                                 "it, check it and re-test before anything merges.")
    if not state["gates_ok"] or (state["needs_approval"] and not go):
        label(state.get("label"))
        return set_next(comment, state["next"])
    if go:
        reason = f"{', '.join(go)} approved it"
    elif state["ready"] and state.get("ready_since") and AUTO_MERGE:
        hours = state["grace_hours"]
        if now() < parse_time(state["ready_since"]) + timedelta(hours=hours):
            label(state.get("label"))
            return set_next(comment, state["next"])
        if not SWEEPING:
            waiting = "merges after the grace period wait for the hourly sweep"
        else:
            if auto_merged is None:
                auto_merged = recent_merges() + dry_merged
            if auto_merged >= AUTO_PER_HOUR:
                waiting = f"{auto_merged} merges already this hour; next sweep"
        reason = f"{hours} hours passed with no `/hold`"
    else:
        label(state.get("label"))
        return set_next(comment, state["next"])

    # Everything triage checked has passed. Re-check what can have changed since.
    problems = []
    # First: text starting with the CI wait is kept by triage, and this part would then go stale.
    if unread_requesters(number, state):
        problems.append(f"{', '.join(state['requesters'])} (who asked for this) commented since "
                        "my last check, and I read their comments before merging")
    if pr["draft"]:
        problems.append("it's a draft")
    ci = ci_state(state["head"], set(state.get("ignore_checks") or []),
                  state.get("required_workflows") or ["CI (fast)"])
    if ci != "passing":
        problems.append(f"CI is {ci}")
    drift, tip = main_drift(state, pr["base"]["ref"])
    if drift:
        problems.append("main has changed files it touches since its tests ran ("
                        + ", ".join(drift[:4]) + (" …" if len(drift) > 4 else "")
                        + "), so it needs a re-test")
    if pr.get("mergeable") is False:
        problems.append("it has merge conflicts")
    if problems:
        label(state.get("label"))
        return set_next(comment, f"**Not merged yet: {'; '.join(problems)}.** "
                                 "I'll merge it once that's sorted.")
    if waiting:
        # Due, and nothing else stops it: it waits for a sweep with room under the cap. A sweep
        # may be merging it right now, so a Merging line stays, unless this run just wrote it.
        print(f"  due, but {waiting}")
        label(state.get("label"))
        return set_next(comment, WAITING, unless=() if final_check else ("**Merging",))
    if final_check:
        return comment, state, pr, said, tip, reason

    # Say it's merging first: posting that can take a while. Then check everything once more, and
    # take a last look at what can change during that, so a /hold, a triage update or a retarget
    # that arrived meanwhile is respected.
    set_next(comment, f"**Merging: {reason}.**")
    label("bw: merging")
    while True:
        try:
            final = decide(number, final_check=True)
        except StateChanged:
            # What it had to say went stale before it was written.
            print("  the comment or head changed meanwhile; checking again")
            continue
        if not final:
            return
        comment, state, pr, said, tip, reason = final
        if still_stands(number, comment, state, pr, said, tip):
            break
        print("  changed during the final check; checking again")
    # Once a sweep has counted this hour's merges, each merge it asks for counts from the moment
    # it's asked for: one GitHub may have made counts even when its answer was lost.
    counted = auto_merged is not None
    if counted:
        auto_merged += 1
    if DRY_RUN:
        # A merge simulated before the count can't show in it, so it's added when the count is read.
        if SWEEPING and not counted:
            dry_merged += 1
        return print("  would merge")
    try:
        sha = api("PUT", f"/repos/{REPO}/pulls/{number}/merge",
                  {"merge_method": "squash", "sha": state["head"],
                   "commit_title": f"{pr['title']} (#{number})"})["sha"]
    except urllib.error.HTTPError as e:
        if e.code < 500:
            # GitHub refused. Someone else may have merged it first. Either way it isn't ours.
            if counted:
                auto_merged -= 1
            other = merge_commit(number)
            if other is not None:
                return finish_merge(number, comment, other)
            label(state.get("label"))
            return set_next(comment, f"**Merge failed.** GitHub said: {error_detail(e)}")
        sha = None
        print(f"  merge answered {e.code}; checking whether it merged")
    except (*NO_ANSWER, ValueError, KeyError, TypeError) as e:
        sha = None
        print(f"  merge got no usable answer ({e!r}); checking whether it merged")
    if sha is None:
        # The merge may have happened, or may still be happening. Watch for it; if it doesn't show,
        # leave the comment on "Merging" and fail this PR, and a later run sorts it out either way.
        sha = merge_commit(number, MERGE_SETTLE)
        if sha is None:
            raise RuntimeError("merge request got no clear answer and the PR hasn't merged")
    finish_merge(number, comment, sha, reason)


def handle_event():
    name = os.environ.get("GITHUB_EVENT_NAME")
    event = json.loads(open(os.environ["GITHUB_EVENT_PATH"]).read())
    if name == "issue_comment":
        if event["issue"].get("pull_request"):
            evaluate(event["issue"]["number"])
    elif name == "workflow_run":
        sha = event["workflow_run"]["head_sha"]
        evaluate_each(pr["number"] for pr in paged(f"/repos/{REPO}/pulls?state=open")
                      if pr["head"]["sha"] == sha)
    elif name == "workflow_dispatch" and (event.get("inputs") or {}).get("pr"):
        evaluate(int(event["inputs"]["pr"]))
    else:
        sweep()


def recent_merges():
    """How many PRs Bellwether merged in the last hour. Closed PRs come most recently updated
    first, and merging updates a PR, so every merge in the last hour is before the first PR
    updated before then."""
    cutoff = now() - timedelta(hours=1)
    count, page = 0, 1
    while True:
        prs = api("GET", f"/repos/{REPO}/pulls?state=closed&sort=updated&direction=desc"
                         f"&per_page=100&page={page}")
        for pr in prs:
            if parse_time(pr["updated_at"]) <= cutoff:
                return count
            if pr.get("merged_at") and parse_time(pr["merged_at"]) > cutoff:
                merged_by = api("GET", f"/repos/{REPO}/pulls/{pr['number']}").get("merged_by") or {}
                count += merged_by.get("login") == BOT
        if len(prs) < 100:
            return count
        page += 1


def sweep():
    """Evaluate every open PR, and every recently merged one whose status may be unfinished.
    Merges after the grace period happen here and nowhere else."""
    global SWEEPING
    SWEEPING = True
    recent = api("GET", f"/repos/{REPO}/pulls?state=closed&sort=updated&direction=desc&per_page=50")
    merged = [pr["number"] for pr in recent
              if pr.get("merged_at") and now() - parse_time(pr["merged_at"]) < RECENT_MERGES]
    evaluate_each([*(pr["number"] for pr in paged(f"/repos/{REPO}/pulls?state=open")), *merged])


def evaluate_each(numbers):
    """Evaluate several PRs. One PR's error doesn't stop the others; the run still fails at the
    end, so the error shows."""
    failed = []
    for number in numbers:
        try:
            evaluate(number)
        except Exception as e:
            print(f"#{number}: error: {e!r}")
            failed.append(number)
    if failed:
        sys.exit(f"errors on {', '.join(f'#{n}' for n in failed)}")


def main():
    args = [a for a in sys.argv[1:] if a != "--dry-run"]
    if args[:1] == ["event"]:
        handle_event()
    elif args[:1] == ["pr"] and len(args) == 2:
        evaluate(int(args[1]))
    elif args[:1] == ["sweep"]:
        sweep()
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()
