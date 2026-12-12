# MarketingFooter

The full site footer of the public products: the lockup, the link columns (plus Connect when the product has social profiles) and the copyright line.

**Being rebuilt.** This is a reference pattern of the public products, which are being rebuilt; follow it for structure and behaviour, and expect details to change.

## When to use

- At the end of every public page. Pages with no room for it (a workspace, a task or sign-in) use `MarketingCompactFooter`.

## Parts and behaviour

- Columns sit on one desktop row: seven columns fill a row only from 1280px and wrap onto a second row below that.
- On a phone each column is a disclosure that starts closed, so a long Legal list does not stretch the page; before scripts run, and at other widths, the links are simply shown.
- `renderLink` lets a product pass its own link component, drawn with `MARKETING_FOOTER_LINK_CLASS` so every footer link looks and behaves the same.
- A column whose links depend on the visitor passes `list` with the same `ul` markup.

## Do and don't

- Do show only the operating company's own social profiles (`MarketingFooterSocials` takes the product).
- Do write the copyright line with the product's registered company name, exactly as registered.
- Don't style footer links one by one: use the shared link class.

## States in the preview

- Full footer (desktop; on a phone before scripts run)
- On a phone once scripts run: each column is a closed disclosure
- Light and dark: the preview's switch. Client density only: these patterns are public-product parts.
- 375px: the same markup; the layout changes with the screen width, as on the live sites.

Not shown: The Connect column with social profiles is left out: it shows a real company's profiles. The phone disclosures are shown closed, in a phone-width frame at every preview width; opening one is interactive and not part of a static rendition.

## Static rendition

Not live: these parts import Next.js (`next/link`, `next/image`, `next/navigation`) and the app's theme, so they are not in the classic-script bundle. The preview is the real component's markup, rendered on the server with React 19 and small stand-ins for those Next.js modules (a plain link, a plain image, a fixed path), and styled with CSS compiled from lax art's stylesheet: lax art has no accent, so the pattern shows in the family's neutral form. On other products the product accent replaces ink where the pattern uses `--color-product-accent`. Demo content is neutral: example.com links, demo names and simple geometric pictures.

## Source

- `packages/marketing-ui/src/marketing-footer.tsx`
- `packages/marketing-ui/src/marketing-footer-section.tsx`
- `packages/marketing-ui/src/marketing-footer-link.ts`

## Props (from the types)

```ts
export type MarketingFooterProps = {
  logo: ReactNode;
  columns: ReadonlyArray<MarketingFooterColumn>;
  socials?: ReactNode;
  copyright: ReactNode;
  className?: string;
  headingId?: string;
  /**
   * Defaults to a plain anchor; storefronts pass Next.js `Link`, drawn with
   * `MARKETING_FOOTER_LINK_CLASS` so every footer link looks and behaves the same.
   */
  renderLink?: (link: MarketingFooterLink) => ReactNode;

export type MarketingFooterColumn = {
  id: string;
  title: string;
  links: ReadonlyArray<{ label: string; href: string }>;
  /**
   * A ready-made list that replaces `links`, for a column whose links depend on the visitor and so
   * are drawn in the browser. Give it the same `ul` markup as the default list
   * (`MARKETING_FOOTER_LIST_CLASS`, links in `MARKETING_FOOTER_LINK_CLASS`).
   */
  list?: ReactNode;
  /** Non-link status line after the links (e.g. "Sign-in status unavailable"). */
  note?: string;
};
```
