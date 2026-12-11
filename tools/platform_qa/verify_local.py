"""Read-only acceptance checks for only the disposable PR24 localhost accounts.

Tokens stay in process memory. No provider, production, password-reset or creator-data writes; local Auth
session creation is the only POST request. Run after UI tests; reports counts/booleans rather than account data.
"""
import argparse
import json
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from prepare import PASSWORD, sql
from serve import LOCAL, local_status


def run(backend):
    status = local_status(backend)
    key = status['PUBLISHABLE_KEY']

    def request(path, token=None, body=None):
        headers = {'apikey': key, 'Content-Type': 'application/json'}
        if token:
            headers['Authorization'] = 'Bearer ' + token
        req = Request(LOCAL + path, headers=headers,
                      data=json.dumps(body).encode() if body else None)
        try:
            with urlopen(req, timeout=10) as response:
                return response.status, json.load(response)
        except HTTPError as error:
            return error.code, None

    sessions = {}
    for role in ('a', 'b'):
        code, session = request('/auth/v1/token?grant_type=password', body={
            'email': f'pr24-web-{role}@example.invalid', 'password': PASSWORD})
        assert code == 200, 'Local QA authentication failed'
        sessions[role] = session
    a_id = sessions['a']['user']['id']
    for role, session in sessions.items():
        code, rows = request('/rest/v1/lynxr_creators?select=id,data', session['access_token'])
        assert code == 200 and len(rows) == 1
        assert rows[0]['id'] == session['user']['id'], 'Cross-account creator exposure'
        hooks = [x.get('adaptation', {}).get('hook') for x in rows[0]['data']['adaptations']]
        if role == 'a':
            assert 'B-only account isolation sentinel' not in hooks
        else:
            assert 'B-only account isolation sentinel' in hooks
    token = sessions['b']['access_token']
    code, rows = request('/rest/v1/lynxr_creators?select=id&id=eq.' + a_id, token)
    assert code == 200 and rows == [], 'B could directly read A'
    code, rows = request('/rest/v1/lynxr_posts?select=id&creator_id=eq.' + a_id, token)
    assert code == 200 and rows == [], 'B could directly read A posts'
    code, rows = request('/rest/v1/lynxr_creators?select=id')
    assert code in (401, 403) or (code == 200 and rows == []), 'Anonymous creator exposure'
    assert sql("select count(*) from auth.users where email='pr24-web-delete@example.invalid'") == '0'
    assert sql("select count(*) from public.lynxr_feedback where creator_id in (select id from auth.users where email='pr24-web-a@example.invalid')") == '1'
    assert sql("select count(*) from public.lynxr_posts where creator_id in (select id from auth.users where email='pr24-web-a@example.invalid') and views is null and likes is null and comments is null") == '9'
    print('PASS: A/B owner-only reads, direct cross-owner creator/post denial, anonymous denial, deleted Auth account absent, feedback persisted, 9 unknown-counter fixture posts. No creator-data writes/provider calls.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--mobile-backend', required=True)
    run(parser.parse_args().mobile_backend)
