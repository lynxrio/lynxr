"""Offline, permission-bound ablation planner/scorer. No inference, downloads or training.

An operator supplies licensed local media, derived modalities and independent labels.
The model adapter consumes the generated requests; predictions are separate artifacts.
Missing predictions/labels remain not evaluated. Originals are read and hashed only.
"""
import argparse
import hashlib
import itertools
import json
import re
from datetime import date
from pathlib import Path

MODALITIES = ('audio', 'transcript', 'visual')
STRATA = ('text_overlay', 'trending_audio_lipsync', 'reaction', 'pov_skit',
          'visual_humor', 'dialogue_humor', 'negative_talking_head', 'negative_ad')
RUBRIC = {'formatUnderstanding': 2, 'R1_creator_truth': 1, 'R2_product_truth': 1,
          'R3_sayable': 1, 'R4_follows_beats': 1, 'R5_hook_strong': 1, 'R6_would_post': 2}


def receipt(value):
    return isinstance(value, str) and re.fullmatch(r'[a-f0-9]{64}', value) is not None


def local(root, relative):
    path = (root / relative).resolve()
    if not path.is_relative_to(root.resolve()):
        raise ValueError('Corpus paths must stay inside the private corpus directory')
    return path


def ratio(a, b):
    return a / b if b else None


def digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def plan(corpus, root, as_of=None):
    as_of = as_of or date.today()
    requests = []
    ids = set()
    for case in corpus['cases']:
        if case['id'] in ids:
            raise ValueError('Duplicate case')
        ids.add(case['id'])
        permission = case.get('evaluationPermission', {})
        if (permission.get('approved') is not True or not permission.get('receipt')
                or not permission.get('permittedUsage') or not permission.get('processors')
                or not case.get('license') or not case.get('provenance')
                or not case.get('rightsHolder') or not case.get('retentionUntil')
                or not case.get('withdrawalContact') or case.get('stratum') not in STRATA):
            raise ValueError('Scoped evaluation permission, provenance, retention and stratum required')
        if date.fromisoformat(case['retentionUntil']) < as_of:
            raise ValueError('Retention expired; exclude and fulfill deletion before evaluation')
        # Training permission is independent and is never consumed by this tool.
        media = local(root, case['media'])
        if digest(media) != case['sha256']:
            raise ValueError('Original media hash mismatch')
        features = {}
        for modality in MODALITIES:
            path = local(root, case['modalities'][modality])
            features[modality] = {'path': case['modalities'][modality], 'sha256': digest(path)}
        for flags in itertools.product((False, True), repeat=3):
            enabled = [m for m, active in zip(MODALITIES, flags) if active]
            requests.append({'case': case['id'], 'condition': '+'.join(enabled) or 'none',
                             'stratum': case['stratum'], 'inputs': {m: features[m] for m in enabled}, 'sourceSHA256': case['sha256']})
    return requests


def score(requests, labels, predictions, ratings=()):
    expected = {(r['case'], r['condition']): r for r in requests}
    seen, configs, outputs, prompts = set(), set(), {}, {}
    for p in predictions:
        key = p['case'], p['condition']
        if key not in expected or key in seen:
            raise ValueError('Unknown or duplicate prediction')
        seen.add(key)
        if (not p.get('modelVersion') or not receipt(p.get('promptSHA256'))
                or not receipt(p.get('protocolSHA256')) or not receipt(p.get('requestSHA256'))
                or 'temperature' not in p or 'seed' not in p):
            raise ValueError('Versioned model, prompt, protocol, seed/temperature and request receipts required')
        if p['condition'] in prompts and prompts[p['condition']] != p['promptSHA256']:
            raise ValueError('Prompt changed within condition')
        prompts[p['condition']] = p['promptSHA256']
        configs.add((p['modelVersion'], p['protocolSHA256'], p['temperature'], p['seed']))
        request = expected[key]
        if p['requestSHA256'] != hashlib.sha256(json.dumps(request, sort_keys=True).encode()).hexdigest():
            raise ValueError('Prediction receipt does not match ablated inputs')
        outputs[key] = p
    if len(configs) > 1:
        raise ValueError('Mixed model/protocol/configuration: use separate paired runs')
    # Compare only cases with every condition predicted and a human binary label.
    conditions = {r['condition'] for r in requests}
    cases = {r['case'] for r in requests}
    paired = {c for c in cases if type(labels.get(c, {}).get('meme')) is bool
              and all(type(outputs.get((c, arm), {}).get('meme')) is bool for arm in conditions)}
    counts, strata = {}, {}
    for (c, arm), p in outputs.items():
        if c not in paired:
            continue
        actual = labels[c]['meme']
        for group, name in ((counts, arm), (strata, arm + '/' + expected[c, arm]['stratum'])):
            row = group.setdefault(name, {'evaluated': 0, 'correct': 0, 'tp': 0, 'fp': 0, 'fn': 0})
            row['evaluated'] += 1
            row['correct'] += p['meme'] == actual
            row['tp'] += p['meme'] and actual
            row['fp'] += p['meme'] and not actual
            row['fn'] += not p['meme'] and actual
    for row in list(counts.values()) + list(strata.values()):
        row.update(precision=ratio(row['tp'], row['tp'] + row['fp']),
                   recall=ratio(row['tp'], row['tp'] + row['fn']),
                   f1=ratio(2 * row['tp'], 2 * row['tp'] + row['fp'] + row['fn']))
    human, rated, rubrics = {}, set(), set()
    for rating in ratings:
        rubrics.add(rating.get('rubricSHA256'))
    if len(rubrics) > 1:
        raise ValueError('Mixed human rubrics: freeze one rubric for paired comparison')
    for rating in ratings:
        key = rating['case'], rating['condition']
        unique = (*key, rating['reviewer'])
        if key not in outputs or unique in rated or rating.get('blind') is not True or not receipt(rating.get('rubricSHA256')):
            raise ValueError('Unique blinded human rating with frozen rubric required')
        if rating.get('outputSHA256') != outputs[key].get('outputSHA256') or not receipt(rating.get('outputSHA256')):
            raise ValueError('Human rating must bind to retained output')
        rated.add(unique)
        for name, maximum in RUBRIC.items():
            value = rating.get(name)
            if value is None:
                continue
            if type(value) is not int or not 0 <= value <= maximum:
                raise ValueError('Invalid human rubric score')
            # Same complete rated cases in each condition, per reviewer/dimension.
            eligible = all(any(r.get('case') == key[0] and r.get('condition') == arm
                               and r.get('reviewer') == rating['reviewer'] and r.get(name) is not None
                               for r in ratings) for arm in conditions)
            if key[0] in paired and eligible:
                values = human.setdefault(key[1], {}).setdefault(name, [])
                values.append(value)
    human = {arm: {name: {'n': len(v), 'mean': sum(v)/len(v)} for name, v in dims.items()}
             for arm, dims in human.items()}
    return {'planned': len(requests), 'predictions': len(predictions), 'missing': len(set(expected) - seen),
            'pairedCases': len(paired), 'excludedCases': sorted(cases - paired),
            'memeMetrics': counts, 'stratumMetrics': strata, 'humanQuality': human,
            'humanQualityStatus': 'ratings_present_review_coverage' if human else 'not_evaluated',
            'status': 'complete' if paired == cases and cases else 'not_evaluated_or_incomplete'}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('corpus', type=Path)
    parser.add_argument('--predictions', type=Path)
    parser.add_argument('--ratings', type=Path)
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()
    corpus = json.loads(args.corpus.read_text())
    requests = plan(corpus, args.corpus.parent)
    result = {'corpusSHA256': digest(args.corpus), 'requests': requests}
    result['evaluation'] = score(requests, corpus.get('labels', {}), json.loads(args.predictions.read_text()) if args.predictions else [], json.loads(args.ratings.read_text()) if args.ratings else [])
    # Never replace evidence silently.
    with args.output.open('x') as output:
        json.dump(result, output, indent=2)
