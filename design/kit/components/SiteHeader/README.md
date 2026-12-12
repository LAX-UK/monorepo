# SiteHeader

The site header every public product draws: the LAX family bar, then the lockup, the main navigation and the header actions, solid on a page or transparent over a photograph.

**Being rebuilt.** This is a reference pattern of the public products, which are being rebuilt; follow it for structure and behaviour, and expect details to change.

## When to use

- On every public page of lax bid, lax shop, lax art and lax account. A product never builds its own header row.
- Solid (`on-light` tone) on an ordinary page; transparent with the `on-dark` tone while a photograph band sits under it (`useHeaderChrome({ transparent })`), turning solid once the page scrolls or a menu opens.

Each product composes its header from these shared parts (lax art's `art-header.client.tsx` is the reference). This preview composes the same parts with the plain LAX lockup and neutral demo navigation; a product puts its own lockup, sections, search suggestions and product action in the same slots.

## Parts and behaviour

- `LaxFamilyBar`: the family row (lax art, lax shop, lax bid, then lax account after a divider) with a 2px line under the current product, and up to three help links on the right in 12px muted type with a 36px hit area.
- `MarketingHeaderMegaNav`: the lockup slot, the section triggers and their panels; a section with `linkHref` is a plain link with no panel.
- `MarketingTopBarSlots`: the right-hand side. Below 768px only the menu button shows (search, account and the product action live in the bottom tab bar). From 768px: search, product action, account, then the menu button. Search is an underlined 240px field from 1280px and an icon below that.
- `MarketingAccountEntry`: Sign in when signed out; the avatar, first name and the shared account menu when signed in.
- `MarketingChromeIconButton`: 44 × 44px icon controls with the shared focus ring.

## Do and don't

- Do take the tone from `useHeaderChrome`, and pass the same `headerTone` to every part so the bar, icons and logo recolour together.
- Do keep the lockup inline (`LaxLockup` / `LaxLogo` in `.lax-logo`), so the theme, the OS setting and a photograph recolour it with no image filter.
- Do give help links that open a sheet a `render` function, so they keep the help-link look.
- Don't add controls to the family bar: its `message` and `actions` props are deprecated.
- Don't stay transparent over a white page: the photograph's hero signal goes with the picture.

## States in the preview

- Signed out, on a page
- Signed in
- Over a photograph (transparent until the page scrolls)
- Light and dark: the preview's switch. Client density only: these patterns are public-product parts.
- 375px: the same markup; the layout changes with the screen width, as on the live sites.

Not shown: The open states (the navigation panel, the search sheet, the account menu and the phone menu) are not shown: they open in the browser, and the menus render in a portal that a static rendition cannot hold.

## Static rendition

Not live: these parts import Next.js (`next/link`, `next/image`, `next/navigation`) and the app's theme, so they are not in the classic-script bundle. The preview is the real component's markup, rendered on the server with React 19 and small stand-ins for those Next.js modules (a plain link, a plain image, a fixed path), and styled with CSS compiled from lax art's stylesheet: lax art has no accent, so the pattern shows in the family's neutral form. On other products the product accent replaces ink where the pattern uses `--color-product-accent`. Demo content is neutral: example.com links, demo names and simple geometric pictures.

## Source

- `packages/marketing-ui/src/header/marketing-top-bar-slots.tsx`
- `packages/marketing-ui/src/header/marketing-header-mega-nav.tsx`
- `packages/marketing-ui/src/lax-family-bar.tsx`
- `packages/marketing-ui/src/header/use-header-chrome.ts`
- `packages/marketing-ui/src/marketing-header.css`

## Props (from the types)

```ts
export type LaxFamilyBarProps = {
  links: readonly LaxFamilyBarLink[];
  /** Up to three help links on the right: 12px muted type, each with a 36px hit area. */
  helpLinks?: readonly LaxFamilyBarHelpLink[];
  /**
   * A short note on the right. Plain text, one line.
   * @deprecated Use `helpLinks`. Kept until every product has adopted the shared header.
   */
  message?: string;
  /**
   * Product controls that share the row.
   * @deprecated Controls move to the product action row. Kept until every product has adopted it.
   */
  actions?: ReactNode;
  tone?: LaxFamilyBarTone;
  className?: string;
};

export type MarketingTopBarSlotsProps = {
  /** The underlined 240px search field; shown from 1280px. */
  searchField: ReactNode;
  /** The search icon button; shown from 768px up to 1279px. */
  searchIcon: ReactNode;
  /** The product action (Shop basket, lax.art favourites). Omit when the product has none. */
  productAction?: ReactNode;
  account: ReactNode;
  /** The menu button; the only control besides the lockup below 768px. */
  menuButton: ReactNode;
  className?: string;
};

export type MarketingMegaNavSection = {
  id: string;
  label: string;
  items: readonly MarketingMegaNavItem[];
  viewAllHref?: string;
  viewAllLabel?: string;
  /** Renders the section as a plain link with no panel. */
  linkHref?: string;
  /** Titled link columns shown instead of `items`. */
  columns?: readonly MarketingMegaNavColumn[];
};

export type MarketingAccountEntryProps = {
  /** `null` when signed out. */
  viewer: MarketingAccountEntryViewer | null;
  signInHref: string;
  createAccountHref: string;
  /**
   * Signed in: the shared menu (identity, the product's pages, other LAX products, LAX Account,
   * Sign out). Every product's menu is built from this.
   */
  menu?: MarketingAccountMenu;
  /**
   * Signed in: a whole menu body in place of `menu`, for LAX Bid's account switcher until it moves
   * onto the shared menu. Ignored when `menu` is given.
   */
  menuItems?: ReactNode;
  /** Signed out: the line above the buttons. */
  signedOutIntro?: string;
  signInLabel?: string;
  createAccountLabel?: string;
  /**
   * Signed in: what the button shows in place of the avatar, first name and chevron, for a
   * product whose account is more than the person (an organisation they act for). Pair it with
   * `triggerLabel`.
   */
  triggerContent?: ReactNode;
  /**
   * The accessible name of a `triggerContent` button that switches accounts (LAX Bid's "Your
   * accounts, …"). Every other signed-in button is named "Account menu, {name}".
   */
  triggerLabel?: string;
  /** Shows a dot on the entry while something needs the person. */
  attention?: boolean;
  /** Renders the Sign in and Create account links, e.g. a plain anchor for auth-start routes. */
  renderAuthLink?: (props: { href: string; className: string; children: ReactNode }) => ReactNode;
```
