# Icons

LAX draws every icon from **lucide** (`lucide-react`). There is no second icon set, and icons are never redrawn or mixed with another family. The icons are not copied here: use lucide by name.

## The rule

- **One stroke: 1.75.** Wherever the kit is in use (`data-lax-ui`, which every kit region and every portalled menu, dialog, tooltip and toast carries), `svg.lucide` is drawn at `stroke-width: 1.75`, whatever size the icon is.
- **Three sizes in the interface:** 14px inside badges, chips and compact buttons; **16px in controls**, nav and menus (the kit's buttons, fields and menu items size their icons to 16px themselves); 20px in empty states.
- **Colour:** icons take `currentColor`, so they follow the text beside them. Secondary icons inside fields and menu items use `lax-subtle`.
- **Labels:** an icon next to a word is decorative and `aria-hidden`. An icon on its own (an icon-only button) has an accessible name and a tooltip with the same words.
- **Never** a 12px icon as a target on its own, and never an icon alone in a menu or nav item without its label (the collapsed staff rail, with tooltips, is the one exception).
- Icons reach 3:1 against their background (`lax-muted` or stronger, or a status dot token).

## Names in use on the public products

The public products take their icons through named wrappers in `@auction/marketing-ui` (`marketing-icons.tsx`), so the same meaning always gets the same lucide glyph at the same default size. Every wrapper is `aria-hidden`.

| Wrapper | lucide icon | Default size |
| --- | --- | --- |
| MarketingViewAllChevron | ChevronRight | 20px |
| MarketingCarouselPreviousIcon | ChevronLeft | 24px |
| MarketingCarouselNextIcon | ChevronRight | 24px |
| MarketingSearchIcon | Search | 20px |
| MarketingSearchRemoveIcon | SearchX | 20px |
| MarketingHomeIcon | House | 20px |
| MarketingGridIcon | LayoutGrid | 20px |
| MarketingHeartIcon | Heart | 24px |
| MarketingBagIcon | ShoppingBag | 32px |
| MarketingCircleAlertIcon | CircleAlert | 16px |
| MarketingInfoIcon | Info | 16px |
| MarketingBellIcon | Bell | 16px |
| MarketingBellRingIcon | BellRing | 16px |
| MarketingMenuIcon | Menu | 24px |
| MarketingCloseIcon | X | 24px |
| MarketingChevronDownIcon | ChevronDown | 16px |
| MarketingSunIcon | Sun | 20px |
| MarketingMoonIcon | Moon | 20px |
| MarketingUserIcon | User | 20px |
| MarketingShareIcon | Share2 | 20px |
| MarketingPlayIcon | Play | 24px |
| MarketingPauseIcon | Pause | 24px |
| MarketingMoreIcon | Ellipsis | 20px |
| MarketingCertificateIcon | Award | 20px |
| MarketingImageIcon | Image | 20px |
| MarketingPhoneIcon | Phone | 20px |
| MarketingArrowRightIcon | ArrowRight | 20px |
| MarketingMapPinIcon | MapPin | 20px |
| MarketingCalendarIcon | CalendarDays | 20px |
| MarketingClockIcon | Clock | 20px |
| MarketingMailIcon | Mail | 20px |
| MarketingArrowUpRightIcon | ArrowUpRight | 20px |
| MarketingCheckIcon | Check | 20px |
| MarketingSpinnerIcon | LoaderCircle (spins; still under reduced motion) | 20px |
| MarketingTruckIcon | Truck | 20px |
| MarketingReturnIcon | Undo2 | 20px |
| MarketingExpandIcon | Maximize2 | 20px |
| MarketingZoomInIcon | ZoomIn | 20px |
| MarketingZoomOutIcon | ZoomOut | 20px |
| MarketingRulerIcon | Ruler | 20px |
| MarketingMinusIcon | Minus | 20px |
| MarketingPlusIcon | Plus | 20px |
| MarketingTrashIcon | Trash2 | 20px |
| MarketingGavelIcon | Gavel | 20px |
| MarketingEyeIcon | Eye | 20px |

These wrappers set no stroke of their own: they take 1.75 inside a kit region and lucide's default elsewhere on the public pages. The site header, the footer and the feature card draw their icons through these wrappers; see them in the Patterns group.

## Staff tools

Staff tools import lucide through `@auction/staff-ui` (`icons.ts`), which re-exports the whole lucide set under one import, so the stroke rule and the guard on direct icon imports hold.
