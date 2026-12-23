# Q1 screenshots: Jewellery and Handbags & accessories

Taken from the real pages (home `/` and `/lot/<slug>/<id>`) of the web app running against a local
Postgres: the full migration chain (through 0417), the dev seed, then the demo-full seed, with the
API running. The demo pictures live on a CDN this environment cannot reach, so every picture is a
generated stand-in served locally; the layout is what these show. Widths 1440, 768, 375 and 320, light and dark.

- `departments-12-tiles-before-fix-*`: Jewellery and Handbags have a category but no picture (the
  state of production today and of the demo seed). Seven fixed columns: a row of 7 and a row of 5.
- `departments-12-tiles-*`: the same state after the fix: two even rows of six.
- `departments-14-tiles-*`: both departments with a picture: two even rows of seven. At 375 and 320
  the phone rail is shown at the start and scrolled to its end (`-rail-end`), so tiles 13 and 14 are covered.
- `lot-jewellery-*`, `lot-handbag-*`: the lot page of a jewellery and a handbag lot with three
  images: the `angles-zoom` treatment with its strip of angles. The live bidding panel needs the
  websocket service, which was not running, so it shows as loading.
