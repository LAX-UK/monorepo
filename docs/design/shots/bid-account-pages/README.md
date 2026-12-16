# lax bid account pages on the lax kit

Captures of the running lax bid web app (`next dev`) with mocked data: the API is a local mock
answering the app's own response shapes for the invented person "Alex Example"; no real people or
data. 1440 and 375 px wide, light and dark, named `{state}-{width}-{theme}.png`.

`before/` is `main` at c0a8a9fc; `after/` is branch `kit/bid-account-pages`.

States: bids (data, empty, error, identity notice), telephone booking limit-increase form with an
error, purchases (data, empty, error), Pay, Collect, watching (data, empty, artist alert dialog
with two errors), collection, notifications, Bid settings (interests), verify identity, Home, and
the bids and purchases loading screens.

Not captured: the loading screens of the other account routes (the dev server does not show a
route's loading screen while its layout reads data, so the capture stayed on the previous page).
They are drawn by the same `AccountListSkeleton`, `HomeSkeleton`, Pay and Collect loading files.
