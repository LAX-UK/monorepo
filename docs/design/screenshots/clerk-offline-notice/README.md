# Saleroom clerk screen: offline notice

Playwright screenshots of the clerk console on fixture lots (2x), `{before|after}-{connected|offline}-{width}-{theme}.png`.
Offline is the live status read failing. After: an "Offline" notice leads the alerts and the
bid form, session controls, advance, hammer and pass are disabled until the connection returns.
The fixed orange strip across the top is the existing live-connectivity banner; the fixture has
no admin shell, so it sits over the alerts. At 375 the console is read-only, so only the notice shows.
