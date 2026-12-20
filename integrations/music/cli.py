"""Authorized server smoke command; never writes credentials or fixture results."""
import argparse
import json
import os
from tiktok_cml import CMLReader, Unavailable


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--region', default='US')
    parser.add_argument('--genre', default='ALL')
    parser.add_argument('--window', choices=['1DAY', '7DAY', '30DAY', '90DAY'], default='7DAY')
    args = parser.parse_args()
    reader = CMLReader(os.environ.get('TT_CLIENT_KEY', ''), os.environ.get('TT_CLIENT_SECRET', ''), os.environ.get('LYNXR_TIKTOK_CML_APPROVED') == '1')
    try:
        rows = reader.popular(args.region, args.genre, args.window)
    except (Unavailable, ValueError) as error:
        print(json.dumps({'state': 'unavailable', 'message': str(error)}))
        return 1
    print(json.dumps({'state': 'observed', 'observations': rows}, allow_nan=False))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
