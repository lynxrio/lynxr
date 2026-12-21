import unittest
import json
import subprocess
from pathlib import Path

from review import review


class ReviewTests(unittest.TestCase):
    def test_redacts_and_deduplicates_untrusted_export(self):
        rows = [{'id': 'one', 'message': '{"version":1,"consent":true,"category":"bug","message":"private","context":{"stage":"export","email":"private"}}'},
                {'id': 'two', 'message': '[]'}, {'id': 'two', 'message': 'ignored'}]
        output = review(rows)
        self.assertNotIn('private', str(output))
        self.assertEqual(sum(r['reports'] for r in output), 2)

    def test_actual_shared_export_preserves_categories_in_count_only_review(self):
        # Run the actual shared exporter, not a second implementation of it.
        root = Path(__file__).resolve().parents[2]
        script = """
          const F=require('./shared/feedback.js');
          const rows=F.CATEGORIES.map((category,i)=>({
            id:'20000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),
            message:JSON.stringify({version:1,consent:true,category,rating:4,
              message:'Private fixture prose Alice Smith alice@example.invalid',
              context:{stage:'settings',platform:'ios',build:'22'}})
          }));
          const items=F.redactFeedbackForExport(rows);
          process.stdout.write(JSON.stringify({raw:rows,exported:{count:items.length,items,filters:{query:'alice@example.invalid'}}}));
        """
        result = json.loads(subprocess.check_output(['node', '-e', script], cwd=root, text=True))
        output = review(result['exported'])
        self.assertEqual(output, review(result['raw']))
        self.assertEqual({row['category'] for row in output}, {'rating', 'correction', 'bug', 'request', 'general', 'billing', 'account'})
        self.assertNotIn('Alice', json.dumps(output))
        self.assertNotIn('alice@', json.dumps(output))

    def test_metadata_review_deduplicates_and_never_echoes_query_notes_or_arbitrary_values(self):
        item = {'id': 'synthetic', 'category': 'billing', 'stage': 'settings',
                'resolutionNote': 'Alice Smith', 'assignedTo': 'private-identity'}
        report = {'count': 4, 'filters': {'query': 'alice@example.invalid'},
                  'items': [item, item, {'id': 'bad', 'category': ['Alice'], 'stage': {'email': 'alice@example.invalid'}},
                            {'id': 'account', 'category': 'account', 'stage': 'plan'}]}
        output = review(report)
        self.assertEqual(sum(row['reports'] for row in output), 3)
        self.assertIn({'category': 'legacy', 'stage': 'unknown', 'reports': 1}, output)
        for private in ['Alice', 'alice@', 'private-identity', 'query', 'resolutionNote']:
            self.assertNotIn(private, json.dumps(output))

    def test_malformed_metadata_wrapper_is_rejected(self):
        for value in [{'items': []}, {'items': [], 'count': True}, {'items': [], 'count': 1}, {'items': {}, 'count': 0}]:
            with self.assertRaises(TypeError):
                review(value)

    def test_unconsented_raw_context_and_new_private_category_cannot_escape_allowlists(self):
        output = review([{'id': 'one', 'message': json.dumps({'version': 1, 'consent': False, 'category': 'billing', 'context': {'stage': 'settings'}})},
                         {'id': 'two', 'message': json.dumps({'version': 1, 'consent': True, 'category': 'Alice Smith', 'context': {'stage': 'alice@example.invalid'}})}])
        self.assertEqual(output, [{'category': 'legacy', 'stage': 'unknown', 'reports': 2}])
