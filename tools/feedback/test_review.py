import unittest

from review import review


class ReviewTests(unittest.TestCase):
    def test_redacts_and_deduplicates_untrusted_export(self):
        rows = [{'id': 'one', 'message': '{"version":1,"consent":true,"category":"bug","message":"private","context":{"stage":"export","email":"private"}}'},
                {'id': 'two', 'message': '[]'}, {'id': 'two', 'message': 'ignored'}]
        output = review(rows)
        self.assertNotIn('private', str(output))
        self.assertEqual(sum(r['reports'] for r in output), 2)
