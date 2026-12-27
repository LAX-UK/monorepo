# Kit menu and tooltip primitives

Before and after for the menu and tooltip primitives that moved into the kit
(`packages/ui/src/lax/menu-primitives.tsx`, `tooltip-primitives.tsx`) and now draw with lax tokens.
Rendered from the real kit `Menu` and `Tooltip` over sample content, with the web app's own CSS, at
the client density (lax bid) and the staff density (Bid admin); `harness/run.mjs` redraws them.

Files are `<bid|admin>-<menu|tooltip>-<1440|375>-<light|dark>-<before|after>.png`. The menu is open
with a label, a shortcut, a disabled item, a separator and a danger item; the tooltip is the label
with a shortcut under the copy button.

| Pair | Identical |
| --- | --- |
| lax bid, menu, 1440 and 375, light and dark | yes, byte for byte |
| lax bid, tooltip, 1440 and 375, light and dark | yes, byte for byte |
| Bid admin, menu, 1440 and 375, light and dark | yes, byte for byte |
| Bid admin, tooltip, 1440 and 375, light and dark | yes, byte for byte |

The kit components already set every one of these values themselves, so moving the defaults into the
primitives changes nothing the kit draws. The old import paths still work and now draw with the kit tokens too (they used the older surface
tokens before); importers that style their own classes on top were not screenshotted separately.
