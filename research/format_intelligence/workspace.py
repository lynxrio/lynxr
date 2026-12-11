"""Owner-scoped manual preparations. No inference or production creator writes."""

import json
import os
import sqlite3
import uuid
from contextlib import closing
from datetime import UTC, datetime
from pathlib import Path

from pipeline import script_checks
from research.quant_lab.data import canonical, sha


class Workspace:
    def __init__(self, path):
        self.path = Path(path).expanduser().resolve()
        if any((p / ".git").exists() for p in (self.path.parent, *self.path.parents)):
            raise ValueError("Private workspace must be outside Git")
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute(
                "CREATE TABLE IF NOT EXISTS preparations(id TEXT PRIMARY KEY, owner TEXT NOT NULL, payload TEXT NOT NULL)"
            )
        os.chmod(self.path, 0o600)

    def list(self, owner):
        with closing(sqlite3.connect(self.path)) as db, db:
            return [
                json.loads(p[0])
                for p in db.execute(
                    "SELECT payload FROM preparations WHERE owner=? ORDER BY id",
                    (owner,),
                )
            ]

    def save(self, owner, request, catalog, brands):
        if (
            set(request) != {"candidate_id", "brand_id", "script", "acknowledged"}
            or request["acknowledged"] is not True
        ):
            raise ValueError("Confirm this research-only manual preparation")
        candidate = catalog.candidate("educational-reels", request["candidate_id"])
        brand = next((b for b in brands if b["id"] == request["brand_id"]), None)
        if not candidate or not candidate["preparation_allowed"] or not brand:
            raise ValueError("Eligible source and owned brand required")
        script = request["script"]
        if not isinstance(script, dict):
            raise TypeError("Authored script object required")

        def text(v):
            if not isinstance(v, str) or not 0 < len(v.strip()) <= 3000:
                raise ValueError(
                    "Write your own script; no automatic generation is enabled"
                )
            return v.strip()

        hook, cta = text(script.get("hook")), text(script.get("cta"))
        raw = script.get("beats")
        if not isinstance(raw, list) or not 1 <= len(raw) <= 12:
            raise ValueError("One to twelve authored beats required")
        beats, cursor = [], 0
        for b in raw:
            if not isinstance(b, dict):
                raise TypeError("Authored beat object required")
            seconds = b.get("seconds")
            if type(seconds) not in (int, float) or not 1 <= seconds <= 60:
                raise ValueError("Specify your own target seconds, 1–60 per beat")
            beats.append(
                {
                    "t": f"{cursor:g}-{cursor + seconds:g}s",
                    "say": text(b.get("say")),
                    "do": text(b.get("do")),
                    "show": "",
                }
            )
            cursor += seconds
        identifier = str(uuid.uuid4())
        created = datetime.now(UTC).isoformat()
        provenance = {
            "evidence_type": "historical_research_reference_with_user_authored_script",
            "candidate": candidate,
            "original_structure": candidate["structure"],
            "source_beats": None,
            "source_transcript": None,
            "media_processing_allowed": False,
            "generation_authorized": False,
            "authored_timing_not_source_timing": True,
        }
        adaptation = {
            "id": identifier,
            "status": "done",
            "addedAt": created,
            "title": f"{brand['name']} · {candidate['structure']['hook']} opening",
            "brandId": brand["id"],
            "brandName": brand["name"],
            "format": {"name": candidate["name"]},
            "noteKind": "manual_research_preparation",
            "note": "Your authored script, informed by published global annotations. No model generation or copied source dialogue.",
            "formatEvidence": provenance,
            "adaptation": {
                "delivery": "spoken",
                "hook": hook,
                "beats": beats,
                "cta": cta,
                "caption": "",
            },
        }
        diagnostics = {
            "spoken_words": script_checks.shown_words(adaptation["adaptation"]),
            "hook_repeated": script_checks.hook_repeated(adaptation["adaptation"]),
            "cta_repeated": script_checks.cta_repeated(adaptation["adaptation"]),
            "human_review": [
                "Product claims, source permission and speaking feasibility require review."
            ],
            "quality_score": None,
        }
        result = {
            "version": "historical-format-preparation-v1",
            "id": identifier,
            "owner_id": owner,
            "created_at": created,
            "brand": brand,
            "catalog_sha256": catalog.digest,
            "provenance": provenance,
            "adaptation": adaptation,
            "diagnostics": diagnostics,
            "production_job": False,
            "provider_calls": 0,
        }
        result["sha256"] = sha(canonical(result).encode())
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute(
                "INSERT INTO preparations VALUES(?,?,?)",
                (identifier, owner, canonical(result)),
            )
        return result
