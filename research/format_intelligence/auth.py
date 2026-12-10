"""Local Supabase Auth and owner reads only. No remote origins or redirects."""

import json
import re
import subprocess
import urllib.error
import urllib.request


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *_args, **_kwargs):
        raise ValueError("Auth redirects are prohibited")


class LocalAuth:
    def __init__(self, origin, public_key):
        if origin != "http://127.0.0.1:54421" or not public_key.startswith(
            ("sb_publishable_", "eyJ")
        ):
            raise ValueError("Only the approved isolated local Auth origin is allowed")
        self.origin, self.key = origin, public_key
        self.opener = urllib.request.build_opener(NoRedirect)

    @classmethod
    def from_local_stack(cls, mobile_backend):
        status = subprocess.run(
            [
                "npm",
                "exec",
                "--yes",
                "--package",
                "supabase@3.4.0",
                "--",
                "supabase",
                "status",
                "--workdir",
                str(mobile_backend),
            ],
            check=True,
            capture_output=True,
            text=True,
        )
        data = json.loads(status.stdout)
        return cls(data["API_URL"], data["PUBLISHABLE_KEY"])

    def request(self, path, token=None, body=None):
        creator_read = re.fullmatch(
            r"/rest/v1/lynxr_creators\?select=id,data&id=eq\.[0-9a-f-]{36}", path
        )
        permitted = (
            (
                path == "/auth/v1/token?grant_type=password"
                and isinstance(body, dict)
                and set(body) == {"email", "password"}
            )
            or (path == "/auth/v1/user" and body is None)
            or (creator_read and body is None)
            or (path == "/rest/v1/rpc/mobile_snapshot" and body == {})
        )
        if not permitted:
            raise ValueError("Only password sign-in and fixed owner reads are allowed")
        headers = {"apikey": self.key, "Content-Type": "application/json"}
        if token:
            headers["Authorization"] = "Bearer " + token
        try:
            req = urllib.request.Request(
                self.origin + path,
                data=json.dumps(body).encode() if body is not None else None,
                headers=headers,
            )
            with self.opener.open(req, timeout=5) as response:
                return json.load(response)
        except (urllib.error.URLError, ValueError, KeyError):
            raise PermissionError(
                "Sign in to your isolated research workspace"
            ) from None

    def login(self, email, password):
        if (
            not isinstance(email, str)
            or not email.endswith("@example.invalid")
            or not isinstance(password, str)
        ):
            raise PermissionError("Only approved isolated example accounts are enabled")
        result = self.request(
            "/auth/v1/token?grant_type=password",
            body={"email": email, "password": password},
        )
        self.user(result["access_token"])
        return result["access_token"]

    def user(self, token):
        result = self.request("/auth/v1/user", token)
        if result.get("is_anonymous") or not result.get("email", "").endswith(
            "@example.invalid"
        ):
            raise PermissionError("An isolated research account is required")
        return result["id"]

    def brands(self, token, owner):
        import uuid

        owner = str(uuid.UUID(owner))
        rows = self.request(
            "/rest/v1/lynxr_creators?select=id,data&id=eq." + owner, token
        )
        if any(r["id"] != owner for r in rows):
            raise PermissionError("Account mismatch")
        # This STABLE owner-scoped RPC only reads; its allowance function is also STABLE.
        snapshot = self.request("/rest/v1/rpc/mobile_snapshot", token, {})
        candidates = [b for r in rows for b in (r.get("data") or {}).get("brands", [])]
        candidates += snapshot.get("brands", [])
        brands = {}
        for b in candidates:
            if (
                isinstance(b, dict)
                and isinstance(b.get("id"), str)
                and isinstance(b.get("name"), str)
            ):
                brands[b["id"]] = {
                    "id": b["id"],
                    "name": b["name"],
                    "description": b.get("description", ""),
                }
        return list(brands.values())
