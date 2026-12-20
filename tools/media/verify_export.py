"""Inspect a local authorized export. Never uploads media or claims perceptual sync."""
import argparse
import hashlib
import json
import math
import subprocess
from pathlib import Path


def verify(path, expected_duration=None):
    path = Path(path).resolve(strict=True)
    command = ['ffprobe', '-v', 'error', '-show_streams', '-show_format', '-of', 'json', str(path)]
    probe = subprocess.run(command, capture_output=True, timeout=30)
    if probe.returncode:
        raise ValueError('Media metadata could not be read.')
    meta = json.loads(probe.stdout)
    videos = [s for s in meta['streams'] if s.get('codec_type') == 'video']
    audios = [s for s in meta['streams'] if s.get('codec_type') == 'audio']
    if len(videos) != 1 or not audios:
        raise ValueError('Expected one video stream and an audio stream.')
    video, audio = videos[0], audios[0]
    duration = float(meta['format']['duration'])
    if not math.isfinite(duration) or duration <= 0:
        raise ValueError('Invalid media duration.')
    if (video.get('width'), video.get('height')) != (1080, 1920):
        raise ValueError('Export dimensions must be 1080 × 1920.')
    rotation = float(video.get('tags', {}).get('rotate', 0))
    for side in video.get('side_data_list', []):
        rotation += float(side.get('rotation', 0))
    if not math.isfinite(rotation) or rotation % 360 != 0:
        raise ValueError('Export has an unexpected display rotation.')
    start_offset = abs(float(audio.get('start_time', 0)) - float(video.get('start_time', 0)))
    if not math.isfinite(start_offset) or start_offset > 0.12:
        raise ValueError('Audio/video stream start times differ by more than 120 ms.')
    if expected_duration is not None and (not math.isfinite(expected_duration) or abs(duration - expected_duration) > 0.2):
        raise ValueError('Export duration differs from the approved edit by more than 200 ms.')
    decoded = subprocess.run(['ffmpeg', '-v', 'error', '-xerror', '-nostdin', '-i', str(path), '-map', '0:v:0', '-map', '0:a:0', '-f', 'null', '-'], capture_output=True, timeout=600)
    if decoded.returncode:
        raise ValueError('Export could not be fully decoded.')
    digest = hashlib.sha256()
    with path.open('rb') as file:
        for block in iter(lambda: file.read(1024 * 1024), b''):
            digest.update(block)
    return {'sha256': digest.hexdigest(), 'duration_seconds': duration,
            'width': video['width'], 'height': video['height'],
            'audio_video_start_offset_seconds': start_offset, 'fully_decoded': True,
            'evidence': 'file structure and stream timing only',
            'perceptual_audio_sync': 'requires human playback review'}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('file')
    parser.add_argument('--expected-duration', type=float)
    args = parser.parse_args()
    try:
        print(json.dumps(verify(args.file, args.expected_duration), allow_nan=False))
    except (ValueError, KeyError, OSError, subprocess.TimeoutExpired):
        raise SystemExit('Export validation failed. Original file retained; raw media metadata and paths withheld.')
