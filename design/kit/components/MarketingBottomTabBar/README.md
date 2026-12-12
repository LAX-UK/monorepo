# MarketingBottomTabBar

The docked bottom bar on phones: five shortcuts, each a 24px icon over an 11px label in a 56px row plus the safe area, shown below 768px only.

**Being rebuilt.** This is a reference pattern of the public products, which are being rebuilt; follow it for structure and behaviour, and expect details to change.

## When to use

- On every public product on phones: lax bid, lax shop, lax art and lax account each pass their own five tabs.
- Search and account live here on phones, not in the header row.

## Parts and behaviour

- Tabs are plain links; the current one has `aria-current="page"`, its label in semibold and a 2px indicator in the product's accent (`accent`, `accentOnDark`; the theme primary by default).
- A tab with `action: "search"` or `"menu"` is a button that opens the product's existing search dialog or phone menu.
- A badge is a dot ("needs attention") or a count, shown as "9+" above nine, in solid red with white text; screen readers hear it after the tab's name.
- `MarketingBottomBarSpace` is the one spacer at the end of the page that keeps content clear of the bar.

## Do and don't

- Do raise bottom-fixed things (cookie dock, toasts) with `BOTTOM_BAR_ABOVE_CLASS`; nothing else reserves the space.
- Do set `fullPageNavigation` or `prefetch: false` on a tab that starts a sign-in, so it is never fetched ahead of a tap.
- Don't show it from 768px: the header carries the same actions there.
- Don't leave it up while the keyboard is open, a modal is open or another bar holds the bottom slot: it hides itself and becomes `inert`.

## States in the preview

- Home is the current tab
- Saved is current, with a count badge; Account has a dot
- Light and dark: the preview's switch. Client density only: these patterns are public-product parts.
- 375px: the same markup; the layout changes with the screen width, as on the live sites.

Framing: The bar is fixed to the bottom of the screen and hidden from 768px. Here it is drawn in place in a phone-width frame at every width, so it can be read; that framing is for this preview only.

## Static rendition

Not live: these parts import Next.js (`next/link`, `next/image`, `next/navigation`) and the app's theme, so they are not in the classic-script bundle. The preview is the real component's markup, rendered on the server with React 19 and small stand-ins for those Next.js modules (a plain link, a plain image, a fixed path), and styled with CSS compiled from lax art's stylesheet: lax art has no accent, so the pattern shows in the family's neutral form. On other products the product accent replaces ink where the pattern uses `--color-product-accent`. Demo content is neutral: example.com links, demo names and simple geometric pictures.

## Source

- `packages/marketing-ui/src/marketing-bottom-tab-bar.tsx`
- `packages/marketing-ui/src/bottom-bar/bottom-tab-config.ts`
- `packages/marketing-ui/src/bottom-bar/marketing-bottom-bar.css`

## Props (from the types)

```ts
export type MarketingBottomTabBarProps = {
  tabs: readonly MarketingBottomTab[];
  /** The current path, from the router. */
  pathname: string;
  /** Opens the product's existing search dialog; used by the tab whose `action` is "search". */
  onSearch?: () => void;

export type MarketingBottomTab = MarketingBottomTabLink | MarketingBottomTabAction;

export const BOTTOM_TAB_COUNT_CAP = 9;

function cleanPath(path: string): string {
  const bare = path.split(/[?#]/)[0] ?? "";
  return bare.length > 1 ? bare.replace(/\/+$/, "") : bare || "/";

/** A badge on a tab: a plain dot, or a count (shown as "9+" above nine). */
export type MarketingBottomTabBadge = { kind: "dot" } | { kind: "count"; count: number };
```
