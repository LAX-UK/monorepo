# Organisations, workspace shell and account switcher: before and after

`before/` is main, `after/` is `kit/bid-orgs-workspace`. Each file is `<state>-<width>-<light|dark>.png` at 1440 and 375.
Captured with Playwright against `next dev` on a temporary fixture page that renders the components with sample data (names and figures are invented).
Error states that need a failing server action (access-request decision, older activity) are covered by unit tests, not screenshots.
The phone tab bar is hidden at 1440 by design, so `tab-bar-more` exists at 375 only.
