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
        {"author": {"login": "filer"}, "body": "  wait — let me try it first\n",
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
         "submittedAt": "2026-01-04T06:00:00Z", "lastEditedAt": "2026-01-06T00:00:00Z"}]}}
KEY_FIXTURE_HASH = "fffb4f0c9b7a1116"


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


if __name__ == "__main__":
    unittest.main()
