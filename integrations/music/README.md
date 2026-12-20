# TikTok music reader

Server-only, read-only implementation of the official CML discovery endpoint.
It complements the historical `research/trend_intelligence/music_intelligence.py`
prototype on `feat/trend-intelligence-v2`; it does not import that prototype's
inferred adoption metrics or change its VideoRecord contract.

`CMLReader.popular()` returns source ranks, observation time, requested window,
region, genre, nullable metrics, daily rank history and eligible clip IDs. These
records are integration-local, not a new shared database schema. Publish a
reviewed shared contract before wiring them into Discover or generation.
Preview URLs are deliberately not returned yet: a client playback policy and
platform approvals must be verified first. Audio is never downloaded or mixed
into an export. A clip ID is usable only in an approved TikTok Direct Post flow.

Run isolated contracts:

    python3 -m unittest discover -s integrations/music -v

Run the actual adapter on an authorized server after configuring the environment
in API_REQUIREMENTS.md:

    python3 integrations/music/cli.py --region US --window 7DAY

The CLI outputs normalized observations or a sanitized unavailable state. It
never substitutes fixtures. No credentials are accepted as command arguments.
One persistent reader instance caches results and credentials in memory. Deploy
one ingestion worker per app, with an external global rate limiter before scaling
across workers. No hosted endpoint, scheduler or production UI is enabled yet.
429 pauses requests for a minute; transient failures surface for the job runner
to retry. There is no publication action in this reader.
