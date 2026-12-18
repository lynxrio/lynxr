# Isolated creator UI acceptance

Recovered from the reviewed #24 harness (`4d05890d`), adapted to the creator P0 fixture namespace and explicit Supabase JSON output. This serves the actual web application with only its Supabase configuration rewritten in memory to the named local backend. CSP blocks production services, provider media, workers and paid inference. It binds to loopback and suppresses access logs.

```sh
python3 tools/creator_qa/prepare.py --mobile-backend mobile/backend
python3 tools/creator_qa/serve.py --mobile-backend mobile/backend --port 8831
```

Preparation requires the existing disposable `supabase_db_lynxr-ios-local` stack. It applies existing checked-in contracts only there, creates new `creator-p0-web-*` fixtures and never resets the stack or overwrites an existing creator document. Fixture scripts are authored, not generated or extracted; source media is intentionally unavailable. Any test entitlement is synthetic and makes no payment-provider request.

The browser entry is `http://127.0.0.1:8831/?e=creator-p0-web-a%40example.invalid&c=qa-entry`. The disposable fixture password is defined in `prepare.py`; never use a real credential in this harness.

Native acceptance uses `CreatorJourneyTests` on Simulator with bundle `io.lynxr.mobile`, plus synthetic-media logic tests. The separate physical suite uses the installed development identity and skips on Simulator. Neither suite proves provider publishing or real AI generation. Never point the Simulator build or fixture scripts at the physical iPhone, its original identity, or its protected backup.
