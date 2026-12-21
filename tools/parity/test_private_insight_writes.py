"""Actual local PostgreSQL consent/provenance boundaries, no provider traffic.

All accounts, captions, figures and derived documents are synthetic fixtures.
"""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import json
import unittest
import uuid

import test_display_vault as vault
from test_display_vault import VaultFixture, json_sql, sql


class PrivateWriteTests(VaultFixture, unittest.TestCase):
    platform = "instagram"
    api = "instagram_graph_v25"
    complete = vault.InstagramVaultTests.complete
    revision = vault.InstagramVaultTests.revision
    revoke = vault.InstagramVaultTests.revoke

    def setUp(self):
        super().setUp()
        self.assertEqual(self.complete(), "t")
        self.grant = self.revision()
        self.post = int(sql(f"insert into public.lynxr_posts(creator_id,platform,handle,url,canonical_url,views) values('{self.owner}','instagram','{self.handle}','https://www.instagram.com/reel/SYNTHETIC/','https://www.instagram.com/reel/SYNTHETIC/',7) returning id;"))
        self.metrics = {"avg_watch_ms": 120, "total_watch_ms": None, "finished_rate": None,
                        "skipped_3s_rate": 0, "reach": None, "sources": None}

    def record(self, revision=None, fields=None):
        return sql(f"set role service_role; select public.record_platform_insights('{self.owner}',{self.post},'{revision or self.grant}',0,now(),{json_sql(fields or self.metrics)},'9001',14);")

    def evidence(self):
        return sql(f"select evidence_revision from public.lynxr_post_insights where post_id={self.post};")

    def body(self, evidence):
        return {"v": 1, "unknownExtension": {"preserve": True}, "not_known": [],
                "how_people_watch": {"platform": "instagram", "posts_counted": 1,
                                     "source_revisions": evidence}}

    def store(self, body):
        clock = datetime.now(timezone.utc).isoformat()
        return sql(f"set role service_role; select public.store_creator_brain('{self.owner}',{json_sql(body)},'{clock}');")

    def stored(self):
        return json.loads(sql(f"select body from public.lynxr_creator_brain where creator_id='{self.owner}';"))

    def test_atomic_record_keeps_zero_null_metadata_and_private_snapshot_revision(self):
        self.assertEqual(self.record(), "t")
        self.assertEqual(sql(f"select avg_watch_ms,skipped_3s_rate,reach is null from public.lynxr_post_insights where post_id={self.post};"), "120|0|t")
        self.assertEqual(sql(f"select insights_state,platform_media_id,duration_s from public.lynxr_posts where id={self.post};"), "ok|9001|14")
        self.assertEqual(str(uuid.UUID(self.evidence())), self.evidence())
        with self.assertRaises(RuntimeError):
            self.record(fields={**self.metrics, "avg_watch_ms": "120"})
        self.assertEqual(sql(f"select count(*) from public.lynxr_post_insights where post_id={self.post};"), "1")

    def test_missing_or_replaced_grant_refuses_every_late_private_write(self):
        newer = str(uuid.uuid4())
        sql(f"update public.lynxr_platform_tokens set grant_revision='{newer}' where creator_id='{self.owner}';")
        self.assertEqual(self.record(), "f")
        self.assertEqual(self.record(revision=newer), "t")
        self.assertEqual(self.revoke(newer), "1")
        self.assertEqual(self.record(revision=newer), "f")
        self.assertEqual(sql(f"select count(*) from public.lynxr_post_insights where post_id={self.post};"), "0")
        self.assertEqual(sql(f"select views,insights_state,platform_media_id is null,duration_s is null from public.lynxr_posts where id={self.post};"), "7|no_token|t|t")
        with self.assertRaises(RuntimeError):
            sql(f"set role service_role; insert into public.lynxr_post_insights(post_id,creator_id,platform,day,avg_watch_ms) values({self.post},'{self.owner}','instagram',0,123);")
        sql(f"set role service_role; update public.lynxr_posts set platform_media_id='999',duration_s=99,insights_state='ok',insights_at=now() where id={self.post};")
        self.assertEqual(sql(f"select insights_state,platform_media_id is null,duration_s is null from public.lynxr_posts where id={self.post};"), "no_token|t|t")

    def test_snapshot_revisions_rotate_and_stale_or_foreign_proof_cannot_be_reused(self):
        self.assertEqual(self.record(), "t")
        old = self.evidence()
        self.assertEqual(self.store(self.body([old])), "t")
        self.assertIn("how_people_watch", self.stored())
        self.assertEqual(self.record(), "t")
        self.assertNotEqual(old, self.evidence())
        for proof in [[old], [str(uuid.uuid4())], [self.evidence(), self.evidence()], [], None, ["not-a-uuid"]]:
            self.assertEqual(self.store(self.body(proof)), "t")
            stored = self.stored()
            self.assertNotIn("how_people_watch", stored)
            self.assertEqual(stored["unknownExtension"], {"preserve": True})
            self.assertTrue(stored["not_known"])

    def test_disconnect_purges_current_summary_and_rpc_or_old_writer_cannot_resurrect_it(self):
        self.assertEqual(self.record(), "t")
        body = self.body([self.evidence()])
        self.assertEqual(self.store(body), "t")
        self.assertEqual(self.revoke(self.grant), "1")
        self.assertNotIn("how_people_watch", self.stored())
        self.assertEqual(self.store(body), "t")
        self.assertNotIn("how_people_watch", self.stored())
        sql(f"set role service_role; update public.lynxr_creator_brain set body={json_sql(body)} where creator_id='{self.owner}';")
        self.assertNotIn("how_people_watch", self.stored())

    def test_real_concurrent_derived_write_and_disconnect_never_leave_private_summary(self):
        self.assertEqual(self.record(), "t")
        body = self.body([self.evidence()])
        with ThreadPoolExecutor(max_workers=2) as pool:
            write = pool.submit(self.store, body)
            remove = pool.submit(self.revoke, self.grant)
            self.assertEqual(write.result(), "t")
            self.assertEqual(remove.result(), "1")
        self.assertNotIn("how_people_watch", self.stored())
        self.assertEqual(sql(f"select count(*) from public.lynxr_post_insights where post_id={self.post};"), "0")

    def test_real_concurrent_observation_and_disconnect_never_leave_private_figures(self):
        with ThreadPoolExecutor(max_workers=2) as pool:
            write = pool.submit(self.record)
            remove = pool.submit(self.revoke, self.grant)
            self.assertIn(write.result(), ("t", "f"))
            self.assertEqual(remove.result(), "1")
        self.assertEqual(sql(f"select count(*) from public.lynxr_post_insights where post_id={self.post};"), "0")
        self.assertEqual(sql(f"select insights_state,platform_media_id is null from public.lynxr_posts where id={self.post};"), "no_token|t")

    def test_reauthorization_purges_previous_connection_observations_and_derived_proof(self):
        self.assertEqual(self.record(), "t")
        old_body = self.body([self.evidence()])
        self.assertEqual(self.store(old_body), "t")
        self.state, self.claim = uuid.uuid4().hex*2, str(uuid.uuid4())
        sql(f"insert into public.lynxr_oauth_states(state,creator_id,platform,handle,expires_at,provider_api,claim_id) values('{self.state}','{self.owner}','instagram','{self.handle}',now()+interval '10 minutes','instagram_graph_v25','{self.claim}');")
        self.assertEqual(self.complete(), "t")
        self.assertNotEqual(self.revision(), self.grant)
        self.assertEqual(sql(f"select count(*) from public.lynxr_post_insights where post_id={self.post};"), "0")
        self.assertNotIn("how_people_watch", self.stored())
        self.assertEqual(self.store(old_body), "t")
        self.assertNotIn("how_people_watch", self.stored())

    def test_service_only_rpc_and_owner_isolation_remain_enforced(self):
        self.assertEqual(sql("select has_function_privilege('authenticated','public.record_platform_insights(uuid,bigint,uuid,int,timestamptz,jsonb,text,int)','execute'),has_function_privilege('anon','public.store_creator_brain(uuid,jsonb,timestamptz)','execute');"), "f|f")
        self.assertEqual(self.record(), "t")
        self.assertEqual(sql(f"begin; set local role authenticated; set local request.jwt.claim.sub='{self.other}'; select count(*) from public.lynxr_post_insights where post_id={self.post}; rollback;"), "0")


if __name__ == "__main__":
    unittest.main()
