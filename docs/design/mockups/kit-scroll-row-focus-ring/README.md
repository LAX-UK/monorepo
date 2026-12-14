# Focus ring in the kit's tab rows

Screenshots of the kit tab components with keyboard focus (`:focus-visible`) on the current tab, at 1440 and 375, light and dark. They were taken from a small page that renders the components with the shared stylesheets and the page shell's padding.

- `*-after.png`: this change. The 2px ring is whole on all four sides.
- `*-before.png`: the previous behaviour (1440 light, 375 light for the Live now tabs; 1440 light for the Results tabs). The ring is cut off above and below, so it reads as a pair of brackets, and on phones "All live sales" is scrolled out of view.

| File prefix | Component | Used on |
| --- | --- | --- |
| `live-tabs` | `Tabs` with a trailing link | Bid home, Live now |
| `results-tabs` | `TabNav` (More menu on overflow) | Bid Results page |
| `consignment-tabs` | `TabNav` with `overflow="scroll"` | Seller consignment page |
| `lot-status` | `SegmentedLinks` | Sale room lot status |
| `secondary-tabs` | `SecondaryTabNav` | Admin sale sections |

The line under the Live now tabs now starts at the page margin (40px at 1440, 16px at 375) instead of the screen edge.

## Notes

- The `*-after.png` crops start about 4px higher than the `*-before.png` ones, because the scroll row now begins 4px above the tabs (the ring room). The tabs themselves sit in the same place.
- `live-long-title-last-tab-320-*` and `-375-*`: a long sale title on the last tab, focused by keyboard with the row scrolled to its end. On phones a tab is capped to the room beside "All live sales", so the title ends in an ellipsis and the ring stays whole.
- `results-more-button-320-*` and `-375-*`: the "More" button on the Results tabs, focused by keyboard.
