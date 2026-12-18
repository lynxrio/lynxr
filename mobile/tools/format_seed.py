"""Seed one synthetic brand through the existing owner RPC on the named LOCAL stack."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend/tests"))
from bootstrap_local import sql

uid = sql("select id from auth.users where email='ios-local@example.invalid'")
if not uid:
    raise SystemExit("Run the disposable local account seed first.")
sql(
    f"begin; set local role authenticated; set local request.jwt.claim.sub='{uid}'; select public.mobile_create_brand('11000000-0000-4000-8000-000000000012','Studio Test Brand','Synthetic demonstration brand. No verified product claims.'); commit;"
)
print(
    "Synthetic local brand ready through the owner RPC. No creator JSON mutation or paid processing."
)
