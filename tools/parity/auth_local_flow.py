"""Real registration and reset using disposable LOCAL Auth users/mailboxes only."""
import importlib.util
import json
import os
import secrets
import subprocess
import uuid
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[2]
LOCAL = 'http://127.0.0.1:54421'
MAIL = 'http://127.0.0.1:54424'


def run():
    spec = importlib.util.spec_from_file_location('parity_env', ROOT / 'mobile/tools/local_env.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    status = module.local_status()
    if status['API_URL'] != LOCAL or status['MAILPIT_URL'] != MAIL:
        raise RuntimeError('Refusing nonlocal Auth/mailbox')
    email = 'auth-parity-' + uuid.uuid4().hex + '@example.invalid'
    password = secrets.token_urlsafe(32)
    owner = None

    def admin(path, method, body=None):
        headers = {'apikey': status['SERVICE_ROLE_KEY'], 'Authorization': 'Bearer ' + status['SERVICE_ROLE_KEY'], 'Content-Type': 'application/json'}
        with urlopen(Request(LOCAL + path, method=method, headers=headers, data=json.dumps(body).encode() if body else None), timeout=15) as response:
            raw = response.read()
            return json.loads(raw) if raw else None

    try:
        env = {**os.environ, 'AUTH_TEST_URL': LOCAL, 'AUTH_TEST_MAIL_URL': MAIL,
               'AUTH_TEST_KEY': status['PUBLISHABLE_KEY'], 'AUTH_TEST_EMAIL': email,
               'AUTH_TEST_OLD_PASSWORD': password, 'AUTH_TEST_NEW_PASSWORD': secrets.token_urlsafe(32)}
        subprocess.run(['node', '--import', './mobile/node_modules/tsx/dist/loader.mjs', 'tools/parity/registration_local_flow.ts'], cwd=ROOT, env=env, check=True)
        users = admin('/auth/v1/admin/users?page=1&per_page=1000', 'GET')['users']
        owner = next(user['id'] for user in users if user['email'] == email)
        subprocess.run(['node', 'tools/parity/auth_local_flow.cjs'], cwd=ROOT, env=env, check=True)
        subprocess.run(['node', '--import', './mobile/node_modules/tsx/dist/loader.mjs', 'tools/parity/registration_local_flow.ts', '--delete'], cwd=ROOT, env=env, check=True)
        owner = None
    finally:
        if not owner:
            users = admin('/auth/v1/admin/users?page=1&per_page=1000', 'GET')['users']
            owner = next((user['id'] for user in users if user['email'] == email), None)
        if owner:
            admin('/auth/v1/admin/users/' + owner, 'DELETE')
        # Remove only this test's recovery email; no existing mailbox is cleared.
        with urlopen(Request(MAIL + '/api/v1/search?' + urlencode({'query': 'to:' + email}), method='DELETE'), timeout=10) as response:
            response.read()


if __name__ == '__main__':
    try:
        run()
    except Exception as error:
        raise SystemExit('Local Auth reset flow failed (' + type(error).__name__ + '); no credentials or mail contents logged.')
