import unittest
from tiktok_cml import CMLReader, Unavailable, normalize


def payload():
    return {'error': {'code': 'ok'}, 'data': {'list': [{'commercial_music_id': '123', 'commercial_music_name': 'SYNTHETIC FIXTURE', 'artist': 'Fixture', 'rank_position': '2', 'trending_history': [{'date': '2026-12-18', 'rank_position_daily': 'NULL'}], 'full_duration_song_clip': {'song_clip_id': '-1'}, 'trending_song_clip': {'song_clip_id': '456', 'duration': 12}}]}}


class TestCML(unittest.TestCase):
    def fixture(self, status=200):
        self.now, self.calls = 100, []
        def request(path, method, headers, body):
            self.calls.append((path, method, headers, body))
            return (200, {'access_token': 'clt.synthetic', 'expires_in': 7200}) if method == 'POST' else (status, payload())
        return CMLReader('fixture', 'never-print-fixture', True, request, lambda: self.now, lambda: 123456)

    def test_unconfigured_refuses_network(self):
        with self.assertRaises(Unavailable):
            CMLReader(request=lambda *a: self.fail()).popular()

    def test_real_request_shape_and_cache_isolation(self):
        reader = self.fixture()
        result = reader.popular(genre='R&B/SOUL')
        self.assertIn('genre=R%26B%2FSOUL', self.calls[-1][0])
        self.assertEqual(self.calls[-1][2], {'Authorization': 'Bearer clt.synthetic'})
        self.assertNotIn('never-print-fixture', repr(reader))
        result[0]['rank'] = 100
        self.assertEqual(reader.popular(genre='R&B/SOUL')[0]['rank'], 2)
        self.assertEqual(len(self.calls), 2)

    def test_missing_metrics_and_restricted_rights(self):
        row = self.fixture().popular()[0]
        self.assertIsNone(row['views'])
        self.assertIsNone(row['history'][0]['rank'])
        self.assertFalse(row['export_audio_allowed'])
        self.assertEqual([clip['id'] for clip in row['clips']], ['456'])

    def test_expiry_reauthorization(self):
        reader = self.fixture()
        reader.popular()
        self.now += 7200
        reader.popular()
        self.assertEqual(len(self.calls), 4)

    def test_rate_limit_and_failure_have_no_fake_results(self):
        for status in (401, 403, 429, 503):
            reader = self.fixture(status)
            with self.assertRaises(Unavailable):
                reader.popular()
            with self.assertRaises(Unavailable):
                reader.popular()
            self.assertEqual(len(self.calls), 2)

    def test_invalid_provider_rank_fails_closed(self):
        value = payload()
        value['data']['list'][0]['rank_position'] = '101'
        with self.assertRaises(Unavailable):
            normalize(value, 'US', 'ALL', '7DAY', 123)

    def test_invalid_filters_never_send(self):
        reader = self.fixture()
        for filters in ({'country': '../'}, {'genre': 'ALL&secret=x'}, {'window': 'FOREVER'}):
            with self.assertRaises(ValueError):
                reader.popular(**filters)
        self.assertEqual(self.calls, [])


if __name__ == '__main__':
    unittest.main()
