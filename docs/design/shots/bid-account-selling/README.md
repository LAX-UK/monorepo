# lax bid account: selling, submissions, exports and buyer agents

Playwright screenshots of the real components, rendered by `next dev` on a temporary fixture page with
mocked props and no API behind them (failed sends and the export list are answered by intercepted
requests). `before/` is main, `after/` is the PR branch. Each is taken at 1440 and 375 px, light and
dark, named `{scene}-{width}-{theme}.png`.

Scenes: selling dashboard (agreement, unsold choice, composer), unsold choice error, message failed and
sending; submission photos empty, filled and error, and the phone "More actions" sheet; export buttons,
menu and off-with-reason hint; export confirm sheet (estimate, large estimate, estimating, sign-in,
starting); export history (jobs, loading, empty, error); buyer agent revoke dialog and its error;
members with a row error; invitations with a failed resend.
