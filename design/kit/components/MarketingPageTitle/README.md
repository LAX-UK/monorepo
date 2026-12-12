# MarketingPageTitle

The one page title of the LAX family, in three looks (`TITLE_LOOKS`): `plain`, `photo` and `object`; a picture look with no picture renders the plain title.

**Being rebuilt.** This is a reference pattern of the public products, which are being rebuilt; follow it for structure and behaviour, and expect details to change.

## When to use

- `plain`: most pages. Centred by default; `align="start"` lines the title up with a toolbar and list beneath it (data pages). `density="compact"` trims the air for short pages (a title and at most one line).
- `photo`: a picture across the band (500px on a computer, 320px on a phone) under a 40% scrim, no blur, with the title centred in white. `underHeader` pulls it up under a transparent header.
- `object`: the whole object on the paper mat beside the title (above it on a phone), never cropped, with a credit line.
- `media`: the older shared media band (60% scrim, 4px blur), kept for lax art's exhibition and story pages until their band is checked. New pages use `photo` or `object`.

## Parts and behaviour

- Title in Montserrat at `--text-display-lg` (semibold, 1.2), or `--text-title-section` on a photo; breadcrumb, eyebrow, subtitle, chip, meta lines and actions are optional.
- The picture is the only client part. A picture that is missing or cannot load renders a hidden marker, never the broken-image icon, and the band becomes the plain title through CSS.
- On a picture, controls inherit the band's colour; give kit buttons `TITLE_ACTION_CLASS` so they read on every look.

## Do and don't

- Do give an object a real `alt`; leave it empty only for a photo that is mood behind a title.
- Do set `priority` when the band is the page's largest first-screen element, and pass the picture's dominant `color` for the photo look.
- Don't add a look as a branch in the component: a new look is a new entry in `TITLE_LOOKS`.

## States in the preview

- plain (centred, with breadcrumb, eyebrow, subtitle and chip)
- plain, align="start", density="compact"
- photo (with meta line and credit)
- object (on the paper mat, with credit)
- media (older band, kept for lax art's exhibition and story pages)
- Light and dark: the preview's switch. Client density only: these patterns are public-product parts.
- 375px: the same markup; the layout changes with the screen width, as on the live sites.

Not shown: The fallback when a picture fails to load happens in the browser, so it is described rather than shown; it looks like the plain title.

## Static rendition

Not live: these parts import Next.js (`next/link`, `next/image`, `next/navigation`) and the app's theme, so they are not in the classic-script bundle. The preview is the real component's markup, rendered on the server with React 19 and small stand-ins for those Next.js modules (a plain link, a plain image, a fixed path), and styled with CSS compiled from lax art's stylesheet: lax art has no accent, so the pattern shows in the family's neutral form. On other products the product accent replaces ink where the pattern uses `--color-product-accent`. Demo content is neutral: example.com links, demo names and simple geometric pictures.

## Source

- `packages/marketing-ui/src/marketing-page-title.tsx`
- `packages/marketing-ui/src/page-title/title-look.ts`
- `packages/marketing-ui/src/page-title/title-picture.tsx`

## Props (from the types)

```ts
export type MarketingPageTitleProps = MarketingPageTitleContent &
  (
    | {
        variant?: "plain";
        /** `start` lines the title up with a toolbar and list beneath it (data pages). */
        align?: TitleAlign;
      }
    /**
     * The shared media band: a 60% scrim with a 4px blur. Kept for lax.art's exhibition and story
     * pages until their band is checked against Figma; it shows the hatched frame if the picture
     * cannot load. New pages use `photo` or `object`.
     */
    | {
        variant: "media";
        image: { src: string; alt: string };
        priority?: boolean;
      }
    /**
     * A picture across the band (500px on a computer, 320px on a phone) under a 40% scrim, no
     * blur, with the title centred in white. Falls back to the plain title when the picture is
     * missing or cannot load.
     */
    | ({
        variant: "photo";
        image: TitleImageSource & {
          /** The picture's dominant colour, shown while it loads. */
          color?: string;
        };
        /** The app's hero signal: registered while the picture is on screen, so the header can sit over it. */
        heroSignal?: ReactNode;
        /** Pull the band up under the fixed header (when the app's header is transparent over it). */
        underHeader?: boolean;
      } & PictureLook)
    /**
     * The whole object on the paper mat beside the title (above it on a phone), never cropped,
     * with a credit line. Falls back to the plain title when the picture is missing or cannot load.
     */
    | ({
        variant: "object";
        image: TitleImageSource;
      } & PictureLook)
  );

/**
 * The classes of each page-title look, in one table so a new look is a new entry, not another
 * branch in the component. Every class is written out in full so the Tailwind scanner finds it.
 *
 * `photo` and `object` describe a title with a live picture. When the picture cannot load, the
 * picture island renders a `[data-title-picture-failed]` marker instead of the picture, and the
 * `has-[...]` / `group-has-[...]` classes below turn the band into the plain title: no scrim, no
 * white type, plain height. A title with no picture never gets these looks (it renders `plain`).
 */
export type TitleLookName = "plain" | "photo" | "object";

export type TitleLookStyles = {
  /** The band itself. */
  root: string;
  /** The column that holds the text (and, for `object`, the picture beside it). */
  content: string;
  breadcrumb: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  meta: string;
  actions: string;
};
```
