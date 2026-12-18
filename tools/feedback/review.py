"""Count-only review of an authorized staff export. No network or message output."""
import argparse
import json
from collections import Counter


def review(rows):
    if not isinstance(rows, list):
        raise TypeError('Expected an authorized JSON row export')
    counts = Counter()
    seen = set()
    for row in rows:
        if not isinstance(row, dict) or not isinstance(row.get('id'), str) or row['id'] in seen:
            continue
        seen.add(row['id'])
        try:
            data = json.loads(row['message'])
        except (TypeError, ValueError, KeyError):
            counts[('legacy', 'unknown')] += 1
            continue
        if not isinstance(data, dict):
            counts[('legacy', 'unknown')] += 1
            continue
        category = data.get('category')
        if data.get('version') != 1 or data.get('consent') is not True or category not in ('rating', 'correction', 'bug', 'request'):
            counts[('legacy', 'unknown')] += 1
            continue
        context = data.get('context')
        stage = context.get('stage', 'unknown') if isinstance(context, dict) else 'unknown'
        if stage not in ('script', 'record', 'edit', 'export', 'settings'):
            stage = 'unknown'
        counts[(category, stage)] += 1
    return [{'category': c, 'stage': s, 'reports': n} for (c, s), n in sorted(counts.items(), key=lambda x: (-x[1], x[0]))]


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('export')
    p.add_argument('--authorized-staff-export', action='store_true', required=True)
    args = p.parse_args()
    with open(args.export) as f:
        print(json.dumps(review(json.load(f)), indent=2))
