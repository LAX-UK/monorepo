# Kit pieces that left the old component files

Before and after for the kit pieces whose implementation moved out of `packages/ui/src/components/ui`
into `packages/ui/src/lax`: `switch-primitive.tsx`, `toggle-group-primitives.tsx`, `scroll-row.tsx`,
`toaster-primitive.tsx`, `illustration.tsx` and `status-badge.tsx`. The old files are deprecated
re-exports. Rendered from the real kit components (`Switch`, `SegmentedControl`, `TabNav`, `Toaster`,
`EmptyState`, `StatusBadge`) over sample content, with the web app's own CSS, at the client density
(lax bid) and the staff density (Bid admin); `harness/run.mjs` redraws them. "Before" is origin/main,
"after" is this branch.

Files are `<bid|admin>-<switch|segmented|tabs|toast|empty|badge>-<1440|375>-<light|dark>-<before|after>.png`.
The switch page shows on, off and locked; `segmented` shows both sizes; `tabs` shows the menu and the
scrolling overflow; the toast is a success toast with a line of detail.

| Pair | Identical |
| --- | --- |
| Switch, bid and admin, 1440 and 375, light and dark | yes, byte for byte |
| Segmented control, same eight | yes, byte for byte |
| Tab bar, same eight | yes, byte for byte |
| Toast, same eight | yes, byte for byte |
| Empty state, same eight | yes, byte for byte |
| Status badge, same eight | yes, byte for byte |

48 of 48 pairs match. Only imports changed inside the kit; no class, markup or prop moved.
