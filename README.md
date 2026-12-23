# Kit hover tokens: resting shots

Real-page shots from `scripts/real-page-shots.mjs --compare origin/main` for the motion PR "hover and press on tokens in the marketing and staff kits". `before/` is main, `after/` is the PR branch. Routes: bid-home, bid-sell (marketing-ui), admin-list, admin-record (staff-ui), at 1440 and 375, light and dark.

15 of 16 pairs are byte-identical. `bid-sell__375-dark` differs only by the cookie consent banner, which appears in one shot or the other at random (in this run it is in `before/`; in an earlier run it was in `after/`).
