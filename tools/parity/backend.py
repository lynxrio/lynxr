"""Read-only compatibility probe against the named disposable local database."""
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CONTAINER = "supabase_db_lynxr-ios-local"


def query(statement):
    result = subprocess.run(
        ["docker", "exec", "-i", CONTAINER, "psql", "-U", "postgres", "-d",
         "postgres", "-v", "ON_ERROR_STOP=1", "-At"],
        input="begin read only;\n" + statement + "\nrollback;",
        capture_output=True, text=True, check=True,
    )
    return [line for line in result.stdout.splitlines()
            if line not in ("BEGIN", "ROLLBACK")]


def verify():
    contract = json.loads((ROOT / "shared/contracts.json").read_text())
    columns = json.loads(query("""
select json_object_agg(column_name, data_type) from information_schema.columns
where table_schema='public' and table_name='lynxr_creators';
""")[0])
    for name, kind in contract["ownerTable"]["columns"].items():
        if columns.get(name) != kind:
            raise RuntimeError("Incompatible creator column: " + name)
    if query("""
select relrowsecurity from pg_class where oid='public.lynxr_creators'::regclass;
""") != ["t"]:
        raise RuntimeError("Owner table RLS is disabled")
    for name, rpc in contract["rpc"].items():
        if rpc["availability"] != "required-web":
            continue
        rows = query(
            "select pg_get_function_result(oid), "
            "has_function_privilege('authenticated',oid,'execute') from pg_proc "
            "where oid=to_regprocedure('public." + name + "()');"
        )
        if rows != [rpc["returns"] + "|t"]:
            raise RuntimeError("Incompatible authenticated RPC: " + name)
    policies = query("""
select count(*) from pg_policies where schemaname='public'
and tablename='lynxr_creators' and roles @> array['authenticated']::name[]
and (qual like '%auth.uid()%' or with_check like '%auth.uid()%');
""")
    if int(policies[0]) < 3:
        raise RuntimeError("Expected owner RLS policies are absent")
    print("Local backend creator columns, owner RLS and authenticated entitlement RPCs passed.")


if __name__ == "__main__":
    verify()
