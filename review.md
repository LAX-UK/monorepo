Verdict: SHIP

# Review of PR #1681: the saleroom display's labels are sentence case, with no wide tracking (TCM-14)

Reviewed head: branch `fix/web-sentence-case-saleroom-display` at `0a9b1e556`, against `origin/main` at `ae0a039d2`.

## Plan and audit match

- This is plan 3.3, PR 1, the Bid saleroom display slice (`/display/[saleId]`). The plan's only display exception is weight (TCM-15), not case. Removing capitals and keeping `font-black` and `font-bold` is the right reading.
- 20 labels lose `uppercase` and the caps tracking. The status pill's data labels go from "LIVE", "PAUSED", "ENDED" and "STANDBY" to sentence case, and the presentation test is updated. No e2e test or other code asserts the old capitals. I grepped `apps/web/src` and the e2e folder.
- `paddleLabel` comes from `formatDisplayLeaderLabel` ("Paddle 214", "Floor", or the channel label), which is already sentence case. Nothing lowercase becomes visible.
- Keeping `tracking-[0.35em]` on the pairing code is justified: it's a code typed in by hand, like digits and kbd. The test pins it as the one allowed match, so a new caps class would fail.
- A grep of `features/saleroom` on the PR head finds no other caps or wide tracking, apart from the two clerk-console items below.

## Blocking

None.

## Should fix (here or as a named follow-up)

1. **`font-mono` on the clerk console breaks the Montserrat/Outfit rule.** This is pre-existing and outside this PR's display scope. `clerk-console/display-control-panel.tsx:103` and `:165` use `font-mono`, plus `uppercase tracking-widest`, for the pairing-code input and code. Design rule 5 forbids monospace. Keeping the code entry spaced is reasonable, but the face should be `font-label` with `tabular-nums`. Name it as a follow-up, alongside the NEW-1 `font-mono` fix in 4.6.
2. The `Up next` compact label and the `Stat` labels stay at 10px and 12px. That's fine here, but TCM-13 (3.3 PR 4) should list the display, or record it as part of the display exception, so it isn't forgotten.
3. `label-case.ts` repeats `@auction/ui`'s rule. See #1675: fold it into one lint once 3.3 PR 1 is done.

## Checks run (on the PR head)

- `apps/web`: `vitest run --maxWorkers=2 src/features/saleroom src/app/display`: 36 files, 191 tests pass. `tsc --noEmit`: pass. `next build`: pass.
- `biome check` on the 10 changed files: clean.
- Guardrails: `lint:ui-guardrails`, `lint:client-boundary`, `lint:deps`, `lint:layers`, `lint:web-guardrails`, `lint:bid-public-kit`, `lint:brand-name`, `lint:client-copy`, `lint:legal-names`, `lint:test-mocks`, `lint:compositor`, `lint:datetime`, `lint:web-barrel-imports`: all pass.

## Screenshots (independent)

I rendered the real `SaleroomDisplayOverlay` for fair warning and sold (with a paddle label), with Bid's `globals.css` (compiled with Tailwind 4) and the self-hosted fonts. I shot it in Chromium at 375px and 1280px. The display forces its own dark palette, so light and dark render the same, as intended. The screenshots aren't committed.

- "Fair warning" is on one line at 1280px, black weight, amber on the warning wash. At 375px it just fits edge to edge, which is fine for a room screen.
- "Sold" plus the paddle line reads cleanly. The paddle line is in sentence case, at the same size and opacity.
- Outfit only. No horizontal overflow (0px).

## Overlap with open PRs (#1657 to #1682)

- `apps/web/src/test/label-case.ts` is shared with #1673, #1675 and #1678, and is byte-identical in all four. There's no other shared file.
