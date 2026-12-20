"""Server-only official CML reader. No scraping, local exports or token logging."""
import json
import math
import re
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, build_opener, HTTPRedirectHandler

API = 'https://open.tiktokapis.com'
SOURCE = 'https://developers.tiktok.com/docs/en/content-posting-api-reference-get-popular-tracks'


class Unavailable(RuntimeError):
    pass


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def transport(path, method, headers, body):
    """Fixed origin, bounded response, no redirects carrying Authorization."""
    try:
        with build_opener(NoRedirect).open(Request(API + path, data=body, headers=headers, method=method), timeout=15) as response:
            raw = response.read(2_000_001)
            if len(raw) > 2_000_000:
                raise Unavailable('Music response exceeded the size limit.')
            return response.status, json.loads(raw)
    except HTTPError as error:
        return error.code, {}
    except (URLError, ValueError, TimeoutError):
        raise Unavailable('Music service could not be reached.') from None


def normalize(payload, country, genre, window, observed_at):
    """Current rank is observed; no views/engagement or global popularity inferred."""
    rows = payload.get('data', {}).get('list')
    if not isinstance(rows, list) or len(rows) > 100:
        raise Unavailable('Music response was incompatible.')
    result, seen = [], set()
    for row in rows:
        if not isinstance(row, dict):
            raise Unavailable('Music response was incompatible.')
        ident, rank = row.get('commercial_music_id'), row.get('rank_position')
        if not isinstance(ident, str) or not re.fullmatch(r'\d+', ident) or ident in seen or not isinstance(rank, str) or not rank.isdigit() or not 1 <= int(rank) <= 100:
            raise Unavailable('Music response was incompatible.')
        seen.add(ident)
        history = []
        if not isinstance(row.get('trending_history', []), list) or len(row.get('trending_history', [])) > 30:
            raise Unavailable('Music history was incompatible.')
        for day in row.get('trending_history', []):
            date, position = day.get('date'), day.get('rank_position_daily')
            if not isinstance(date, str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', date):
                raise Unavailable('Music history was incompatible.')
            if position != 'NULL' and (not isinstance(position, str) or not position.isdigit() or not 1 <= int(position) <= 100):
                raise Unavailable('Music history was incompatible.')
            history.append({'date': date, 'rank': None if position == 'NULL' else int(position)})
        clips = []
        for name in ('full_duration_song_clip', 'trending_song_clip'):
            clip = row.get(name) or {}
            clip_id = clip.get('song_clip_id')
            if isinstance(clip_id, str) and re.fullmatch(r'\d+', clip_id):
                # No download/embed/export permission is inferred from discovery.
                clips.append({'id': clip_id, 'kind': name, 'duration': clip.get('duration')})
        result.append({'source': 'tiktok_cml', 'native_id': ident, 'category': 'music',
                       'title': str(row.get('commercial_music_name', ''))[:500],
                       'artist': str(row.get('artist', ''))[:500], 'region': country,
                       'genre': genre, 'window': window, 'observed_at': observed_at,
                       'rank': int(rank), 'history': history, 'clips': clips,
                       'views': None, 'engagement': None, 'provenance': SOURCE,
                       'permitted_workflow': 'tiktok_direct_post_only',
                       'export_audio_allowed': False})
    return result


class CMLReader:
    def __init__(self, client_key='', client_secret='', approved=False, request=transport, clock=time.monotonic, timestamp=time.time):
        self._key, self._secret, self._approved = client_key, client_secret, approved
        self._request, self._clock, self._timestamp = request, clock, timestamp
        self._token, self._expires, self._next = '', 0, 0
        self._cache = {}

    def __repr__(self):
        return '<CMLReader credentials redacted>'

    def popular(self, country='US', genre='ALL', window='7DAY'):
        if not self._approved or not self._key or not self._secret:
            raise Unavailable('TikTok music discovery is not configured and approved.')
        if not re.fullmatch(r'[A-Z]{2}|ALL', country) or not re.fullmatch(r'[A-Z0-9_&/ -]{1,60}', genre) or window not in ('1DAY', '7DAY', '30DAY', '90DAY'):
            raise ValueError('Invalid music filters.')
        now = self._clock()
        cache_key = (country, genre, window)
        cached = self._cache.get(cache_key)
        if cached and cached[0] > now:
            # Copy prevents caller mutation contaminating the cache.
            return json.loads(cached[1])
        if now < self._next:
            raise Unavailable('Music discovery is rate limited. Try again shortly.')
        self._next = now + 1.25  # under the app-wide limit; one reader per app worker
        if not self._token or self._expires <= now:
            status, body = self._request('/v2/oauth/token/', 'POST', {'Content-Type': 'application/x-www-form-urlencoded'}, urlencode({'grant_type': 'client_credentials', 'client_key': self._key, 'client_secret': self._secret}).encode())
            token, ttl = body.get('access_token'), body.get('expires_in')
            if status != 200 or not isinstance(token, str) or not token.startswith('clt.') or type(ttl) not in (int, float) or not math.isfinite(ttl) or ttl <= 60:
                raise Unavailable('TikTok music authorization is unavailable.')
            self._token, self._expires = token, now + min(ttl, 7200) - 60
        query = urlencode({'country_code': country, 'genre': genre, 'date_range': window})
        status, body = self._request('/v2/discovery/cml/trending_list/?' + query, 'GET', {'Authorization': 'Bearer ' + self._token}, None)
        if status == 401:
            self._token = ''
        if status == 429:
            self._next = now + 60
        if status != 200 or body.get('error', {}).get('code') != 'ok':
            raise Unavailable('TikTok music is unavailable. No results have been substituted.')
        try:
            result = normalize(body, country, genre, window, self._timestamp())
        except (AttributeError, TypeError, ValueError, KeyError):
            raise Unavailable('Music response was incompatible.') from None
        self._cache[cache_key] = (now + 300, json.dumps(result))
        return result
