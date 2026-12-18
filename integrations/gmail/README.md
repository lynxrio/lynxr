# Gmail contract prototype — no live connection

`prototype.cjs` accepts only an explicitly labelled fixture transport. It does not import a network client, create an authorization URL, store credentials or call Gmail. Both product interfaces display Gmail as unavailable. Manual paste, forwarded text and text-document intake operate independently.

The test contract separates authorization consent from a specific mailbox-read confirmation; binds a single-use five-minute state to an owner; limits a read to ten selected fixture messages; rejects other owners and responses arriving after disconnect; clears imported raw-message memory; and invokes mock revocation on disconnect. It has no send/reply/accept/modify operation. Fixture tests are not provider verification or a production OAuth implementation. Refresh tokens must never enter either client or the creator JSON document.

## Proposed live permission boundary

A standalone mailbox-body reader proposes only `https://www.googleapis.com/auth/gmail.readonly`. Metadata access cannot provide message bodies; current-message add-on scopes apply to add-ons. These scope distinctions and classifications are documented in [Google's Gmail scope reference](https://developers.google.com/workspace/gmail/api/auth/scopes). No Gmail scopes are added to normal Google sign-in.

Before any live connection, review and approve the Google OAuth client/redirects, authenticated server transport, one-use state/PKCE boundary, encrypted server credential store, explicit selected-message import consent, minimal message fields, retention limits, disconnect/revocation and verifiable deletion. Google documents restricted-scope verification and applicable server-data security assessment requirements and exceptions in its [restricted-scope guidance](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification). No verification or exception is assumed here.

The live deletion contract must distinguish provider credentials/raw imported messages from creator-confirmed briefs, authored scripts and local recordings. Provide explicit review/export/deletion choices and test owner isolation and revocation failures before claiming complete data deletion. The current mock clears only its fixture memory; it does not claim to delete cloud content or local Studio media. There is no production token table or migration in this increment.

## Current evidence

Six mock tests cover unavailable/live refusal, separate consent, state expiration/ownership/reuse, read isolation, import-memory deletion/revocation and disconnect or data deletion during a pending read, and refusal to replace another owner’s connection. No real mailbox, provider credentials, production database or email-sending permission was used.
