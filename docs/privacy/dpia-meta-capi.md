# DPIA note: Meta Conversions API (server-side)

**Scope**: LAX auction platform production (`lax.bid`).  
**Last updated**: 2026-07-23.

## Processing activities

1. **Browser (consent: marketing + analytics)** — GTM web container → first-party sGTM (`gtm.lax.bid`) → GA4 / Meta Pixel + CAPI tag. Sets/reads `_fbp`, `_fbc`, and related first-party identifiers subject to consent.
2. **Server (request-bound, consent: marketing)** — API emits events when the user performs an action in-session; `EventMarketingConsentGate` allows an event only when `event.consent.marketing` is true (from `x-lax-consent-marketing` / `x-lax-consent-analytics` headers set by the web app after cookie consent). PII is hashed (SHA-256) before leaving our infrastructure. `event_source_url` (sanitized path/query), client IP, and user-agent are forwarded when present for Event Match Quality.
3. **Server (webhook / backend, no browser session)** — `Purchase` on payment capture and `CompleteRegistration` on KYC approval are **not sent**. There is no consent signal at that point and legitimate interest is not relied on for advertising conversions, so these events are not built, stored or published. They can be sent again only once the person's recorded marketing choice is carried onto the event.

## Data minimisation

- Outbox stores event payloads **without** plaintext PII.
- Email/name resolved at publish time in the worker and hashed per Meta spec.
- `_fbp` / `_fbc` persisted in Postgres + Redis (90-day TTL) keyed by `userId` for async conversion matching.
- **UTM / campaign attribution (marketing consent, feature-flagged)** — First/last campaign snapshots (`utm_*`, click ids) in a first-party cookie (`_lax_attr`, 90 days) synced to `marketing_attribution` via authenticated `PUT /marketing/attribution`. Attached only to website events sent with marketing consent as namespaced `attribution_first_*` / `attribution_last_*` params (not GA4 reserved `utm_*` on Measurement Protocol). See [utm-attribution.md](../marketing/utm-attribution.md).
- Website events include `event_source_url` (Referer / `x-lax-page-url`) and client IP/UA only when the request originates from the browser.

## Retention

- Outbox rows: terminal states (`sent` / `skipped` / `failed`) purged after 30 days; payloads may contain IP/UA/URLs until purge.
- Postgres click IDs: purged after 90 days (daily worker job); Redis cache 90-day TTL.
- Postgres marketing attribution snapshots: purged after 90 days (same worker job); Redis cache 90-day TTL when enabled.
- Postgres marketing consent records (`marketing_consent_record`: the marketing choice, with `_fbp` / `_fbc`, recorded against one payment or identity check; written when a purchase or sign-up starts with marketing consent, from the release that turns recording on): purged 90 days after capture, used or not (daily worker job); deleted with the account on erasure and included in the data export.
- Meta: per Meta Business Tools terms.

## International transfers

Meta (US) and Google (GTM cloud image / tooling) may process data outside the UK/EEA. We rely on Meta and Google DPAs/SCCs where applicable and limit payloads to hashed identifiers and event facts. A full transfer impact assessment is maintained with legal counsel when vendors or regions change.

## Sub-processors

| Party | Role |
|-------|------|
| Meta Platforms | Ads measurement (CAPI); independent controller for matched audiences |
| Google (Tag Manager / cloud image) | Server-side tagging container image (operated by Stape on our behalf) |
| Stape OÜ (Estonia, EEA) | Managed server-side GTM hosting and TLS termination for `gtm.lax.bid` |

## User rights

- Consent withdrawal via cookie banner / footer preferences stops new consent-based events and triggers `DELETE /marketing/attribution` plus removal of the `_lax_attr` cookie.
- Server-generated payment and KYC events are not sent to Meta; no data about them leaves for advertising.
- Data subject requests: contact privacy@lax.bid; Meta acts as independent controller for matched ads.

## Review triggers

- New vendors in sGTM (TikTok, LinkedIn, etc.)
- Cross-border transfer changes
- CNIL / ICO guidance updates on server-side tagging
- Any change that sends server-generated events without per-person marketing consent
