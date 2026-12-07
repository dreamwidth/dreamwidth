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

import unittest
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


if __name__ == "__main__":
    unittest.main()
