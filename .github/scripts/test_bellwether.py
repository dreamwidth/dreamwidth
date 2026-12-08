#!/usr/bin/env python3
"""
test_bellwether.py

Tests for bellwether.py. Run by hand: python3 -B .github/scripts/test_bellwether.py

Authors:
    Mark Smith <mark@dreamwidth.org>

Copyright (c) 2026 by Dreamwidth Studios, LLC.

This program is free software; you may redistribute it and/or modify it under
the same terms as Perl itself. For a copy of the license, please reference
'perldoc perlartistic' or 'perldoc perlgpl'.
"""

import json
import re
import unittest
import urllib.error
import urllib.parse
from unittest import mock

import bellwether

# Triage records the requester key of the comments it judged; this script rebuilds it from the
# live PR. Triage's own test checks its key against this same fixture and hash, so a change to
# either builder that the other doesn't make fails one of the two tests.
KEY_FIXTURE = {
    "author": {"login": "author"},
    "comments": {"nodes": [
        {"author": {"login": "filer"}, "body": "Thanks!", "createdAt": "2026-01-02T00:00:00Z",
         "lastEditedAt": None, "databaseId": 101},
        {"author": {"login": "maint"}, "body": "/merge", "createdAt": "2026-01-02T01:00:00Z",
         "lastEditedAt": None, "databaseId": 102},
        {"author": {"login": "filer"}, "body": "  wait \u2014 let me try it first\n",
         "createdAt": "2026-01-03T00:00:00Z", "lastEditedAt": "2026-01-05T00:00:00Z", "databaseId": 103},
        {"author": {"login": "author"}, "body": "sure", "createdAt": "2026-01-03T01:00:00Z",
         "lastEditedAt": None, "databaseId": 104},
        {"author": None, "body": "ghost", "createdAt": "2026-01-03T02:00:00Z",
         "lastEditedAt": None, "databaseId": 105},
        {"author": {"login": "filer"}, "body": "   ", "createdAt": "2026-01-03T03:00:00Z",
         "lastEditedAt": None, "databaseId": 106},
        {"author": {"login": "other"}, "body": "me too", "createdAt": "2026-01-04T00:00:00Z",
         "lastEditedAt": None, "databaseId": 107}]},
    "reviews": {"nodes": [
        {"author": {"login": "filer"}, "state": "CHANGES_REQUESTED", "body": "",
         "submittedAt": "2026-01-03T12:00:00Z", "lastEditedAt": None},
        {"author": {"login": "filer"}, "state": "COMMENTED", "body": "",
         "submittedAt": "2026-01-03T13:00:00Z", "lastEditedAt": None},
        {"author": {"login": "other"}, "state": "APPROVED", "body": "looks right",
         "submittedAt": "2026-01-04T06:00:00Z", "lastEditedAt": "2026-01-06T00:00:00Z"}]},
    # Inline comments on the diff. filer's first one was drafted before and published with the
    # empty COMMENTED review above, and edited later; the second thread is outdated, so has only
    # its original line, and its comment counts from when it was published, not drafted.
    "reviewThreads": {"nodes": [
        {"path": "htdocs/stc/site.css", "line": 12, "originalLine": 10, "comments": {"nodes": [
            {"author": {"login": "filer"}, "body": "this colour is too pale\n",
             "createdAt": "2026-01-03T11:00:00Z", "publishedAt": "2026-01-03T13:00:00Z",
             "lastEditedAt": "2026-01-08T00:00:00Z", "databaseId": 201},
            {"author": {"login": "maint"}, "body": "it's the palette's", "createdAt": "2026-01-03T14:00:00Z",
             "lastEditedAt": None, "databaseId": 202},
            {"author": {"login": "author"}, "body": "can change it", "createdAt": "2026-01-03T15:00:00Z",
             "lastEditedAt": None, "databaseId": 203}]}},
        {"path": "views/page.tt", "line": None, "originalLine": 4, "comments": {"nodes": [
            {"author": {"login": "other"}, "body": "hold on, this moves the link",
             "createdAt": "2026-01-03T23:00:00Z", "publishedAt": "2026-01-04T03:00:00Z",
             "lastEditedAt": None, "databaseId": 204}]}}]}}
KEY_FIXTURE_HASH = "3340c4d5899ed3d4"


def graphql_answer(pr):
    return {"data": {"repository": {"pullRequest": pr}}}


class RequesterKey(unittest.TestCase):
    def test_matches_triage(self):
        self.assertEqual(bellwether.requester_key(KEY_FIXTURE, ["filer", "other", "author"]),
                         KEY_FIXTURE_HASH)

    def test_no_comments_from_requesters(self):
        self.assertIsNone(bellwether.requester_key(KEY_FIXTURE, ["nobody"]))

    def unread(self, state, pr=KEY_FIXTURE):
        with mock.patch.object(bellwether, "request", return_value=graphql_answer(pr)) as req:
            return bellwether.unread_requesters(1, state), req

    def test_judged_comments_merge(self):
        unread, _ = self.unread({"requesters": ["filer", "other"], "requester_key": KEY_FIXTURE_HASH})
        self.assertFalse(unread)

    def test_new_comment_holds_the_merge(self):
        pr = {**KEY_FIXTURE, "comments": {"nodes": [*KEY_FIXTURE["comments"]["nodes"], {
            "author": {"login": "filer"}, "body": "hold on", "createdAt": "2026-01-07T00:00:00Z",
            "lastEditedAt": None, "databaseId": 108}]}}
        unread, _ = self.unread({"requesters": ["filer", "other"], "requester_key": KEY_FIXTURE_HASH}, pr)
        self.assertTrue(unread)
        # So does a first comment from someone told to comment, when triage judged none.
        unread, _ = self.unread({"requesters": ["filer"], "requester_key": None})
        self.assertTrue(unread)

    def test_old_state_line_is_not_checked(self):
        unread, req = self.unread({"gates_ok": True})
        self.assertFalse(unread)
        req.assert_not_called()


class CommandsTest(unittest.TestCase):
    def test_maintainer_commands_count_on_their_own_pr(self):
        # A maintainer could merge their own PR by hand, so their go-aheads and /fix count on it
        # like anyone else's. Bots and people without write access still never count.
        pr = {"number": 1, "user": {"login": "maint"}, "head": {"sha": "abc"}}
        late = "2026-01-02T00:00:00Z"

        def comment(cid, who, body, kind="User"):
            return {"id": cid, "user": {"login": who, "type": kind}, "body": body, "updated_at": late}

        def paged(path, key=None):
            if path.endswith("/comments"):
                return [comment(1, "maint", "/merge"), comment(2, "maint", "/fix the tests"),
                        comment(3, "bot", "/merge", "Bot"), comment(4, "filer", "/approve")]
            return [{"user": {"login": "maint"}, "state": "APPROVED", "commit_id": "abc",
                     "submitted_at": late}]

        with mock.patch.object(bellwether, "paged", paged), \
                mock.patch.object(bellwether, "can_write", lambda who: who in ("maint", "bot")):
            go, hold, changes, fixing = bellwether.commands(pr, "2026-01-01T00:00:00Z")
        self.assertEqual(go, ["maint"])
        self.assertEqual(fixing, ["maint"])
        self.assertIsNone(hold)
        self.assertEqual(changes, [])


class FakeGitHub:
    """One pull request, #1, behind `bellwether.request`, so the paging and the rest of the script
    run as they are. `when` runs a function just before a given call, to change things mid-run."""

    HEAD = "a" * 40

    def __init__(self):
        self.pr = {"number": 1, "state": "open", "merged": False, "draft": False, "mergeable": True,
                   "title": "Change", "labels": [], "head": {"sha": self.HEAD},
                   "base": {"ref": "main", "sha": "m1", "repo": {"default_branch": "main"}}}
        # Main's branch moves on its own: the PR's `base.sha` above stays behind, as it can.
        self.tip, self.drifted = "m1", []  # drifted: files main has changed since triage tested
        self.comments, self.reviews, self.events, self.writes, self.hooks = [], [], [], [], []
        self.clock = 0
        self.merged_into = None

    def time(self):
        self.clock += 1
        return f"2026-01-02T00:{self.clock // 60:02d}:{self.clock % 60:02d}Z"

    def comment(self, who, body, kind="User"):
        at = self.time()
        number = 100 + len(self.comments)
        c = {"id": number, "user": {"login": who, "type": kind}, "body": body, "created_at": at,
             "updated_at": at, "html_url": f"https://github.test/pull/1#issuecomment-{number}"}
        self.comments.append(c)
        return c

    def status(self, nxt="Waiting for approval.", shown=None, **state):
        """A status comment as triage writes it."""
        state = {"v": 1, "head": self.pr["head"]["sha"], "head_seen_at": "2026-01-01T00:00:00Z",
                 "gates_ok": True, "needs_approval": True, "ready": False, "base": "b", "files": [],
                 "next": nxt, "label": "bw: needs approval", **state}
        blob = json.dumps(state, separators=(",", ":"))
        return self.comment(bellwether.BOT, "\n".join(
            ["Review", "", bellwether.NEXT_START, nxt if shown is None else shown,
             bellwether.NEXT_END, bellwether.MARKER, f"<!-- bellwether:state {blob} -->"]), "Bot")

    def statuses(self):
        return [c for c in self.comments if bellwether.MARKER in c["body"]]

    def posted(self):
        return [data for method, path, data in self.writes
                if method == "POST" and path.endswith("/comments")]

    def merges(self):
        return [data for method, _, data in self.writes if method == "PUT"]

    def when(self, method, part, run, after=False):
        self.hooks.append((method, part, run, after))

    def fire(self, method, path, after):
        for hook in list(self.hooks):
            if hook[0] == method and hook[3] == after and re.search(hook[1], path):
                self.hooks.remove(hook)
                hook[2]()

    def request(self, method, path, data=None):
        self.fire(method, path, after=False)
        answer = self.answer(method, path, data)
        self.fire(method, path, after=True)
        return answer

    def answer(self, method, path, data):
        if path == "/graphql":  # a query, not a write
            return {"data": {"repository": {"pullRequest": {
                "author": {"login": "author"}, "reviews": {"nodes": []},
                "reviewThreads": {"nodes": []},
                "comments": {"nodes": [
                    {"author": {"login": c["user"]["login"]}, "body": c["body"],
                     "createdAt": c["created_at"], "lastEditedAt": None, "databaseId": c["id"]}
                    for c in self.comments]}}}}}
        if method != "GET":
            self.writes.append((method, path, data))
        page = int(re.search(r"[?&]page=(\d+)", path).group(1)) if "page=" in path else 1
        path = path.split("?")[0].replace(f"/repos/{bellwether.REPO}", "")

        def paged(items):
            return json.loads(json.dumps(items[(page - 1) * 100:page * 100]))
        if path == "/issues/1/comments":
            if method == "POST":
                return dict(self.comment(bellwether.BOT, data["body"], "Bot"))
            return paged(self.comments)
        if path.startswith("/issues/comments/"):
            c = next(c for c in self.comments if c["id"] == int(path.rsplit("/", 1)[1]))
            if method == "PATCH":
                c["body"] = data["body"]
            return dict(c)
        if path == "/issues/1/timeline":
            events = [{**c, "event": "commented"} for c in self.comments] + self.events
            return paged(sorted(events, key=lambda e: e["created_at"]))
        if path == "/pulls/1":
            return json.loads(json.dumps(self.pr))
        if path == "/pulls/1/reviews":
            return paged(self.reviews)
        if path == "/pulls/1/merge":
            self.merged_into = self.pr["base"]["ref"]
            self.pr.update(state="closed", merged=True, merge_commit_sha="c" * 40)
            return {"sha": "c" * 40}
        if path.startswith("/issues/1/labels"):
            names = {x["name"] for x in self.pr["labels"]}
            if method == "POST":
                names |= set(data["labels"])
            else:
                names.discard(urllib.parse.unquote(path.rsplit("/", 1)[1]))
            self.pr["labels"] = [{"name": x} for x in sorted(names)]
            return []
        if path.startswith("/collaborators/"):
            return {"permission": "write" if path.split("/")[2] in ("maint", "other") else "read"}
        if path == "/actions/runs":
            return {"workflow_runs": [{"name": "CI (fast)", "event": "pull_request",
                                       "status": "completed", "conclusion": "success",
                                       "created_at": "2026-01-01T00:00:00Z"}]}
        if path.endswith("/check-runs"):
            return {"check_runs": []}
        if path.endswith("/status"):
            return {"statuses": []}
        if path.startswith("/git/ref/heads/"):
            return {"object": {"sha": self.tip}}
        if path.startswith("/compare/"):
            return {"files": [{"filename": name} for name in self.drifted]}
        raise AssertionError(f"unexpected {method} {path}")


def next_part(comment):
    return bellwether.NEXT.search(comment["body"]).group(0)


def state_of(comment):
    return json.loads(bellwether.STATE.search(comment["body"]).group(1))


class StatusCommentTest(unittest.TestCase):
    def setUp(self):
        self.gh = FakeGitHub()
        for name, value in (("request", self.gh.request), ("print", lambda *a, **k: None),
                            ("DRY_RUN", False), ("_writers", {})):
            patch = mock.patch.object(bellwether, name, value, create=True)
            patch.start()
            self.addCleanup(patch.stop)

    def assertSuperseded(self, comment, body, successor):
        self.assertEqual(comment["body"],
                         f"Superseded by [this newer status]({successor['html_url']})\n\n{body}")

    def test_merge_command_posts_one_new_status_and_finishes_on_it(self):
        first = self.gh.status()
        body = first["body"]
        self.gh.comment("maint", "/merge")
        bellwether.evaluate(1)
        old, new = self.gh.statuses()
        self.assertSuperseded(old, body, new)
        self.assertEqual(len(self.gh.posted()), 1)
        self.assertEqual(len(self.gh.merges()), 1)
        self.assertRegex(next_part(new), r"\*\*Merged\*\*")
        self.assertTrue(state_of(new)["copy"])
        self.assertEqual(self.gh.pr["labels"], [])
        # Nothing more to say, so a later run leaves both alone.
        writes = len(self.gh.writes)
        bellwether.evaluate(1)
        self.assertEqual(len(self.gh.writes), writes)

    def test_edits_in_place_while_only_bots_have_followed(self):
        self.gh.comment("maint", "Looks interesting.")  # before the status: doesn't freeze it
        status = self.gh.status(nxt="Tests failed.", shown="Testing.", gates_ok=False)
        self.gh.comment("github-actions[bot]", "A notice.", "Bot")
        self.gh.comment(bellwether.BOT, "An answer.", "Bot")
        bellwether.evaluate(1)
        self.assertEqual(self.gh.posted(), [])
        self.assertIn("Tests failed.", next_part(status))

    def assertFrozenBy(self, act):
        status = self.gh.status(nxt="Tests failed.", shown="Testing.", gates_ok=False)
        body = status["body"]
        act(status)
        bellwether.evaluate(1)
        old, new = self.gh.statuses()
        self.assertSuperseded(old, body, new)
        self.assertIn("Tests failed.", next_part(new))

    def test_a_persons_question_freezes_it_even_with_the_answer_after(self):
        def ask(_):
            self.gh.comment("filer", "/ask why?")
            self.gh.comment(bellwether.BOT, "Because.", "Bot")
        self.assertFrozenBy(ask)

    def test_a_published_inline_reply_freezes_it(self):
        # The same second as the status comment still counts as after it.
        self.assertFrozenBy(lambda status: self.gh.reviews.append(
            {"user": {"login": "filer", "type": "User"}, "state": "COMMENTED", "body": "",
             "commit_id": self.gh.HEAD, "submitted_at": status["created_at"]}))

    def test_a_force_push_back_to_the_same_head_freezes_it(self):
        self.assertFrozenBy(lambda _: self.gh.events.append(
            {"event": "head_ref_force_pushed", "created_at": self.gh.time()}))

    def test_a_force_push_in_the_same_second_freezes_it(self):
        self.assertFrozenBy(lambda status: self.gh.events.append(
            {"event": "head_ref_force_pushed", "created_at": status["created_at"]}))

    def during_final_check(self, change, after=False, **state):
        """A /merge, with `change` made during (or just `after`) the final check's last slow read."""
        self.gh.status(**state)
        self.gh.comment("maint", "/merge")
        self.gh.when("POST", "/labels",
                     lambda: self.gh.when("GET", "/compare/", change, after=after))
        bellwether.evaluate(1)
        self.assertEqual(self.gh.merges(), [])
        return next_part(self.gh.statuses()[-1])

    def test_triage_blocking_during_the_final_check_stops_the_merge(self):
        shown = self.during_final_check(
            lambda: self.gh.status(gates_ok=False, nxt="A new finding."))
        self.assertIn("A new finding.", shown)

    def test_hold_during_the_final_check_stops_the_merge(self):
        shown = self.during_final_check(lambda: self.gh.comment("other", "/hold"))
        self.assertRegex(shown, "On hold: other")

    def test_a_requester_commenting_during_the_final_check_stops_the_merge(self):
        shown = self.during_final_check(
            lambda: self.gh.comment("filer", "Wait, let me try it."),
            requesters=["filer"], requester_key=None)
        self.assertRegex(shown, "Not merged yet: filer")

    def during_last_look(self, change):
        """`change` made during the first of the last reads before merging."""
        return self.during_final_check(lambda: self.gh.when("GET", r"/pulls/1$", change))

    def test_triage_blocking_during_the_last_reads_stops_the_merge(self):
        shown = self.during_last_look(lambda: self.gh.status(gates_ok=False, nxt="A new finding."))
        self.assertIn("A new finding.", shown)

    def test_hold_during_the_last_reads_stops_the_merge(self):
        shown = self.during_last_look(lambda: self.gh.comment("other", "/hold"))
        self.assertRegex(shown, "On hold: other")

    def test_main_moving_during_the_final_check_has_its_drift_checked_again(self):
        def move():
            self.gh.tip, self.gh.drifted = "m2", ["a.pm"]
        shown = self.during_final_check(move, after=True, files=["a.pm"])
        self.assertRegex(shown, "main has changed files")

    def keeps_happening(self, method, part, change, times=5):
        """Run `change` at each of the next `times` calls."""
        def run(left):
            change()
            if left > 1:
                self.gh.when(method, part, lambda: run(left - 1))
        self.gh.when(method, part, lambda: run(times))

    def test_the_final_check_repeats_for_as_long_as_things_change(self):
        self.gh.status()
        self.gh.comment("maint", "/merge")
        self.gh.when("POST", "/labels", lambda: self.keeps_happening(
            "GET", "/compare/", lambda: self.gh.status(nxt=f"Update {self.gh.time()}.")))
        bellwether.evaluate(1)
        self.assertEqual(self.gh.hooks, [])  # every change happened
        self.assertEqual(len(self.gh.merges()), 1)

    def test_changes_under_the_final_checks_own_write_do_not_end_it(self):
        def edit():
            self.gh.statuses()[-1]["body"] += "\nEdited."

        def hold():
            self.gh.comment("other", "/hold")
            self.keeps_happening("GET", "/timeline", edit)
        shown = self.during_final_check(hold)
        self.assertEqual(self.gh.hooks, [])
        self.assertRegex(shown, "On hold: other")

    def test_retarget_during_the_final_check_stops_the_merge(self):
        shown = self.during_final_check(lambda: self.gh.pr["base"].update(ref="other"))
        self.assertRegex(shown, "Not merged")

    def test_a_push_during_the_last_status_read_still_stops_the_merge(self):
        self.gh.comment("maint", "/merge")
        self.gh.status()
        self.gh.when("GET", "/timeline", lambda: self.gh.when(
            "GET", "/issues/1/comments", lambda: self.gh.pr["head"].update(sha="d" * 40)))
        bellwether.evaluate(1)
        self.assertEqual(self.gh.merges(), [])

    def test_state_comes_from_triage_not_from_a_newer_copy(self):
        source = self.gh.status(gates_ok=False, nxt="Tests failed.")
        self.gh.status(copy=True, needs_approval=False)
        self.gh.comment("maint", "/merge")
        bellwether.evaluate(1)
        self.assertEqual(self.gh.merges(), [])
        self.assertIn("Tests failed.", next_part(self.gh.statuses()[-1]))
        # The superseded comment got its link and nothing else, though it holds the state.
        self.assertEqual(sum(path.endswith(f"/{source['id']}")
                             for _, path, _ in self.gh.writes), 1)

    def test_triage_posting_meanwhile_is_decided_afresh(self):
        self.gh.status()
        self.gh.comment("maint", "/merge")
        self.gh.when("GET", "/actions/runs",
                     lambda: self.gh.status(gates_ok=False, nxt="A new finding."))
        bellwether.evaluate(1)
        self.assertEqual(self.gh.merges(), [])
        self.assertEqual(self.gh.posted(), [])
        self.assertIn("A new finding.", next_part(self.gh.statuses()[-1]))

    def during_the_writes_head_read(self, change):
        """Make `change` while the first status write is reading the PR's head."""
        self.gh.when("GET", "/timeline", lambda: self.gh.when("GET", r"/pulls/1$", change))

    def test_triage_editing_during_the_write_is_not_undone(self):
        self.gh.comment("maint", "/merge")
        status = self.gh.status()  # after the /merge, so "Merging" would be edited in place

        def block():
            status["body"] = status["body"].replace('"gates_ok":true', '"gates_ok":false')
        self.during_the_writes_head_read(block)
        bellwether.evaluate(1)
        self.assertFalse(state_of(status)["gates_ok"])
        self.assertEqual(self.gh.merges(), [])

    def test_a_reply_after_the_timeline_was_read_is_not_edited_above(self):
        status = self.gh.status(nxt="Tests failed.", shown="Testing.", gates_ok=False)
        body = status["body"]
        self.during_the_writes_head_read(lambda: self.gh.comment("filer", "Wait."))
        bellwether.evaluate(1)
        old, new = self.gh.statuses()
        self.assertSuperseded(old, body, new)

    def test_linking_keeps_an_edit_made_since_the_comments_were_listed(self):
        first = self.gh.status()
        edited = first["body"] + "\nEdited."
        second = self.gh.status()
        self.gh.pr.update(state="closed")
        self.gh.when("GET", "/issues/1/comments", lambda: first.update(body=edited), after=True)
        bellwether.evaluate(1)
        self.assertSuperseded(first, edited, second)

    def test_nothing_is_written_between_the_final_check_and_the_merge(self):
        self.gh.status()
        self.gh.comment("maint", "/merge")

        # The link to the new comment fails once; its retry is slow, and the PR is retargeted
        # meanwhile. The retry must not come between checking the target and merging.
        def fail():
            self.gh.when("PATCH", "/issues/comments/",
                         lambda: self.gh.pr["base"].update(ref="other"))
            raise urllib.error.URLError("gone")
        self.gh.when("PATCH", "/issues/comments/", fail)
        bellwether.evaluate(1)
        self.assertEqual(self.gh.merged_into, "main")

    def test_a_new_status_is_made_from_triages_newest_not_an_older_copy(self):
        # Triage and this script posted at once: the copy on display is of an older head.
        source = self.gh.status()
        source["body"] = source["body"].replace("Review", "Newest review")
        self.gh.status(copy=True, head="e" * 40)
        self.gh.pr.update(state="closed", merged=True, merge_commit_sha="c" * 40)
        bellwether.evaluate(1)
        record = self.gh.statuses()[-1]
        self.assertRegex(next_part(record), r"\*\*Merged\*\*")
        # Its text and recorded head are both triage's newest.
        self.assertTrue(record["body"].startswith("Newest review"))
        self.assertEqual(state_of(record)["head"], self.gh.HEAD)
        self.assertTrue(state_of(record)["copy"])

    def test_a_mention_right_after_a_hidden_comment_has_notified(self):
        self.gh.status(nxt="@filer, take a look.", shown="text<!-- hidden -->@filer",
                       gates_ok=False)
        self.gh.comment("filer", "ok")
        bellwether.evaluate(1)
        self.assertIn("@\u2060filer, take a look.", next_part(self.gh.statuses()[-1]))

    def test_a_push_before_the_write_leaves_the_old_head_alone(self):
        status = self.gh.status()
        body = status["body"]
        self.gh.comment("maint", "/merge")
        self.gh.when("GET", "/timeline", lambda: self.gh.pr["head"].update(sha="d" * 40))
        bellwether.evaluate(1)
        self.assertEqual(self.gh.merges(), [])
        self.assertEqual(self.gh.posted(), [])
        self.assertEqual(status["body"], body)

    def test_hold_arriving_during_the_status_work_blocks_the_merge(self):
        self.gh.status()
        self.gh.comment("maint", "/merge")
        # The label is the last of the status work; the check that follows must see the /hold.
        self.gh.when("POST", "/labels", lambda: self.gh.comment("other", "/hold"))
        bellwether.evaluate(1)
        self.assertEqual(self.gh.merges(), [])
        self.assertRegex(next_part(self.gh.statuses()[-1]), "On hold: other")
        self.assertEqual(self.gh.pr["labels"], [{"name": "bw: on hold"}])

    def test_merge_credits_who_had_approved_at_the_final_check(self):
        self.gh.status()
        self.gh.comment("maint", "/merge")
        self.gh.when("POST", "/labels", lambda: self.gh.comment("other", "/approve"))
        bellwether.evaluate(1)
        self.assertRegex(next_part(self.gh.statuses()[-1]), "Merged.*maint, other approved")

    def test_closed_while_merging_is_not_left_saying_so(self):
        self.gh.status()
        self.gh.comment("maint", "/merge")
        self.gh.when("POST", "/labels", lambda: self.gh.pr.update(state="closed"))
        bellwether.evaluate(1)
        self.assertEqual(self.gh.merges(), [])
        self.assertRegex(next_part(self.gh.statuses()[-1]), "Not merged")
        self.assertEqual(self.gh.pr["labels"], [])

    def test_two_new_statuses_from_one_old_one_chain_their_links(self):
        first = self.gh.status(nxt="Tests failed.", shown="Testing.", gates_ok=False)
        body = first["body"]
        self.gh.comment("filer", "Any news?")
        # Triage posts its own just before this run's POST lands.
        self.gh.when("POST", "/issues/1/comments",
                     lambda: self.gh.status(nxt="From triage.", gates_ok=False))
        bellwether.evaluate(1)
        old, theirs, ours = self.gh.statuses()
        self.assertSuperseded(old, body, theirs)
        self.assertTrue(theirs["body"].startswith(
            f"Superseded by [this newer status]({ours['html_url']})\n\n"))
        self.assertFalse(ours["body"].startswith("Superseded"))

    def test_failed_link_does_not_stop_the_merge_record_and_is_repaired(self):
        first = self.gh.status()
        body = first["body"]
        self.gh.comment("maint", "Merging by hand.")
        self.gh.pr.update(state="closed", merged=True, merge_commit_sha="c" * 40,
                          labels=[{"name": "bw: needs approval"}])

        def fail():
            raise urllib.error.URLError("gone")
        self.gh.when("PATCH", "/issues/comments/", fail)
        bellwether.evaluate(1)
        old, new = self.gh.statuses()
        self.assertEqual(old["body"], body)
        self.assertRegex(next_part(new), r"\*\*Merged\*\*")
        self.assertEqual(self.gh.pr["labels"], [])
        bellwether.evaluate(1)
        self.assertSuperseded(old, body, new)

    def test_closed_pr_gets_its_links_repaired_but_not_in_a_dry_run(self):
        first = self.gh.status()
        body = first["body"]
        second = self.gh.status()
        self.gh.pr.update(state="closed")
        with mock.patch.object(bellwether, "DRY_RUN", True):
            bellwether.evaluate(1)
            bellwether.status_comment(1)
        self.assertEqual(self.gh.writes, [])
        bellwether.evaluate(1)
        self.assertSuperseded(first, body, second)

    def test_someone_is_notified_by_only_the_first_status_to_mention_them(self):
        first = self.gh.status(nxt="@filer and @newer, take a look.", shown="@filer: testing.",
                               gates_ok=False)
        state = bellwether.current_state(first)
        self.gh.comment("filer", "ok")
        bellwether.evaluate(1)
        successor = self.gh.statuses()[-1]
        self.assertIn("@\u2060filer and @newer,", next_part(successor))
        # The state line is triage's, copied as written.
        self.assertEqual(bellwether.current_state(successor), state[:-1] + ',"copy":true}')
        # Edited in place, with only the mentions differing from the state's text: no write.
        writes = len(self.gh.writes)
        bellwether.evaluate(1)
        self.assertEqual(len(self.gh.writes), writes)


if __name__ == "__main__":
    unittest.main()
