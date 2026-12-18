"""No inference or network. Common JS/Python protocol and interleaving tests."""
import json
import ast
import collections
import copy
import threading
import unittest
from copy import deepcopy
from pathlib import Path
from creator_revision import CreatorRevisionConflict, merge_creator_revision, merge_revision, update_creator


class CreatorRevisionTests(unittest.TestCase):
    def worker(self, document):
        # Execute the actual writer functions without importing inference SDKs.
        source = ast.parse(Path(__file__).with_name("process_adaptations.py").read_text())
        names = {"remember_entry", "remember_creator", "graft_adaptations", "renew_claim"}
        functions = ast.Module(body=[node for node in source.body if isinstance(node, ast.FunctionDef) and node.name in names], type_ignores=[])
        row = {"id": "owner", "updated_at": "r1", "data": deepcopy(document)}
        scope = {"copy": copy, "_GRAFT_LOCKS": collections.defaultdict(threading.Lock), "_ADAPTATION_BASES": {},
                 "CreatorRevisionConflict": CreatorRevisionConflict, "merge_revision": merge_revision,
                 "update_creator": update_creator, "now_iso": lambda: "2026-12-13T00:00:00Z"}
        def sb(key, path, method="GET", body=None, prefer=None):
            if method == "GET":
                return [deepcopy(row)]
            row.update(data=deepcopy(body["data"]), updated_at="r2")
            return [deepcopy(row)]
        scope["sb"] = sb
        exec(compile(functions, "actual-worker-writers", "exec"), scope)
        scope["remember_creator"]("owner", document)
        return row, scope

    def test_worker_keeps_native_edits_unknown_fields_and_heartbeat(self):
        base = {"adaptations": [{"id": "a", "status": "running", "title": "Old", "claimedAt": "old"}]}
        row, worker = self.worker(base)
        local = deepcopy(base["adaptations"][0])
        row["data"]["adaptations"][0].update(title="Native", claimedAt="heartbeat", provenance={"permission": "unknown"})
        row["data"]["profile"] = "New"
        local.update(status="done", adaptation={"hook": "Authored test fixture"})
        worker["graft_adaptations"]("fixture", "owner", [local])
        saved = row["data"]["adaptations"][0]
        self.assertEqual(saved["title"], "Native")
        self.assertEqual(saved["claimedAt"], "heartbeat")
        self.assertEqual(saved["provenance"], {"permission": "unknown"})
        self.assertEqual(saved["status"], "done")
        worker["renew_claim"]("fixture", "owner", "a")
        self.assertEqual(row["data"]["adaptations"][0]["status"], "done")

    def test_worker_does_not_resurrect_deleted_jobs(self):
        base = {"adaptations": [{"id": "a", "status": "queued"}]}
        row, worker = self.worker(base)
        row["data"]["adaptations"] = []
        worker["graft_adaptations"]("fixture", "owner", [{"id": "a", "status": "running"}])
        self.assertEqual(row["data"]["adaptations"], [])

    def test_worker_does_not_claim_a_script_moved_to_trash(self):
        base = {"adaptations": [{"id": "a", "status": "queued"}]}
        row, worker = self.worker(base)
        row["data"].update(adaptations=[], trash=[{"id": "a", "status": "queued"}])
        claimed = worker["graft_adaptations"]("fixture", "owner", [{"id": "a", "status": "running"}])
        self.assertEqual(claimed, set())
        self.assertEqual(row["data"]["trash"][0]["status"], "queued")

    def test_worker_rejects_competing_claim(self):
        base = {"adaptations": [{"id": "a", "status": "queued"}]}
        row, worker = self.worker(base)
        row["data"]["adaptations"][0].update(status="running", claimedBy="other-worker")
        with self.assertRaises(CreatorRevisionConflict):
            worker["graft_adaptations"]("fixture", "owner", [{"id": "a", "status": "running", "claimedBy": "this-worker"}])
        self.assertEqual(row["data"]["adaptations"][0]["claimedBy"], "other-worker")

    def test_common_conformance(self):
        cases = json.loads((Path(__file__).resolve().parents[1] / "shared/creator-revision-cases.json").read_text())
        for case in cases:
            with self.subTest(case=case["name"]):
                if case.get("conflict"):
                    with self.assertRaises(CreatorRevisionConflict):
                        merge_creator_revision(case["base"], case["local"], case["remote"])
                else:
                    self.assertEqual(merge_creator_revision(case["base"], case["local"], case["remote"]), case["expected"])

    def test_cas_recomputes_after_native_save(self):
        row = {"id": "owner", "updated_at": "r1", "data": {"name": "Old", "phase": "queued"}}
        writes = []
        def sb(key, path, method="GET", body=None, prefer=None):
            if method == "GET":
                return [deepcopy(row)]
            writes.append(deepcopy(body))
            self.assertEqual(prefer, "return=representation")
            if len(writes) == 1:
                self.assertIn("updated_at=eq.r1", path)
                row.update(updated_at="r2", data={"name": "Native", "phase": "queued", "unknown": True})
                return []
            self.assertIn("updated_at=eq.r2", path)
            row.update(updated_at="r3", data=body["data"])
            return [deepcopy(row)]
        update_creator(sb, "fixture", "owner", lambda data: data.update(phase="done"))
        self.assertEqual(row["data"], {"name": "Native", "phase": "done", "unknown": True})
        self.assertEqual(len(writes), 2)

    def test_missing_owner_not_recreated(self):
        calls = []
        def sb(*args, **kwargs):
            calls.append(kwargs)
            return []
        self.assertIsNone(update_creator(sb, "fixture", "gone", lambda data: data.update(x=1)))
        self.assertEqual(len(calls), 1)

    def test_repeated_conflict_and_unacknowledged_save_fail(self):
        for response in ([], None):
            calls = []
            def sb(*args, **kwargs):
                if kwargs.get("method") != "PATCH":
                    return [{"id": "a", "updated_at": "r", "data": {}}]
                calls.append(kwargs)
                return response
            with self.assertRaises(CreatorRevisionConflict):
                update_creator(sb, "fixture", "a", lambda data: data.update(x=1))
            self.assertEqual(len(calls), 4 if response == [] else 1)


if __name__ == "__main__":
    unittest.main()
