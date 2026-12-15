# Auctions menu: departments when no sale is open

Screenshots of `/dev/auctions-menu?state=<state>` with the Auctions menu open, at 1024, 1280 and 1440 px, light and dark.
Files are `<state>-<width>-<scheme>.png`. States: `live`, `mixed` (live and coming up), `coming-up`, `quiet` (departments), `before` (nothing: links only). Pictures are demo fixtures.

Truncation check (scrollWidth vs clientWidth, scrollHeight vs clientHeight on every visible tile title, line and the quiet line): no tile text truncated in any of the 30 shots. The longest department names ("Design & decorative arts", "Books & manuscripts") fit on one line at 152 px.
