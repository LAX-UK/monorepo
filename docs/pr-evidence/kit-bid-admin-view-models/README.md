# Bid admin view models: screenshots and proofs

Real pages, before (`origin/main`) and after (this branch), captured with
`node scripts/real-page-shots.mjs --compare origin/main --scale 2 --routes admin-dashboard,admin-submission-header,admin-audit-log,admin-private-sales`
against a local stack seeded with `db:seed:local` and `db:seed:demo-full`. Fixture data only. Files are
`<before|after>-<route>-<width>-<theme>.png` at 1440 and 375, light and dark (32 files). I opened all 16 "after"
shots: each shows the real page with data (no sign-in, loading or skeleton screen).

## Result: all 16 pairs are byte-identical

The script's summary reports every pair as byte-identical, and I re-checked the SHA-256 of each pair.
That only proves there is **no visible change** on these pages. It does **not** prove the changed code
runs there, and for most of these pages it does not:

| Screen | Does it run the changed code? |
| --- | --- |
| `admin-submission-header` | Yes. The "Over SLA" badge comes from `buildSubmissionHeaderBadges`, whose tone type now comes from the kit preset. Label and tone are unchanged. |
| `admin-private-sales` | The list does not show basis points; `formatBps` is used on the deal page. The list is shown as the screen the plan names. |
| `admin-audit-log` | Not changed (the money formatter is left out, see the PR body). It shows today's strings, e.g. "Amount: £1,092.50". |
| `admin-dashboard` | The tile builders have no renderer in the app today (only tests use them), so the dashboard does not exercise them. |

The string-level proofs are unit tests:

- `formatBps`: every whole basis point from 0 to 10,000 (the database check range), negatives and large values,
  against the previous `toFixed(2)` code.
- Cover contrast badge: every two-decimal ratio from 1.00 to 21.00 (the analysis rounds each ratio to two
  decimals), against `toFixed(2)`.
- KPI builders: output still fits the tile renderer's props (type test) and feeds `metricCellFromKpiTile`.
- Header badge tones: the kit preset shows `critical` as `danger` and `warning` as `warning`, as the header does.

## Audit event money (left out): what a scratch run showed

Old local formatter vs the kit's `formatMajorMoney(minor / 100)` over all 17,576 three-letter codes and 15
amounts each (263,640 pairs): **0 differences for non-negative amounts, 263,640 differences for negative
ones** ("-£20.00" vs "−£20.00"; "-£0.00" for -0 vs "£0.00"). The kit's minor-unit `formatMoney` also changes
zero-decimal currencies ("JP¥10" becomes "JP¥1,000"). Audit payloads are free JSON with any currency and
amounts such as net or difference figures that can be negative, so the strings are not identical and the swap
is not in this change.
