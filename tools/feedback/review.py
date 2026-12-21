"""Count-only review of an authorized staff export. No network or message output."""
import argparse
import json
from collections import Counter

CATEGORIES = ('rating', 'correction', 'bug', 'request', 'general', 'billing', 'account')
STAGES = ('script', 'record', 'edit', 'export', 'settings', 'library', 'brands', 'plan')


def review(rows):
    metadata_only = False
    if isinstance(rows, dict):
        items = rows.get('items')
        if (not isinstance(items, list) or type(rows.get('count')) is not int
                or rows['count'] != len(items)):
            raise TypeError('Expected a dashboard metadata export with matching item count')
        rows, metadata_only = items, True
    if not isinstance(rows, list):
        raise TypeError('Expected an authorized JSON row export')
    counts = Counter()
    seen = set()
    for row in rows:
        if not isinstance(row, dict) or not isinstance(row.get('id'), str) or row['id'] in seen:
            continue
        seen.add(row['id'])
        if metadata_only:
            # Ignore filters/query/prose, notes, assignment and arbitrary fields.
            # This path consumes the dashboard's existing redacted projection;
            # do not parse its absent message and classify all reports as legacy.
            category, stage = row.get('category'), row.get('stage')
            category = category if category in CATEGORIES else 'legacy'
            stage = stage if stage in STAGES else 'unknown'
            counts[(category, stage)] += 1
            continue
        try:
            data = json.loads(row['message'])
        except (TypeError, ValueError, KeyError):
            counts[('legacy', 'unknown')] += 1
            continue
        if not isinstance(data, dict):
            counts[('legacy', 'unknown')] += 1
            continue
        category = data.get('category')
        if data.get('version') != 1 or data.get('consent') is not True or category not in CATEGORIES:
            counts[('legacy', 'unknown')] += 1
            continue
        context = data.get('context')
        stage = context.get('stage', 'unknown') if isinstance(context, dict) else 'unknown'
        if stage not in STAGES:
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
