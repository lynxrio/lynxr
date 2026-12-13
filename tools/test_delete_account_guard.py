#!/usr/bin/env python3
"""Exercise the account-deletion SQL guard against billing-state fixtures."""

import pathlib
import re
import sqlite3
import unittest


ROOT = pathlib.Path(__file__).resolve().parents[1]
SQL = (ROOT / "supabase" / "delete_account.sql").read_text()


def extract_guard() -> str:
    match = re.search(
        r"if\s+exists\s*\(\s*select\s+1\s+from\s+public\.lynxr_billing\s+b"
        r"\s+where\s+(.+?)\s*\)\s*then",
        SQL,
        flags=re.IGNORECASE | re.DOTALL,
    )
    if not match:
        raise AssertionError("Could not locate delete_own_account billing guard")
    return match.group(1)


class DeleteAccountGuardTests(unittest.TestCase):
    def test_billing_guard_uses_production_predicate_for_expected_states(self):
        predicate = extract_guard()
        db = sqlite3.connect(":memory:")
        db.execute(
            """create table lynxr_billing (
                creator_id integer, uid integer, provider text, status text,
                cancel_at integer, current_period_end integer
            )"""
        )

        cases = [
            ("stripe renews", "stripe", "active", None, 200, True),
            ("stripe trial renews", "stripe", "trialing", None, 200, True),
            ("stripe past due", "stripe", "past_due", None, 200, True),
            ("past due cancellation can still retry", "stripe", "past_due", 200, 200, True),
            ("future cancellation", "stripe", "active", 300, 200, True),
            ("unknown period end", "stripe", "active", 300, None, True),
            ("cancellation by period end", "stripe", "active", 200, 200, False),
            ("complimentary active plan", "comp", "active", None, None, False),
            ("canceled stripe plan", "stripe", "canceled", None, 200, False),
        ]
        for index, (label, provider, status, cancel_at, period_end, expected) in enumerate(cases, 1):
            db.execute(
                """insert into lynxr_billing
                   values (?, ?, ?, ?, ?, ?)""",
                (index, index, provider, status, cancel_at, period_end),
            )
            blocked = db.execute(
                f"select exists(select 1 from lynxr_billing b where b.creator_id = ? and {predicate})",
                (index,),
            ).fetchone()[0]
            self.assertEqual(bool(blocked), expected, label)


if __name__ == "__main__":
    unittest.main()
