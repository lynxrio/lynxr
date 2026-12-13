"""Install disposable UI test media ONLY in an existing local simulator project store.

Run studio_fixtures.py first. Never addresses a device, database or network service.
Existing projects and prior copies of this fixture are never overwritten.
"""
import argparse
import copy
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import shutil
import subprocess
import uuid

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--simulator', required=True)
parser.add_argument('--bundle', default='io.lynxr.mobile.dev.mission012')
parser.add_argument('--source-script', choices=['11000000-0000-4000-8000-000000000011', 'creator-p0-script-a'], default='11000000-0000-4000-8000-000000000011')
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
env = {**os.environ, 'DEVELOPER_DIR': '/Applications/Xcode.app/Contents/Developer'}
container = Path(subprocess.check_output(['xcrun', 'simctl', 'get_app_container', args.simulator, args.bundle, 'data'], env=env, text=True).strip())
store = container / 'Library/Application Support/LynxrStudio'
source = None
for path in store.glob('*/*/manifest.json'):
    data = json.loads(path.read_text())
    snapshot = data.get('script', {}).get('snapshot', {})
    expected_title = 'QA fixture — not AI generated' if args.source_script == 'creator-p0-script-a' else 'Synthetic Studio Demo — not AI generation'
    if snapshot.get('id') == args.source_script and snapshot.get('title') == expected_title:
        source = data
        break
if source is None:
    raise SystemExit('Open the existing synthetic Studio walkthrough on this simulator first.')
project = copy.deepcopy(source)
project_id = '16000000-0000-4000-8000-000000000016'
folder = store / project['ownerId'] / project_id
if folder.exists():
    raise SystemExit('Fixture already exists; retained without modification.')
project.update(id=project_id, revision=0, takes=[], exports=[], recording=None)
project['script']['id'] = project_id
project['script']['snapshot']['id'] = project_id
project['script']['snapshot']['noteKind'] = 'synthetic_format_fixture'
now = datetime.now(timezone.utc).isoformat()
project.update(createdAt=now, updatedAt=now)
inputs = []
for color in ['red', 'green', 'blue']:
    path = root / '.build/studio-fixtures' / (color + '.mp4')
    probe = json.loads(subprocess.check_output(['ffprobe', '-v', 'error', '-show_streams', '-show_format', '-of', 'json', str(path)], text=True))
    inputs.append((path, probe))
(folder / 'media').mkdir(parents=True)
for shot, (path, probe) in zip(project['shots'], inputs, strict=True):
    take_id = str(uuid.uuid4())
    video = next(s for s in probe['streams'] if s['codec_type'] == 'video')
    duration = float(probe['format']['duration'])
    file = 'media/' + take_id + '.mp4'
    shutil.copyfile(path, folder / file)
    project['takes'].append(dict(id=take_id, shotId=shot['id'], file=file, duration=duration,
        width=video['width'], height=video['height'], hasAudio=any(s['codec_type'] == 'audio' for s in probe['streams']),
        kind='synthetic_fixture', state='ready', createdAt=now, interrupted=False))
    shot.update(selectedTakeId=take_id, trimStart=0, trimEnd=duration, caption='ARTIFICIAL VIDEO · UI ACCEPTANCE ONLY', captionEnabled=True)
(folder / 'manifest.json').write_text(json.dumps(project))
print('Disposable artificial publishing project added to simulator only; originals retained.')
