# Bid admin: loading pages, dialog forms, QR codes and sale cover, before and after

**These are component-level shots, not real-page shots.** The seeded stack that
`scripts/real-page-shots.mjs` needs (Postgres, Redis, the API and the auth app) was not started in
the environment these were taken in, so the screens were rendered on their own instead.

How they were taken: Bid admin (`apps/web`) ran in dev (`next dev`) with a temporary route, not
committed, that renders the real components on fixture data inside a staff-density frame
(`data-lax-density="staff"`, staff canvas). Chromium drove it at 1440 and 375, light and dark
(`lax_theme` cookie plus `colorScheme`), at a device scale of 1, with animations switched off and
the cookie banner hidden. There is no staff shell (sidebar, top bar) in the shots.

- **Before** is `origin/main`, shot first, before any edit.
- **After** is this branch.
- Files are named `<before|after>-<scene>-<width>-<theme>.png`.

## Scenes

| Scene | What it shows |
|---|---|
| `loading-finance` | `app/admin/(finance)/finance/loading.tsx`, the finance hub |
| `loading-overview` | `app/admin/(platform)/(dashboard)/loading.tsx`, Overview |
| `loading-neutral` | `app/admin/(platform)/loading.tsx`; `(finance)/loading.tsx` and `(shared)/loading.tsx` re-export it |
| `loading-cover` | the sale cover tab's loading route |
| `loading-collections` | `app/admin/(shared)/collections/loading.tsx` |
| `dialog-create-artist` | "Create an artist profile" with the name cleared and **Create profile** pressed |
| `dialog-guest-two` | check-in dialog for a guest with two buying entities, a bad paddle ("abc") and **Check in** pressed |
| `dialog-guest-one` | the same with one buying entity (the paddle is the only field) |
| `dialog-emergency` | "Add a lot to the live sale", **Add lot to sale** pressed on an empty form |
| `wizard-saving`, `wizard-saved` | the draft indicator ("Saving draft…", "Draft saved 20 seconds ago") |
| `sale-cover` | the sale cover editor with a default slot zoomed to 1.6: focal point, zoom stepper, the three previews with their text zones |
| `qr-dialog` | the QR dialog's loaded state: tile, short link, buttons |
| `qr-print` | the single-code print window, in an iframe (`srcdoc`) |
| `qr-lots` | the lot-label print window (four labels), in an iframe |

## What the shots show

Pixel comparison, before against after, same size (share of pixels that differ by more than 8 in a
channel):

| Scene | Result |
|---|---|
| All five loading routes, 20 shots | **0.000%**: every pixel the same. The skeleton shapes are unchanged. |
| `wizard-saving`, `wizard-saved` | **0.000%**. The spinner glyph is the same ring. |
| `dialog-emergency` | **0.000%**. It already had the summary; only the string behind the starting price changed. |
| `dialog-guest-one` | **0.000%**: one field, inline error only, no summary, as before. |
| `dialog-create-artist`, `dialog-guest-two` | The summary is new (7% to 48% of pixels, the dialog grows by the summary's height). |
| `sale-cover` | 0.10% to 0.16%: the focal point ring and the dashed zone outlines in the previews. |
| `qr-dialog` | Light: **0.000%**. Dark: 0.2% (1440) and 0.7% (375): the tile's border, now the light hairline. |
| `qr-print`, `qr-lots` | 0.05% to 0.5%, largest channel difference 9 of 255: the ink and frame colours, see below. |

### Loading routes

Each route is now inside `PageSkeleton` (one busy status that reads a label), around the shape it
had. The shapes and heights are the same as before to the pixel. What changes is not visible: the
route is now one `role="status"` with a label ("Loading finance", "Loading your overview",
"Loading", "Loading the cover and home settings", "Loading collections"), and the skeleton's own
text is hidden from assistive technology while it loads, so the page's title is read once the page
arrives and not twice. Before, these routes had `aria-busy` and no label (the cover one had an
`aria-label`).

### Dialogs with errors

Focus after the failed submit, read from the page (`document.activeElement`; `before-probes.json` and `after-probes.json` hold it, with each page's live regions):

| Scene | Before | After |
|---|---|---|
| `dialog-create-artist` | the **Create profile** button | the "There is a problem" summary, linking to the name field |
| `dialog-guest-two` | the **Check in** button | the summary, linking to the paddle field |
| `dialog-guest-one` | the **Check in** button | the **Check in** button (inline error only, as before) |
| `dialog-emergency` | the summary | the summary |

Messages are word for word the same, in the summary and under the field.

### QR codes

The tile is white in both themes (`data-lax-scheme="light"`, `bg-lax-surface`). The probe in
`after-probes.json` read from the page (1440): tile background `rgb(255, 255, 255)` in light **and** dark;
module fills `#FFFFFF` (ground) and `#000000` (modules) in both. The decoding proof is a unit test,
`qr-tile.test.tsx`: it renders the code as the dialog does, draws the SVG at 2 to 5 pixels a
module, and decodes it with `@zxing/library` (the decoder the repo already ships for the check-in
scanner) to the short link, at the dialog's 224px and the lot label's 160px. A control in the same
file shows light modules on a dark ground do not decode.

**Print windows.** A new window has none of the page's styles and prints on white paper, so the ink
and hairline are read with `readLaxColour` in the light scheme whatever theme the page is in (the
root's `color-scheme` is set to light while the colours are read, then put back). The page probe
(`colours` in `after-probes.json`) reads `{"ink":"#181a1a","line":"#e5e5e3","paper":"#ffffff"}` in light
and in dark. A first version that set `data-lax-scheme="light"` on the root read the dark values
(`#ededeb` ink on white paper); the page check caught that and the code was changed.

The `before` print shots are the old document string with `#111` and `#ddd`, copied into the
harness; the `after` shots call the real `qrCodePrintDocument` and `lotQrLabelsPrintDocument`.
`before-qr-dialog` likewise uses the old tile markup (`bg-white`) copied into the harness, because
the real dialog loads its data through a server action that needs the API.

## Known differences

- **Print ink and frame.** `#111` text becomes `#181a1a`, and the `#ddd` frame becomes `#e5e5e3` (the
  kit's light ink and hairline). Nothing in the kit resolves to the old two values. Both are dark on
  white paper and light grey.
- **QR tile border in the dark theme.** Inside the light scope the border is the light hairline
  (`#e5e5e3`), not the dark one (`#2b2e2e`). The tile itself is the same white.
- **Sale cover.** The keep-in-frame outline colour is `rgb(255 255 255 / 0.9)` before and the kit's
  on-media muted colour after (`rgb(255 255 255 / 0.86)` light, `rgb(247 247 246 / 0.82)` dark); its
  radius goes from 2px to the kit's 4px. The focal ring is `#ffffff` before and the kit's on-media
  colour after (`#ffffff` light, `#f7f7f6` dark). Both sit over a picture and keep their dark shadow.
- **Draft indicator.** Same text, same polite live region, same ring glyph. The ring now stays still
  under reduced motion (it kept turning before).

## Not covered by these shots

- The staff shell, real data, real pictures (fixture gradient) and the real QR dialog load.
- The telephone booking dialog: left as it was, see the pull request.
- The two saleroom loading routes: they are in a different change.
