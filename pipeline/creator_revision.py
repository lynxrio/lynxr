"""Creator JSON revision protocol. No credentials, network or model calls.

Conformance is shared with shared/product.js; database updated_at is the CAS
precondition. Callers retain their baseline until a write is acknowledged.
"""
from copy import deepcopy
from urllib.parse import quote


class CreatorRevisionConflict(RuntimeError):
    pass


MISSING = object()


def same(a, b):
    if isinstance(a, (int, float)) and not isinstance(a, bool) and isinstance(b, (int, float)) and not isinstance(b, bool):
        return a == b  # JSON has one number type; bool remains distinct.
    if type(a) is not type(b):
        return False
    if isinstance(a, dict):
        return a.keys() == b.keys() and all(same(a[k], b[k]) for k in a)
    if isinstance(a, list):
        return len(a) == len(b) and all(same(x, y) for x, y in zip(a, b))
    return a == b


def merge_revision(base, local, remote):
    if same(local, base):
        return deepcopy(remote) if remote is not MISSING else MISSING
    if same(remote, base) or same(local, remote):
        return deepcopy(local) if local is not MISSING else MISSING
    if all(isinstance(v, dict) for v in (base, local, remote)):
        result = {}
        for key in dict.fromkeys([*base, *local, *remote]):
            value = merge_revision(*(v.get(key, MISSING) for v in (base, local, remote)))
            if value is not MISSING:
                result[key] = value
        return result
    arrays = (base, local, remote)
    if all(isinstance(a, list) and all(isinstance(v, dict) and isinstance(v.get("id"), str) and v["id"] for v in a)
           and len({v["id"] for v in a}) == len(a) for a in arrays):
        maps = [{v["id"]: v for v in a} for a in arrays]
        values = {}
        for identity in dict.fromkeys([*maps[0], *maps[1], *maps[2]]):
            value = merge_revision(*(m.get(identity, MISSING) for m in maps))
            if value is not MISSING:
                values[identity] = value
        retained = [v["id"] for v in base if v["id"] in values]
        lo, ro = ([v["id"] for v in a if v["id"] in retained] for a in (local, remote))
        lc, rc = lo != retained, ro != retained
        if lc and rc and lo != ro:
            raise CreatorRevisionConflict("Concurrent array reorders")
        primary, secondary = (local, remote) if lc else (remote, local)
        identities = [v["id"] for v in primary if v["id"] in values]
        for i in range(len(secondary) - 1, -1, -1):
            identity = secondary[i]["id"]
            if identity not in values or identity in identities:
                continue
            neighbor = next((v["id"] for v in secondary[i + 1:] if v["id"] in identities), None)
            identities.insert(identities.index(neighbor) if neighbor is not None else len(identities), identity)
        return [values[identity] for identity in identities]
    raise CreatorRevisionConflict("Concurrent creator edits")


def merge_creator_revision(base, local, remote):
    if not all(isinstance(v, dict) for v in (base, local, remote)):
        raise CreatorRevisionConflict("Invalid creator document")
    result = merge_revision(*({k: x for k, x in v.items() if k != "updatedAt"} for v in (base, local, remote)))
    if "updatedAt" in remote:
        result["updatedAt"] = deepcopy(remote["updatedAt"])
    return result


def update_creator(sb, key, cid, mutate, attempts=4):
    """Retry narrow intent against a new row after each lost timestamp race.

    Missing/deleted owners are never recreated by a background worker.
    ``mutate`` operates on a fresh private copy and returns False for a no-op.
    """
    path = f"/rest/v1/lynxr_creators?id=eq.{quote(str(cid), safe='')}"
    for _ in range(attempts):
        rows = sb(key, path + "&select=id,data,updated_at")
        if not rows:
            return None
        row = rows[0]
        if len(rows) != 1 or row.get("id") != cid or not row.get("updated_at") or not isinstance(row.get("data"), dict):
            raise CreatorRevisionConflict("Incompatible creator revision")
        fresh = deepcopy(row["data"])
        if mutate(fresh) is False:
            return row
        saved = sb(key, path + "&updated_at=eq." + quote(row["updated_at"], safe='') + "&select=id,data,updated_at",
                   method="PATCH", body={"data": fresh}, prefer="return=representation")
        if saved == []:
            continue
        if not isinstance(saved, list) or len(saved) != 1 or saved[0].get("id") != cid or not saved[0].get("updated_at"):
            raise CreatorRevisionConflict("Creator save was not acknowledged")
        return saved[0]
    raise CreatorRevisionConflict("Creator revision changed repeatedly")
