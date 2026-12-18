import copy
import hashlib
import json
import tempfile
import unittest
from datetime import date
from pathlib import Path

from multimodal_ablation import plan, score


class AblationTests(unittest.TestCase):
    def fixture(self, root):
        (root/'fixture').write_bytes(b'explicit synthetic harness bytes; not real evidence')
        return {'id': 'synthetic', 'license': 'unit test only', 'provenance': 'invented unit fixture',
                'rightsHolder': 'unit fixture', 'retentionUntil': '2099-01-01', 'withdrawalContact': 'test only',
                'evaluationPermission': {'approved': True, 'receipt': 'unit only',
                                         'permittedUsage': ['offline evaluation'], 'processors': ['local test']},
                'trainingPermission': {'approved': False}, 'stratum': 'text_overlay',
                'media': 'fixture', 'sha256': hashlib.sha256((root/'fixture').read_bytes()).hexdigest(),
                'modalities': {m: 'fixture' for m in ('audio', 'transcript', 'visual')}}

    def output(self, request, meme=False):
        return {'case': request['case'], 'condition': request['condition'], 'modelVersion': 'unit-only',
                    'promptSHA256': 'a'*64, 'protocolSHA256': 'b'*64, 'temperature': 0, 'seed': None,
                    'outputSHA256': 'c'*64,
                    'requestSHA256': hashlib.sha256(json.dumps(request, sort_keys=True).encode()).hexdigest(), 'meme': meme}

    def test_masks_hashes_and_missing_predictions(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            case = self.fixture(root)
            requests = plan({'cases': [case]}, root)
            self.assertEqual(len(requests), 8)
            self.assertEqual(requests[0]['inputs'], {})
            self.assertEqual(set(requests[-1]['inputs']), {'audio', 'transcript', 'visual'})
            self.assertEqual(score(requests, {}, [])['missing'], 8)
            self.assertEqual(score(requests, {}, [])['memeMetrics'], {})
            case['sha256'] = 'bad'
            with self.assertRaises(ValueError):
                plan({'cases': [case]}, root)

    def test_permissions_retention_and_path_boundary(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            case = self.fixture(root)
            for mutation in ({'evaluationPermission': {}}, {'retentionUntil': '2020-01-01'},
                             {'media': '../outside'}, {'rightsHolder': ''}):
                bad = dict(case, **mutation)
                with self.assertRaises(ValueError):
                    plan({'cases': [bad]}, root, date(2026, 12, 16))
            # Training permission neither enables nor disables separately authorized evaluation.
            case['trainingPermission'] = {'approved': False}
            self.assertEqual(len(plan({'cases': [case]}, root)), 8)

    def test_rejects_duplicate_or_unbound_outputs(self):
        request = {'case': 'unit', 'condition': 'none', 'inputs': {}, 'stratum': 'negative_ad'}
        p = self.output(request)
        self.assertEqual(score([request], {'unit': {'meme': False}}, [p])['status'], 'complete')
        for outputs in ([p, p], [dict(p, requestSHA256='d'*64)], [dict(p, promptSHA256='alias')]):
            with self.assertRaises(ValueError):
                score([request], {}, outputs)

    def test_paired_metrics_and_no_zero_denominator_fabrication(self):
        requests = [{'case': c, 'condition': arm, 'stratum': 'text_overlay'}
                    for c in ('a', 'b', 'c') for arm in ('none', 'audio')]
        labels = {'a': {'meme': True}, 'b': {'meme': False}, 'c': {'meme': True}}
        outputs = [self.output(r, r['case'] != 'c') for r in requests]
        result = score(requests, labels, outputs)
        self.assertEqual(result['pairedCases'], 3)
        self.assertEqual(result['memeMetrics']['audio']['f1'], .5)
        self.assertEqual(result['memeMetrics']['audio']['precision'], .5)
        partial = score(requests, labels, outputs[:-1])
        self.assertEqual(partial['pairedCases'], 2)
        self.assertEqual(partial['memeMetrics']['audio']['evaluated'], 2)
        self.assertEqual(partial['excludedCases'], ['c'])
        outputs[0]['modelVersion'] = 'different'
        with self.assertRaises(ValueError):
            score(requests, labels, outputs)
        req = [{'case': 'n', 'condition': 'none', 'stratum': 'negative_ad'}]
        empty = score(req, {'n': {'meme': False}}, [self.output(req[0])])
        self.assertIsNone(empty['memeMetrics']['none']['precision'])

    def test_blinded_quality_is_separate_and_paired(self):
        requests = [{'case': 'unit', 'condition': a, 'stratum': 'text_overlay'} for a in ('none', 'visual')]
        outputs = [self.output(r, True) for r in requests]
        ratings = [{'case': 'unit', 'condition': r['condition'], 'reviewer': 'unit-reviewer', 'blind': True,
                        'rubricSHA256': 'd'*64, 'outputSHA256': 'c'*64, 'formatUnderstanding': 2,
                        'R1_creator_truth': 1, 'R6_would_post': 1} for r in requests]
        result = score(requests, {'unit': {'meme': True}}, outputs, ratings)
        self.assertEqual(result['humanQuality']['visual']['R6_would_post'], {'n': 1, 'mean': 1})
        self.assertEqual(score(requests, {'unit': {'meme': True}}, outputs, ratings[:1])['humanQuality'], {})
        bad = copy.deepcopy(ratings)
        bad[0]['outputSHA256'] = 'e'*64
        with self.assertRaises(ValueError):
            score(requests, {'unit': {'meme': True}}, outputs, bad)
