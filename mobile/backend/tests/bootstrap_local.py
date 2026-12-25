"""Apply checked-in contracts only to the explicitly named local Docker database.
Never reads environment files, links a hosted project, or obtains remote credentials.
"""

import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
CONTAINER = "supabase_db_lynxr-ios-local"


def sql(statement: str) -> str:
    p = subprocess.run(
        [
            "docker",
            "exec",
            "-i",
            CONTAINER,
            "psql",
            "-U",
            "postgres",
            "-d",
            "postgres",
            "-v",
            "ON_ERROR_STOP=1",
            "-q",
            "-At",
        ],
        input=statement,
        capture_output=True,
        text=True,
        check=False,
    )
    if p.returncode:
        raise RuntimeError(p.stderr)
    return p.stdout.strip()


def bootstrap():
    if sql("select to_regclass('public.lynxr_mobile_jobs') is not null") == "t":
        raise RuntimeError(
            "Already initialized: use a fresh disposable lynxr-ios-local stack."
        )
    for name in [
        "creator_tables.sql",
        "staff_gate.sql",
        "allowance_ledger.sql",
        "billing.sql",
        "billing_checkout_attempts.sql",
        "feedback_table.sql",
        "profiles.sql",
        "post_tracking.sql",
        "creator_brain.sql",
        "platform_insights.sql",
        "social_display.sql",
        "social_insight_writes.sql",
        "delete_account.sql",
    ]:
        source = (ROOT / "supabase" / name).read_text()
        if name == "staff_gate.sql":
            source = source.split("-- SEED.")[0]
        sql(source)
    for migration in sorted((ROOT / "mobile/backend/supabase/migrations").glob("*.sql")):
        sql(migration.read_text())
    print(
        "Local checked-in schema and mobile migration applied; queue remains disabled."
    )


if __name__ == "__main__":
    bootstrap()
