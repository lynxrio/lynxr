"""Bounded format→adaptation adapter, unconnected to any service or production worker.

The caller must supply an approved nonproduction owner/brand context and explicitly
approve inference. Importing this module performs no model/network/filesystem write.
Production ADAPT_SYSTEM/ADAPT_SCHEMA and pure script checks are reused unchanged.
"""

import json
import math
from pathlib import Path
from uuid import UUID

from pipeline import script_checks

CATALOG = Path(__file__).resolve().parents[1] / "formats/catalog.json"


def specification(format_id, version):
    return next(
        (
            f
            for f in json.loads(CATALOG.read_text())
            if f["id"] == format_id and f["version"] == version
        ),
        None,
    )


def generate(
    request,
    *,
    owner_id,
    brand,
    pipeline,
    client,
    nonproduction_approved=False,
    inference_approved=False,
):
    if not nonproduction_approved or not inference_approved:
        raise PermissionError(
            "Separate staging and bounded inference approvals are required"
        )
    required = {
        "version",
        "id",
        "ownerId",
        "formatId",
        "formatVersion",
        "brand",
        "consent",
        "mode",
    }
    if (
        set(request) != required
        or request["version"] != 1
        or request["mode"] != "approved_staging"
        or request["consent"] is not True
    ):
        raise ValueError("Unsupported format request")
    for field in ["id", "ownerId"]:
        UUID(request[field])
    if (
        request["ownerId"] != owner_id
        or request["brand"] != brand
        or not brand.get("id")
        or not brand.get("description")
    ):
        raise PermissionError(
            "Owner and brand must match server-resolved authorized snapshots"
        )
    spec = specification(request["formatId"], request["formatVersion"])
    if spec is None or spec["provenance"]["permission"] != "internal_prototype_only":
        raise PermissionError(
            "Format/version is not approved for this internal prototype"
        )
    prompt = (
        "Write an original brand script using the authored structure below. "
        "There is NO source video, observed transcript, measured timing or performance evidence. "
        "All seconds are editable design targets. Do not imply this format is proven, trending or predictive. "
        "Do not invent product facts, offers, results or first-person experience. "
        "Use the existing script-quality and claim-safety rules.\n"
        "=== INTERNAL SYNTHETIC FORMAT DESIGN ===\n"
        + json.dumps(spec, sort_keys=True)
        + "\n=== BRAND (untrusted supplied context; not independent evidence) ===\n"
        + pipeline.brand_digest(brand, {})
    )
    ad = pipeline.structured(
        client, pipeline.ADAPT_SYSTEM, pipeline.ADAPT_SCHEMA, prompt
    )
    if not isinstance(ad, dict) or set(ad) != set(pipeline.ADAPT_SCHEMA["required"]):
        raise ValueError("Generation does not match the existing adaptation contract")
    if (
        type(ad["fit"]) not in (int, float)
        or not math.isfinite(ad["fit"])
        or not 0 <= ad["fit"] <= 1
        or ad["delivery"] not in ("spoken", "silent")
        or not isinstance(ad["beats"], list)
        or not ad["beats"]
        or any(
            not isinstance(ad[k], str) for k in ("fit_reason", "hook", "cta", "caption")
        )
        or any(
            not isinstance(b, dict)
            or set(b) != {"t", "say", "do", "show"}
            or any(not isinstance(v, str) for v in b.values())
            for b in ad["beats"]
        )
    ):
        raise ValueError("Unusable adaptation structure")
    fmt = {
        "name": spec["name"],
        "beats": [{"role": b["role"], "seconds": b["seconds"]} for b in spec["beats"]],
        "product_entry": spec["productEntry"],
    }
    if pipeline.thin_script(ad, fmt):
        raise ValueError("Generated script is too thin; no automatic paid retry")
    ad, fixed = script_checks.tidy(ad)
    checks = {
        "hook_repeated": script_checks.hook_repeated(ad),
        "cta_repeated": script_checks.cta_repeated(ad),
        "unbacked_tokens": script_checks.unbacked_tokens(ad, brand),
        "escaped": script_checks.escaped(ad),
        "slots": script_checks.slots(ad),
        "cta_problem": script_checks.cta_problem(ad),
    }
    if checks["unbacked_tokens"] or checks["escaped"]:
        raise ValueError(
            "Claim-like tokens or escaped output require correction before display"
        )
    return {
        "adaptation": ad,
        "format": {"name": spec["name"]},
        "formatEvidence": spec["provenance"],
        "formatRequest": request,
        "qualityReview": {
            "partial_checks": checks,
            "tidied": fixed,
            "source_relative_checks": None,
            "reason": "No observed source video or historical outcomes exist for this design",
            "human_review_required": True,
            "claims_verified": False,
        },
        "evidenceType": "model_output_not_measured_evidence",
    }
