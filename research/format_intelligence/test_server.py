"""Real HTTP boundaries, offline Auth doubles, and read-only request contracts."""

import copy
import http.client
import json
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch

from . import test_engine
from .auth import LocalAuth, NoRedirect
from .server import create_server
from .workspace import Workspace


class FakeAuth:
    def login(self, email, password):
        if (
            email not in ("a@example.invalid", "b@example.invalid")
            or password != "offline"
        ):
            raise PermissionError()
        return email[0]

    def user(self, token):
        if token not in ("a", "b"):
            raise PermissionError()
        return token

    def brands(self, token, owner):
        assert token == owner
        return [{"id": owner, "name": "Owned brand", "description": "Science"}]


class HTTPTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.catalog = test_engine.EngineTests().catalog()
        self.server = create_server(
            self.catalog,
            FakeAuth(),
            Workspace(Path(self.directory.name) / "workspace.sqlite"),
            0,
        )
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.origin = "http://127.0.0.1:" + str(self.server.server_port)

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()
        self.directory.cleanup()

    def request(self, path, token=None, body=None, **extra):
        headers = {"Origin": self.origin, **extra}
        if token:
            headers["Authorization"] = "Bearer " + token
        if body is not None:
            headers["Content-Type"] = "application/json"
        c = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=3)
        c.request(
            "GET" if body is None else "POST",
            path,
            json.dumps(body) if body is not None else None,
            headers,
        )
        r = c.getresponse()
        payload = r.read()
        status = r.status
        response_headers = dict(r.getheaders())
        c.close()
        return status, payload, response_headers

    def test_shell_is_public_data_is_authenticated_and_raw_files_absent(self):
        self.assertEqual(self.request("/")[0], 200)
        self.assertEqual(self.request("/api/intelligence")[0], 401)
        self.assertEqual(self.request("/catalog.sqlite", "a")[0], 404)
        self.assertEqual(self.request("/../catalog.sqlite", "a")[0], 404)

    def test_cross_origin_dns_rebinding_and_unknown_routes(self):
        self.assertEqual(
            self.request("/api/intelligence", "a", Origin="https://other.invalid")[0],
            401,
        )
        self.assertEqual(
            self.request("/api/intelligence", "a", Host="other.invalid")[0], 401
        )
        self.assertEqual(
            self.request("/api/intelligence", "a", **{"Sec-Fetch-Site": "cross-site"})[
                0
            ],
            401,
        )
        self.assertEqual(
            self.request("/api/proxy?url=https://other.invalid", "a")[0], 404
        )

    def test_cookie_session_logout_and_safe_headers(self):
        status, _, headers = self.request(
            "/session", body={"email": "a@example.invalid", "password": "offline"}
        )
        self.assertEqual(status, 200)
        cookie = headers["Set-Cookie"]
        self.assertIn("HttpOnly", cookie)
        self.assertIn("SameSite=Strict", cookie)
        self.assertEqual(self.request("/api/session", Cookie=cookie)[0], 200)
        self.assertEqual(self.request("/logout", body={}, Cookie=cookie)[0], 200)
        self.assertEqual(self.request("/api/session", Cookie=cookie)[0], 401)
        self.assertEqual(headers["Cache-Control"], "no-store")
        self.assertIn("connect-src 'self'", headers["Content-Security-Policy"])

    def test_owner_and_brand_are_server_derived_no_creator_writes(self):
        req = {
            "candidate_id": self.catalog.query()["formats"][0]["id"],
            "brand_id": "a",
            "acknowledged": True,
            "script": {
                "hook": "Your opening",
                "cta": "Try this",
                "beats": [
                    {"say": "My own words", "do": "My own footage", "seconds": 5}
                ],
            },
        }
        status, payload, _ = self.request("/api/preparations", "a", req)
        self.assertEqual(status, 201)
        saved = json.loads(payload)
        self.assertEqual(saved["owner_id"], "a")
        self.assertEqual(saved["provider_calls"], 0)
        self.assertEqual(
            json.loads(self.request("/api/preparations", "b")[1])["preparations"], []
        )
        self.assertEqual(self.request("/api/preparations", "b", req)[0], 400)
        self.assertEqual(
            self.request("/api/preparations", "a", {**req, "owner_id": "b"})[0], 400
        )
        self.assertEqual(
            self.request("/api/preparations", "a", {**req, "script": None})[0], 400
        )
        req["script"]["beats"] = [None]
        self.assertEqual(self.request("/api/preparations", "a", req)[0], 400)

    def test_permissions_revocation_blocks_read_and_preparation(self):
        self.catalog.sources["educational-reels"] = copy.deepcopy(test_engine.SOURCE)
        self.catalog.sources["educational-reels"]["rights"]["status"] = "withdrawn"
        self.assertEqual(self.request("/api/intelligence", "a")[0], 400)
        self.assertEqual(self.request("/api/preparations", "a")[0], 400)

    def test_query_cannot_request_sealed_or_point_in_time_claims(self):
        self.assertEqual(self.request("/api/intelligence?source=all", "a")[0], 400)
        self.assertEqual(
            self.request("/api/intelligence?cutoff=2025-01-04", "a")[0], 400
        )
        self.assertEqual(self.request("/api/intelligence?from=2026-02-31", "a")[0], 400)
        self.assertEqual(self.request("/api/preparations", "a", body={})[0], 400)


class AuthTests(unittest.TestCase):
    def test_only_fixed_local_origin_and_no_redirect(self):
        for url in (
            "https://production.supabase.co",
            "http://localhost:54421",
            "http://127.0.0.1:54421@other.invalid",
        ):
            with self.assertRaises(ValueError):
                LocalAuth(url, "sb_publishable_public")
        with self.assertRaises(ValueError):
            NoRedirect().redirect_request(None)
        auth = LocalAuth("http://127.0.0.1:54421", "sb_publishable_public")
        for path in (
            "/rest/v1/rpc/mobile_submit_job",
            "/rest/v1/rpc/mobile_create_brand",
            "https://other.invalid",
            "/rest/v1/lynxr_creators?select=id,data&id=eq.11000000-0000-4000-8000-000000000012",
            "/auth/v1/user",
        ):
            with self.assertRaises(ValueError):
                auth.request(path, body={})
        with self.assertRaises(PermissionError):
            auth.login("real@example.com", "unused")

    def test_brand_reads_include_new_owner_scoped_snapshot(self):
        a = LocalAuth("http://127.0.0.1:54421", "sb_publishable_public")
        owner = "11000000-0000-4000-8000-000000000012"
        with patch.object(
            a,
            "request",
            side_effect=[
                [{"id": owner, "data": {"brands": []}}],
                {"brands": [{"id": "b", "name": "Brand"}]},
            ],
        ) as requests:
            self.assertEqual(
                a.brands("token", owner),
                [{"id": "b", "name": "Brand", "description": ""}],
            )
            self.assertEqual(
                requests.call_args_list[1].args,
                ("/rest/v1/rpc/mobile_snapshot", "token", {}),
            )


if __name__ == "__main__":
    unittest.main()
