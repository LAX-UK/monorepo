# Screenshots for the LAX Admin loading screens and staff timing tokens

All taken from LAX Admin's real list components (Artists, Clients, Disputes) with sample rows, inside the real staff shell, at 1440x1000 and 375x812, light and dark.

- `loading-vs-loaded/` — for each list, `<list>-loading-<size>-<theme>.png` (the new loading screen, 700ms after load so the 150ms delay and the fade-in are over) next to `<list>-loaded-<size>-<theme>.png`. `measurements.json` has the boxes of the title, table card and every column header, loaded and loading: identical at 1440 in every case.
- `resting-base/` and `resting-head/` — the loaded lists with the staff CSS of the base commit (`lax-system.css` and `theme.css` as they were) and with this change. `sha256.json` in each holds the image hashes: all 12 match, so nothing at rest moved.
