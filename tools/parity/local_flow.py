"""Disposable, real local Auth/RLS test; never resets existing users or data."""
import importlib.util
import json
import os
import secrets
import subprocess
import uuid
import sys
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError

ROOT = Path(__file__).resolve().parents[2]
LOCAL = "http://127.0.0.1:54421"
STAGE = "local-configuration"


def run():
    global STAGE
    spec = importlib.util.spec_from_file_location("parity_local_env", ROOT / "mobile/tools/local_env.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    status = module.local_status()
    if status["API_URL"] != LOCAL:
        raise RuntimeError("Refusing a nonlocal backend")
    # Existing social contracts, installed only in this explicitly named disposable DB.
    # Reuse the production source files; no provider secrets, requests or rollout.
    for schema in ("profiles.sql", "post_tracking.sql", "creator_brain.sql", "platform_insights.sql", "social_display.sql", "social_insight_writes.sql"):
        subprocess.run(["docker", "exec", "-i", "supabase_db_lynxr-ios-local", "psql", "-U", "postgres", "-d", "postgres",
                        "-v", "ON_ERROR_STOP=1", "-q", "-At"], input=(ROOT / "supabase" / schema).read_text(),
                       text=True, capture_output=True, check=True)
    password = secrets.token_urlsafe(30)
    suffix = uuid.uuid4().hex[:12]
    emails = ["parity-" + suffix + "-" + role + "@example.invalid" for role in ("a", "b")]
    created = []

    def admin(path, method, body=None, prefer=None):
        payload = json.dumps(body).encode() if body else None
        headers = {"apikey": status["SERVICE_ROLE_KEY"], "Authorization": "Bearer " + status["SERVICE_ROLE_KEY"],
                   "Content-Type": "application/json"}
        if prefer:
            headers["Prefer"] = prefer
        with urlopen(Request(LOCAL + path, data=payload, method=method, headers=headers), timeout=15) as response:
            raw = response.read()
            return json.loads(raw) if raw else None

    try:
        for email in emails:
            STAGE = "local-auth-fixture-creation"
            user = admin("/auth/v1/admin/users", "POST", {"email": email, "password": password, "email_confirm": True})
            created.append(user["id"])
            data = {"name": "Disposable parity fixture", "fixtureProvenance": "Synthetic fixture; no provider generation",
                    "brands": [{"id": "fixture-brand", "name": "Fixture brand"}],
                    "adaptations": [{"id": "fixture-script", "brandId": "fixture-brand", "status": "done",
                                     "adaptation": {"hook": "Original fixture", "beats": [{"t": "0–3s", "say": "Fixture"}], "cta": "End"}}]}
            STAGE = "local-creator-fixture-seed"
            statement = "insert into public.lynxr_creators(id,data) values ('" + user["id"] + "','" + json.dumps(data).replace("'", "''") + "'::jsonb);"
            subprocess.run(["docker", "exec", "-i", "supabase_db_lynxr-ios-local", "psql", "-U", "postgres", "-d", "postgres",
                            "-v", "ON_ERROR_STOP=1", "-At"], input=statement, text=True, capture_output=True, check=True)
        env = {**os.environ, "LYNXR_PARITY_LOCAL_URL": LOCAL, "LYNXR_PARITY_LOCAL_KEY": status["PUBLISHABLE_KEY"],
               "LYNXR_PARITY_FIXTURE_PASSWORD": password, "LYNXR_PARITY_FIXTURE_A": emails[0], "LYNXR_PARITY_FIXTURE_B": emails[1]}
        STAGE = "local-sdk-flow"
        result = subprocess.run([str(ROOT / "mobile/node_modules/.bin/tsx"), str(ROOT / "tools/parity/local_flow.ts")], cwd=ROOT, env=env)
        if result.returncode:
            raise RuntimeError("Local parity test failed")
        STAGE = "local-synthetic-worker-contract"
        # A disposable contract processor, not AI output or production proof.
        # It exercises the actual worker revision helper without any model,
        # provider fetch, charge or refund. Fixtures are removed below.
        sys.path.insert(0, str(ROOT / "pipeline"))
        from creator_revision import update_creator
        from urllib.parse import quote
        raced = False
        def worker_rest(key, path, method="GET", body=None, prefer=None):
            nonlocal raced
            if method == "PATCH" and not raced:
                raced = True
                current = admin("/rest/v1/lynxr_creators?id=eq." + created[0] + "&select=id,data,updated_at", "GET")[0]
                changed = {**current["data"], "name": "Concurrent fixture profile"}
                conditional = "/rest/v1/lynxr_creators?id=eq." + created[0] + "&updated_at=eq." + quote(current["updated_at"], safe="")
                admin(conditional, "PATCH", {"data": changed}, "return=representation")
            return admin(path, method, body, prefer)
        def synthetic_completion(data):
            job = next(job for job in data["adaptations"] if job["id"] == "fixture-generation-request")
            if job["status"] != "queued":
                raise RuntimeError("Unexpected fixture status")
            job.update(status="done", contractFixture="synthetic; no inference",
                       adaptation={"hook": "Authored contract fixture; not AI generated", "beats": [{"say": "Synthetic fixture words"}]})
        saved = update_creator(worker_rest, None, created[0], synthetic_completion)
        if not raced or saved["data"]["name"] != "Concurrent fixture profile":
            raise RuntimeError("Synthetic worker revision did not retain the concurrent edit")
        STAGE = "local-native-synthetic-result"
        verified = subprocess.run([str(ROOT / "mobile/node_modules/.bin/tsx"), str(ROOT / "tools/parity/local_flow.ts")],
                                  cwd=ROOT, env={**env, "LYNXR_PARITY_VERIFY_GENERATION_RESULT": "1"})
        if verified.returncode:
            raise RuntimeError("Native result verification failed")
    finally:
        for owner in created:
            STAGE = "local-fixture-cleanup"
            admin("/auth/v1/admin/users/" + owner, "DELETE")


if __name__ == "__main__":
    try:
        run()
    except Exception as error:
        detail = "HTTP " + str(error.code) if isinstance(error, HTTPError) else type(error).__name__
        raise SystemExit("Local parity flow failed at " + STAGE + " (" + detail + "); no credentials or raw Auth responses logged.")
