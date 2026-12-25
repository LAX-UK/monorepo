# Lot and sale edit forms: stale-edit Notice (FBK-5)

The real lot and sale edit forms (`/dev/stale-edit`, fixture data) after a save that the API
refused with 409 `stale_version`. The screenshot script (`scripts/stale-edit-shots.mjs`) answers the
form's save with that refusal, so the Notice is the one the forms show. 2x, named
`{record}-form-conflict-{width}-{theme}.png`; the cookie banner and the Next.js dev badge are dev-stack
chrome, not part of the change.
