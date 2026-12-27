# Staff tools leftovers: impersonation banner and chart colours

- **Impersonation banner.** Bid admin's banner is now the kit `Notice` (danger) in the staff shell's
  `banner` slot, full width above the top bar, on staff tokens. It sits in the page flow, so the page
  needs no padding. Pictures: `after-banner-on-*` (banner showing) and `after-banner-off-*` (no
  impersonation).
- **Chart colours.** The staff chart renderer reads staff tokens (accent, info, subtle, danger, line),
  so the series follow light and dark: navy in light, its lighter value in dark. Both sets of pictures
  show the line, bar and donut charts.

Made by `harness/run.mjs`, which bundles the real `ImpersonationBanner` and `ChartRenderer` inside the
kit `StaffShell` over sample numbers (only the end-impersonation action is replaced), at 1440 and 375,
light and dark:

```
CHROMIUM_PATH=<chromium binary> node docs/design/screenshots/staff-tools-leftovers/harness/run.mjs --prefix after
```
