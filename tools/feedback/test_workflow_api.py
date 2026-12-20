"""Real local Auth/PostgREST and simultaneous staff-CAS acceptance.

Installs the reviewed schema in the fixed disposable local DB. Synthetic Auth,
staff and feedback records are briefly committed, then removed in finally.
Credentials stay in memory; no customer, provider or production calls.
"""
import importlib.util
import json
import secrets
import sys
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Barrier
from urllib.error import HTTPError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'mobile/backend/tests'))
from bootstrap_local import sql  # noqa: E402
from test_workflow import BASE, WORKFLOW, without_transaction  # noqa: E402

LOCAL = 'http://127.0.0.1:54421'
STAGE = 'local-configuration'


def run():
    global STAGE
    spec = importlib.util.spec_from_file_location('feedback_local_env', ROOT / 'mobile/tools/local_env.py')
    env = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(env)
    status = env.local_status()
    if status['API_URL'] != LOCAL:
        raise RuntimeError('Refusing nonlocal feedback API')
    created = []
    report_ids = [str(uuid.uuid4()), str(uuid.uuid4())]

    def request(path, method='POST', body=None, token=None, admin=False):
        key = status['SERVICE_ROLE_KEY'] if admin else status['PUBLISHABLE_KEY']
        headers = {'apikey': key, 'Content-Type': 'application/json'}
        if admin or token:
            headers['Authorization'] = 'Bearer ' + (key if admin else token)
        payload = json.dumps(body).encode() if body is not None else None
        try:
            with urlopen(Request(LOCAL + path, data=payload, method=method, headers=headers), timeout=20) as response:
                raw = response.read()
                return response.status, json.loads(raw) if raw else None
        except HTTPError as error:
            return error.code, json.loads(error.read())

    def rpc(name, body=None, token=None):
        return request('/rest/v1/rpc/' + name, body=body or {}, token=token)

    try:
        STAGE = 'local-schema'
        sql('begin;\n' + without_transaction(BASE.read_text()) + '\n' + WORKFLOW.read_text() + '\ncommit;')
        STAGE = 'synthetic-auth-fixtures'
        tokens = []
        for role in ['creator', 'triage', 'engineer']:
            email = 'feedback-' + uuid.uuid4().hex + '-' + role + '@example.invalid'
            password = secrets.token_urlsafe(32)
            code, user = request('/auth/v1/admin/users', body={'email': email, 'password': password, 'email_confirm': True}, admin=True)
            assert code in (200, 201), 'local Auth fixture creation failed'
            created.append(user['id'])
            code, session = request('/auth/v1/token?grant_type=password', body={'email': email, 'password': password})
            assert code == 200, 'local sign-in failed'
            tokens.append(session['access_token'])
        sql("insert into public.lynxr_staff(id,feedback_label) values ('" + created[1] + "','Synthetic triage'),('" + created[2] + "','Synthetic engineer');")
        STAGE = 'creator-insert-authorization'
        for i, category in enumerate(['billing', 'account']):
            code, _ = request('/rest/v1/lynxr_feedback', token=tokens[0], body={
                'id': report_ids[i], 'creator_id': created[0], 'email': '', 'kind': 'idea',
                'message': json.dumps({'version': 1, 'category': category, 'consent': True, 'message': 'Synthetic local API fixture'}),
                'status': 'resolved', 'revision': 99, 'assigned_to': created[2], 'related_to': report_ids[1-i], 'resolution_note': 'forged',
            })
            assert code == 201, 'creator insert failed'
        code, rows = request('/rest/v1/lynxr_feedback?select=id', method='GET', token=tokens[0])
        assert code == 200 and rows == [], 'creator feedback SELECT must stay private'
        for name in ['staff_feedback_assignees', 'staff_feedback_list']:
            code, _ = rpc(name)
            assert code in (401, 403), 'anonymous staff RPC unexpectedly allowed'
            code, result = rpc(name, token=tokens[0])
            assert code == 403 and result.get('code') == '42501', 'creator staff RPC not refused'
        code, directory = rpc('staff_feedback_assignees', token=tokens[1])
        assert code == 200 and any(row['id'] == created[2] for row in directory), 'staff directory absent'
        assert all(set(row) == {'id', 'label'} for row in directory), 'unsafe staff directory fields'
        code, reports = rpc('staff_feedback_list', token=tokens[1])
        row = next(row for row in reports if row['id'] == report_ids[0])
        assert code == 200 and row['revision'] == 1 and row['status'] == 'new' and row['category'] == 'billing', 'insert trigger values not enforced'
        assert row['assigned_to'] is None and row['related_to'] is None and row['resolution_note'] == '', 'creator forged triage values'
        body = {'p_id': report_ids[0], 'p_expected_revision': 1, 'p_status': 'in_progress', 'p_priority': 'high',
                'p_resolution_note': 'Synthetic internal review', 'p_action_ref': 'PR #42',
                'p_assigned_to': created[2], 'p_related_to': report_ids[1]}
        code, result = rpc('staff_update_feedback_v2', body, tokens[0])
        assert code == 403 and result.get('code') == '42501', 'creator triage update allowed'
        STAGE = 'simultaneous-staff-revision-race'
        gate = Barrier(2)

        def update(index):
            gate.wait(timeout=10)
            return rpc('staff_update_feedback_v2', {**body, 'p_resolution_note': 'Synthetic writer ' + str(index)}, tokens[index])

        with ThreadPoolExecutor(max_workers=2) as pool:
            futures = [pool.submit(update, index) for index in (1, 2)]
            results = [future.result() for future in futures]
        assert all(code == 200 for code, _ in results), 'staff race transport failed'
        assert sorted(result['ok'] for _, result in results) == [False, True], 'both stale staff writes succeeded'
        assert next(result for _, result in results if not result['ok'])['why'] == 'conflict', 'loser did not receive conflict'
        winner = next(result for _, result in results if result['ok'])
        code, reports = rpc('staff_feedback_list', token=tokens[1])
        row = next(row for row in reports if row['id'] == report_ids[0])
        assert row['revision'] == 2 and row['resolution_note'] == winner['resolution_note'], 'race overwrote winner'
        STAGE = 'resolution-and-revocation'
        code, result = rpc('staff_update_feedback_v2', {**body, 'p_expected_revision': 2, 'p_status': 'resolved'}, tokens[1])
        assert code == 200 and result['revision'] == 3 and result['resolved_at'], 'resolution timestamp missing'
        sql("delete from public.lynxr_staff where id='" + created[2] + "';")
        code, _ = rpc('staff_feedback_assignees', token=tokens[2])
        assert code == 403, 'revoked staff token retained directory access'
        code, reports = rpc('staff_feedback_list', token=tokens[1])
        row = next(row for row in reports if row['id'] == report_ids[0])
        assert row['assigned_to'] is None and row['revision'] == 4, 'membership cleanup did not invalidate revision'
        print('PASS: actual local Auth/PostgREST, creator/anonymous denial, trigger reset, staff directory, simultaneous CAS (one winner), resolution and revocation.')
    finally:
        STAGE = 'synthetic-fixture-cleanup'
        sql("delete from public.lynxr_feedback where id in ('" + "','".join(report_ids) + "');")
        for owner in created:
            code, _ = request('/auth/v1/admin/users/' + owner, method='DELETE', admin=True)
            if code not in (200, 204):
                raise RuntimeError('Local Auth cleanup failed')


if __name__ == '__main__':
    try:
        run()
    except Exception as error:
        raise SystemExit('Local feedback acceptance failed at ' + STAGE + ' (' + type(error).__name__ + '); credentials and raw Auth responses omitted.')
