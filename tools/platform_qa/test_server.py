"""Offline boundary tests. Never reads Supabase config or uses credentials."""
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import serve


class ServerBoundaries(unittest.TestCase):
    def test_reject_nonlocal_supabase(self):
        class Result:
            stdout = '{"API_URL":"https://production.invalid"}'
        with patch('serve.subprocess.run', return_value=Result()):
            with self.assertRaises(ValueError):
                serve.local_status(Path('/unused'))

    def test_configuration_rewrite_does_not_modify_source(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'creator.js'
            source = f'const SB_KEY = "public-old";\nconst SB_URL = "{serve.PRODUCTION}";'
            path.write_text(source)
            rendered = serve.rendered_bytes(path, 'public-local')
            self.assertIn(b'public-local', rendered)
            self.assertIn(serve.LOCAL.encode(), rendered)
            self.assertNotIn(serve.PRODUCTION.encode(), rendered)
            self.assertEqual(path.read_text(), source)

    def test_http_serve_allowlist_and_csp(self):
        with patch('serve.local_status', return_value={'PUBLISHABLE_KEY': 'public-test-only'}):
            server = serve.server(Path('/unused'), port=0)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            base = f'http://127.0.0.1:{server.server_port}'
            with urlopen(base + '/', timeout=3) as response:
                self.assertEqual(response.status, 200)
                csp = response.headers['Content-Security-Policy']
                self.assertIn("connect-src 'self' " + serve.LOCAL, csp)
                self.assertIn("frame-src 'none'", csp)
                self.assertNotIn('https:', csp)
            for path in ('/.env', '/docs/platform-audit-2026-12.md', '/tools/platform_qa/prepare.py', '/supabase/schema.sql', '/%2e%2e/CLAUDE.md', '/.git/config'):
                with self.subTest(path=path), self.assertRaises(HTTPError) as error:
                    urlopen(base + path, timeout=3)
                self.assertEqual(error.exception.code, 404)
                error.exception.close()
            request = Request(base + '/', headers={'Host': 'untrusted.invalid'})
            with self.assertRaises(HTTPError) as error:
                urlopen(request, timeout=3)
            self.assertEqual(error.exception.code, 403)
            error.exception.close()
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=3)


if __name__ == '__main__':
    unittest.main()
