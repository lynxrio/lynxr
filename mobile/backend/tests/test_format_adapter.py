"""Offline use of actual production constants/pure checks, with an injected model stub."""

import ast
import copy
import unittest
from pathlib import Path
from types import SimpleNamespace

from mobile.backend.format_adapter import generate

ROOT = Path(__file__).resolve().parents[3]
source = ast.parse((ROOT / "pipeline/process_adaptations.py").read_text())
constants = {
    n.targets[0].id: ast.literal_eval(n.value)
    for n in source.body
    if isinstance(n, ast.Assign)
    and isinstance(n.targets[0], ast.Name)
    and n.targets[0].id in ("ADAPT_SYSTEM", "ADAPT_SCHEMA")
}
OWNER = "10000000-0000-4000-8000-000000000001"
BRAND = {
    "id": "synthetic-brand",
    "name": "Demo",
    "description": "Synthetic supplied brand; no proven results.",
}
REQUEST = {
    "version": 1,
    "id": "11000000-0000-4000-8000-000000000011",
    "ownerId": OWNER,
    "formatId": "internal-question-demo",
    "formatVersion": 1,
    "brand": BRAND,
    "consent": True,
    "mode": "approved_staging",
}
AD = {
    "fit": 0.6,
    "fit_reason": "Internal design only.",
    "hook": "Could this fit?",
    "delivery": "spoken",
    "beats": [
        {"t": "0-3s", "say": "Could this fit?", "do": "Ask the question.", "show": ""},
        {
            "t": "3-9s",
            "say": "Consider Demo for your task.",
            "do": "Show only verified use.",
            "show": "",
        },
        {"t": "9-12s", "say": "Read the details.", "do": "Pause.", "show": ""},
    ],
    "cta": "Read the details.",
    "caption": "Review product facts before use.",
}


class FormatAdapterTests(unittest.TestCase):
    def setUp(self):
        self.calls = []

        def structured(client, system, schema, prompt):
            self.calls.append((client, system, schema, prompt))
            return copy.deepcopy(AD)

        self.pipeline = SimpleNamespace(
            **constants,
            structured=structured,
            brand_digest=lambda b, c: str(b),
            thin_script=lambda a, f: len(a["beats"]) < 2,
        )

    def run_adapter(self, request=None, **flags):
        return generate(
            request or copy.deepcopy(REQUEST),
            owner_id=OWNER,
            brand=BRAND,
            pipeline=self.pipeline,
            client="OFFLINE-STUB",
            **{"nonproduction_approved": True, "inference_approved": True, **flags},
        )

    def test_reuses_existing_constraints_and_reports_only_partial_agreement(self):
        result = self.run_adapter()
        _, system, schema, prompt = self.calls[0]
        self.assertEqual(system, constants["ADAPT_SYSTEM"])
        self.assertEqual(schema, constants["ADAPT_SCHEMA"])
        self.assertIn("NO source video", prompt)
        self.assertIn("not independent evidence", prompt)
        self.assertTrue(result["qualityReview"]["human_review_required"])
        self.assertFalse(result["qualityReview"]["claims_verified"])
        self.assertIsNone(result["qualityReview"]["source_relative_checks"])
        self.assertEqual(
            result["adaptation"]["beats"][0]["say"], ""
        )  # Existing tidy, no copied repeated hook.

    def test_no_inference_without_both_operator_approvals(self):
        for flags in [{"inference_approved": False}, {"nonproduction_approved": False}]:
            with self.assertRaises(PermissionError):
                self.run_adapter(**flags)
        self.assertEqual(self.calls, [])

    def test_owner_brand_version_and_extra_dialogue_are_rejected_before_call(self):
        for patch in [
            {"ownerId": "10000000-0000-4000-8000-000000000002"},
            {"brand": {**BRAND, "name": "Other"}},
            {"formatVersion": 999},
            {"originalDialogue": "Copy this copyrighted dialogue"},
            {"mode": "synthetic_fixture"},
        ]:
            with self.assertRaises((ValueError, PermissionError)):
                self.run_adapter({**copy.deepcopy(REQUEST), **patch})
        self.assertEqual(self.calls, [])

    def test_obvious_unbacked_offer_is_not_silently_accepted(self):
        bad = copy.deepcopy(AD)
        bad["beats"][1]["say"] = "Use coupon SECRET50 for 50% off."
        self.pipeline.structured = lambda *a: bad
        with self.assertRaisesRegex(ValueError, "Claim-like"):
            self.run_adapter()

    def test_empty_or_thin_script_is_not_success_and_does_not_auto_retry(self):
        for beats in [[], [AD["beats"][0]]]:
            bad = {**AD, "beats": beats}
            self.pipeline.structured = lambda *a, bad=bad: bad
            with self.assertRaises(ValueError):
                self.run_adapter()
