"""Actual PostgreSQL/RLS/CAS checks on the named disposable local DB only.

Every account, token-shaped string and count is synthetic. No provider traffic,
hosted migration, real authorization or model evaluation occurs.
"""
import copy
import json
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
import sys
import unittest
import uuid

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "mobile/backend/tests"))
from bootstrap_local import sql  # noqa: E402


def literal(value):
    return "'" + str(value).replace("'", "''") + "'"


def json_sql(value):
    return literal(json.dumps(value)) + "::jsonb"


def snapshot():
    return {"version": 1, "provider": "tiktok_display_v2", "observedAt": "2026-12-21T00:00:00.000Z",
            "account": {"followers": 0, "following": None, "likes": 3, "publicVideos": 1},
            "coverage": {"scope": "authorized_account_public_videos", "limit": 100, "pages": 1,
                         "hasMore": False, "statisticsAuthorized": True,
                         "fields": ["id", "create_time", "share_url", "video_description", "duration", "title", "view_count", "like_count", "comment_count", "share_count"]},
            "videos": [{"id": "7311000000000000001", "url": "https://www.tiktok.com/@fixture.creator/video/7311000000000000001",
                        "caption": "SYNTHETIC DATABASE FIXTURE", "publishedAt": "2026-12-20T00:00:00Z", "durationSeconds": 12,
                        "views": 0, "likes": None, "comments": 1, "shares": None}]}


class VaultFixture:
    @classmethod
    def setUpClass(cls):
        source = (ROOT / "supabase/social_display.sql").read_text()
        sql(source)
        sql(source)  # Idempotent source installation, never a schema reset.
        sql((ROOT / "supabase/creator_brain.sql").read_text())
        writes = (ROOT / "supabase/social_insight_writes.sql").read_text()
        sql(writes)
        sql(writes)

    def setUp(self):
        self.owner, self.other = str(uuid.uuid4()), str(uuid.uuid4())
        self.state, self.claim = uuid.uuid4().hex + uuid.uuid4().hex, str(uuid.uuid4())
        self.handle = "display." + uuid.uuid4().hex[:12]
        future = (datetime.now(timezone.utc) + timedelta(hours=2)).isoformat()
        self.fields = {"platform_user_id": "fixture-open-id", "token_cipher": "SYNTHETIC_ENCRYPTED_FORMAT_FIXTURE_ONLY",
                       "refresh_cipher": "SYNTHETIC_ENCRYPTED_REFRESH_FIXTURE_ONLY", "key_id": "display-v2:1234abcd",
                       "scopes": "user.info.basic,user.info.profile,video.list,user.info.stats",
                       "expires_at": future, "refresh_expires_at": future}
        platform = getattr(self,"platform","tiktok")
        api = getattr(self,"api","tiktok_display_v2")
        if platform == "instagram":
            self.fields.update(platform_user_id="17841400000000001",subject_hash=uuid.uuid4().hex+uuid.uuid4().hex,refresh_cipher=None,refresh_expires_at=None,
                               key_id="instagram-v25:1234abcd",scopes="instagram_business_basic,instagram_business_manage_insights")
        sql(f"""insert into auth.users(id,email) values
          ('{self.owner}','display-{self.owner}@example.invalid'),('{self.other}','display-{self.other}@example.invalid');
          insert into public.lynxr_profiles(creator_id,platform,handle,verified_at,status)
            values('{self.owner}','{platform}','{self.handle}',now(),'verified');
          insert into public.lynxr_oauth_states(state,creator_id,platform,handle,expires_at,provider_api,claim_id)
            values('{self.state}','{self.owner}','{platform}','{self.handle}',now()+interval '10 minutes','{api}','{self.claim}');""")

    def tearDown(self):
        sql(f"delete from auth.users where id in ('{self.owner}','{self.other}');")

    def complete(self):
        return sql(f"set role service_role; select public.complete_display_connect('{self.state}','{self.claim}',{json_sql(self.fields)});")

    def own_evidence(self, owner):
        output = sql(f"begin; set local role authenticated; set local request.jwt.claim.sub='{owner}'; select public.my_connected_account_evidence(); rollback;")
        return json.loads(output)


class DisplayVaultTests(VaultFixture, unittest.TestCase):
    def test_shape_validation_keeps_zero_null_and_rejects_extra_sensitive_payloads(self):
        good = snapshot()
        self.assertEqual(sql(f"select public.valid_display_snapshot({json_sql(good)})"), "t")
        bad = []
        for patch in [{"access_token": "MUST_NOT_ENTER_EVIDENCE"}, {"version": "1"}, {"observedAt": "not a date"}]:
            bad.append({**good, **patch})
        for key, value in [("views", "4"), ("likes", -1), ("url", "https://evil.test/?token=NO"), ("rawTranscript", "NO")]:
            v = copy.deepcopy(good)
            v["videos"][0][key] = value
            bad.append(v)
        v = copy.deepcopy(good)
        v["coverage"]["pages"] = 1.5
        bad.append(v)
        v = copy.deepcopy(good)
        v["coverage"]["statisticsAuthorized"] = False
        bad.append(v)
        v = copy.deepcopy(good)
        v["videos"] *= 2
        bad.append(v)
        for value in bad:
            with self.subTest(value=value):
                self.assertEqual(sql(f"select public.valid_display_snapshot({json_sql(value)})"), "f")

    def test_atomic_completion_is_single_use_and_owner_read_contains_no_grant(self):
        self.assertEqual(self.complete(), "t")
        self.assertEqual(self.complete(), "f")
        sql(f"update public.lynxr_platform_tokens set provider_snapshot={json_sql(snapshot())} where creator_id='{self.owner}';")
        own = self.own_evidence(self.owner)
        self.assertEqual(own["accounts"][0]["snapshot"], snapshot())
        self.assertEqual(self.own_evidence(self.other), {"version": 1, "accounts": []})
        summary = json.loads(sql(f"begin; set local role authenticated; set local request.jwt.claim.sub='{self.owner}'; select public.my_insights(); rollback;"))
        self.assertEqual(summary["connected"][0]["provider_api"], "tiktok_display_v2")
        self.assertEqual(set(summary["connected"][0]), {"platform", "handle", "since", "status", "provider_api"})
        foreign = json.loads(sql(f"begin; set local role authenticated; set local request.jwt.claim.sub='{self.other}'; select public.my_insights(); rollback;"))
        self.assertEqual(foreign["connected"], [])
        serialized = json.dumps(own)
        for private in ["token_cipher", "refresh_cipher", "grant_revision", "platform_user_id", "SYNTHETIC_ENCRYPTED", "fixture-open-id", "scopes"]:
            self.assertNotIn(private, serialized)
        self.assertEqual(sql("select has_column_privilege('authenticated','public.lynxr_platform_tokens','provider_snapshot','select'),has_function_privilege('authenticated','public.complete_display_connect(text,uuid,jsonb)','execute'),has_function_privilege('anon','public.my_connected_account_evidence()','execute');"), "f|f|f")

    def test_disconnect_cancels_an_already_claimed_callback(self):
        self.assertEqual(sql(f"set role service_role; select public.revoke_insights('{self.owner}','tiktok','{self.handle}');"), "0")
        self.assertEqual(self.complete(), "f")
        self.assertEqual(sql(f"select count(*) from public.lynxr_platform_tokens where creator_id='{self.owner}'"), "0")

    def test_profile_removal_or_lost_verification_refuses_completion(self):
        sql(f"update public.lynxr_profiles set verified_at=null where creator_id='{self.owner}';")
        self.assertEqual(self.complete(), "f")
        sql(f"delete from public.lynxr_profiles where creator_id='{self.owner}';")
        self.assertEqual(self.complete(), "f")

    def test_real_concurrent_callbacks_only_one_can_commit(self):
        with ThreadPoolExecutor(max_workers=2) as pool:
            outcomes = list(pool.map(lambda _: self.complete(), range(2)))
        self.assertEqual(sorted(outcomes), ["f", "t"])
        self.assertEqual(sql(f"select count(*) from public.lynxr_platform_tokens where creator_id='{self.owner}'"), "1")

    def test_real_concurrent_refresh_claims_and_stale_revision_never_overwrite(self):
        self.assertEqual(self.complete(), "t")
        revision = sql(f"select grant_revision from public.lynxr_platform_tokens where creator_id='{self.owner}'")

        def claim(_):
            return sql(f"update public.lynxr_platform_tokens set refresh_state='refreshing',refresh_attempt=gen_random_uuid() where creator_id='{self.owner}' and grant_revision='{revision}' and refresh_state='idle' returning grant_revision;")
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(claim, range(2)))
        self.assertEqual(sum(bool(v) for v in results), 1)
        changed = str(uuid.uuid4())
        sql(f"update public.lynxr_platform_tokens set grant_revision='{changed}' where creator_id='{self.owner}'")
        stale = sql(f"update public.lynxr_platform_tokens set provider_snapshot={json_sql(snapshot())} where creator_id='{self.owner}' and grant_revision='{revision}' returning grant_revision")
        self.assertEqual(stale, "")

    def test_conditional_grant_deletion_purges_private_evidence_not_public_observations(self):
        self.assertEqual(self.complete(), "t")
        sql(f"update public.lynxr_platform_tokens set provider_snapshot={json_sql(snapshot())} where creator_id='{self.owner}';")
        post = sql(f"insert into public.lynxr_posts(creator_id,platform,handle,url,canonical_url,views) values('{self.owner}','tiktok','{self.handle}','https://www.tiktok.com/@{self.handle}/video/1','https://www.tiktok.com/@{self.handle}/video/1',7) returning id")
        with self.assertRaises(RuntimeError):
            sql(f"insert into public.lynxr_post_insights(post_id,creator_id,platform,day,avg_watch_ms) values({post},'{self.owner}','tiktok',0,123);")
        sql(f"delete from public.lynxr_platform_tokens where creator_id='{self.owner}';")
        self.assertEqual(self.own_evidence(self.owner), {"version": 1, "accounts": []})
        self.assertEqual(sql(f"select count(*) from public.lynxr_post_insights where creator_id='{self.owner}'"), "0")
        self.assertEqual(sql(f"select views,insights_state from public.lynxr_posts where id={post}"), "7|no_token")


class InstagramVaultTests(VaultFixture, unittest.TestCase):
    platform="instagram"
    api="instagram_graph_v25"

    def complete(self):
        return sql(f"set role service_role; select public.complete_insights_connect('{self.state}','{self.claim}','instagram_graph_v25',{json_sql(self.fields)});")

    def revision(self):
        return sql(f"select grant_revision from public.lynxr_platform_tokens where creator_id='{self.owner}';")

    def revoke(self, revision, before=None):
        cutoff = literal(before) + "::timestamptz" if before else "null"
        return sql(f"set role service_role; select public.revoke_insights_revision('{self.owner}','instagram','{self.handle}','{revision}',{cutoff});")

    def test_completion_is_family_bound_single_use_and_private(self):
        self.assertEqual(sql(f"set role service_role; select public.complete_display_connect('{self.state}','{self.claim}',{json_sql(self.fields)});"), "f")
        self.assertEqual(self.complete(), "t")
        self.assertEqual(self.complete(), "f")
        self.assertEqual(sql(f"select provider_api,refresh_cipher is null,refresh_expires_at is null from public.lynxr_platform_tokens where creator_id='{self.owner}';"), "instagram_graph_v25|t|t")
        self.assertEqual(self.own_evidence(self.owner), {"version": 1, "accounts": []})
        self.assertEqual(sql("select has_function_privilege('authenticated','public.complete_insights_connect(text,uuid,text,jsonb)','execute'),has_function_privilege('authenticated','public.revoke_insights_revision(uuid,text,text,uuid,timestamptz)','execute');"), "f|f")

    def test_two_real_callbacks_complete_once_and_reset_the_existing_lane_atomically(self):
        sql(f"insert into public.lynxr_posts(creator_id,platform,handle,url,canonical_url,insights_state,insights_fails) values('{self.owner}','instagram','{self.handle}','https://www.instagram.com/reel/SYNTHETIC/','https://www.instagram.com/reel/SYNTHETIC/','failed',3);")
        with ThreadPoolExecutor(max_workers=2) as pool:
            outcomes = list(pool.map(lambda _: self.complete(), range(2)))
        self.assertEqual(sorted(outcomes), ["f", "t"])
        self.assertEqual(sql(f"select insights_state,insights_fails from public.lynxr_posts where creator_id='{self.owner}';"), "pending|0")

    def test_cancelled_or_unverified_profile_cannot_complete(self):
        sql(f"update public.lynxr_profiles set verified_at=null where creator_id='{self.owner}';")
        self.assertEqual(self.complete(), "f")
        sql(f"update public.lynxr_profiles set verified_at=now() where creator_id='{self.owner}';")
        self.assertEqual(sql(f"set role service_role; select public.revoke_insights('{self.owner}','instagram','{self.handle}');"), "0")
        self.assertEqual(self.complete(), "f")
        self.assertEqual(sql(f"select count(*) from public.lynxr_platform_tokens where creator_id='{self.owner}';"), "0")

    def test_unknown_fields_wrong_family_and_missing_permissions_cannot_persist(self):
        good = dict(self.fields)
        for patch in [{"key_id":"display-v2:1234abcd"}, {"refresh_cipher":"MUST_NOT_EXIST"},
                      {"platform_user_id":"unsafe identifier"}, {"raw_token":"MUST_NOT_EXIST"},
                      {"scopes":"instagram_business_basic"}]:
            self.fields = {**good, **patch}
            with self.subTest(patch=patch), self.assertRaises(RuntimeError):
                self.complete()
            self.assertEqual(sql(f"select count(*) from public.lynxr_platform_tokens where creator_id='{self.owner}';"), "0")
        self.fields = good
        self.assertEqual(self.complete(), "t")

    def test_conditional_revoke_preserves_new_revision_and_later_authorization(self):
        self.assertEqual(self.complete(), "t")
        old = self.revision()
        newer = str(uuid.uuid4())
        sql(f"update public.lynxr_platform_tokens set grant_revision='{newer}' where creator_id='{self.owner}';")
        self.assertEqual(self.revoke(old), "0")
        past = (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat()
        self.assertEqual(self.revoke(newer, past), "0")
        future = (datetime.now(timezone.utc) + timedelta(hours=2)).isoformat()
        early, late = uuid.uuid4().hex*2, uuid.uuid4().hex*2
        sql(f"insert into public.lynxr_oauth_states(state,creator_id,platform,handle,expires_at,created_at,provider_api) values "
            f"('{early}','{self.owner}','instagram','{self.handle}',now()+interval '5 hours',now()-interval '1 hour','instagram_graph_v25'),"
            f"('{late}','{self.owner}','instagram','{self.handle}',now()+interval '5 hours',now()+interval '3 hours','instagram_graph_v25');")
        self.assertEqual(self.revoke(newer, future), "1")
        self.assertEqual(sql(f"select state from public.lynxr_oauth_states where creator_id='{self.owner}';"), late)
        self.assertEqual(self.revoke(newer, future), "0")

    def test_conditional_deletion_erases_private_figures_and_retains_separate_public_observations(self):
        self.assertEqual(self.complete(), "t")
        post = sql(f"insert into public.lynxr_posts(creator_id,platform,handle,url,canonical_url,views) values('{self.owner}','instagram','{self.handle}','https://www.instagram.com/reel/SYNTHETIC/','https://www.instagram.com/reel/SYNTHETIC/',7) returning id;")
        fields={"avg_watch_ms":120,"total_watch_ms":None,"finished_rate":None,"skipped_3s_rate":None,"reach":None,"sources":None}
        self.assertEqual(sql(f"set role service_role; select public.record_platform_insights('{self.owner}',{post},'{self.revision()}',0,now(),{json_sql(fields)});"),"t")
        self.assertEqual(self.revoke(self.revision()), "1")
        self.assertEqual(sql(f"select count(*) from public.lynxr_post_insights where creator_id='{self.owner}';"), "0")
        self.assertEqual(sql(f"select views,insights_state from public.lynxr_posts where creator_id='{self.owner}';"), "7|no_token")


if __name__ == "__main__":
    unittest.main()
