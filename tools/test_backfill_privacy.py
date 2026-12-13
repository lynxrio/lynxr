"""Exercise the actual backfill entry point with isolated IO; never reads .env or sends requests."""
import argparse
import ast
import io
import logging
from pathlib import Path
from unittest import TestCase, main, mock
import urllib.error
import urllib.parse


class DiagnosticsPrivacy(TestCase):
    def test_success_missing_metadata_and_read_write_errors_hide_private_values(self):
        path = Path(__file__).resolve().parents[1] / 'pipeline/backfill_source_metrics.py'
        function = next(n for n in ast.parse(path.read_text()).body if isinstance(n, ast.FunctionDef) and n.name == 'main')
        marker = 'PRIVATE_FIXTURE_VALUE'
        for mode in ['success', 'no_metadata', 'read_error', 'schema_error', 'write_error']:
            with self.subTest(mode=mode):
                capture = io.StringIO()
                logger = logging.Logger('isolated-backfill', level=logging.INFO)
                logger.addHandler(logging.StreamHandler(capture))
                calls = []
                refusals = []

                def transport(_url, _key, _path, method='GET', **_kwargs):
                    calls.append(method)
                    if mode in ['read_error', 'schema_error'] or method == 'PATCH' and mode == 'write_error':
                        body = ('PGRST204 ' if mode == 'schema_error' else '') + marker
                        refusal = urllib.error.HTTPError('https://fixture.invalid/'+marker, 400, marker, {}, io.BytesIO(body.encode()))
                        refusals.append(refusal)
                        raise refusal
                    return [{'canonical_url': marker, 'url': 'https://fixture.invalid/'+marker}] if method == 'GET' else None

                namespace = {'argparse': argparse, 'SB_URL': 'https://fixture.invalid', 'load_key': lambda: 'fixture-only',
                             'log': logger, 'sb': transport, 'urllib': urllib,
                             'fetch_meta': lambda _: None if mode == 'no_metadata' else {'views': marker}, 'source_metrics': lambda _: {'views': 42}}
                exec(compile(ast.Module(body=[function], type_ignores=[]), str(path), 'exec'), namespace)
                with mock.patch('sys.argv', ['isolated-backfill']):
                    status = namespace['main']()
                for refusal in refusals:
                    refusal.close()
                self.assertEqual(status, 1 if mode in ['read_error', 'schema_error'] else 0)
                self.assertNotIn(marker, capture.getvalue())
                self.assertNotIn('fixture-only', capture.getvalue())
                self.assertEqual(calls.count('PATCH'), 1 if mode in ['success', 'write_error'] else 0)


if __name__ == '__main__':
    main()
