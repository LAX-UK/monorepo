import { MARKETING_PAGE_SHELL } from "@auction/branding";

/**
 * The classes of each page-title look, in one table so a new look is a new entry, not another
 * branch in the component. Every class is written out in full so the Tailwind scanner finds it.
 *
 * `media` is the band over a picture under a 60% scrim and 4px blur; it keeps the hatched frame
 * if the picture cannot load, so it has no failed-picture classes.
 *
 * `photo` and `object` describe a title with a live picture. When the picture cannot load, the
 * picture island renders a `[data-title-picture-failed]` marker instead of the picture, and the
 * `has-[...]` / `group-has-[...]` classes below turn the band into the plain title: no scrim, no
 * white type, plain height. A title with no picture never gets these looks (it renders `plain`).
 */
export type TitleLookName = "plain" | "photo" | "object" | "media";

export type TitleLookStyles = {
  /** The band itself. */
  root: string;
  /**
   * The column that holds the text (and, for `object`, the picture beside it). Absent for `media`,
   * whose text sits straight in the band.
   */
  content?: string;
  breadcrumb: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  meta: string;
  actions: string;
};

const TITLE_BASE =
  "max-w-[800px] text-balance font-headline text-[length:var(--text-display-lg)] font-semibold text-on-surface";
const PLAIN_TITLE = `${TITLE_BASE} leading-[1.2]`;
const OBJECT_TITLE = `${TITLE_BASE} leading-[1.15]`;

export const PLAIN_DENSITY = {
  standard: "min-h-[240px] lg:min-h-[300px] py-8",
  compact: "pt-10 pb-6 lg:pt-14 lg:pb-8",
} as const;

export const TITLE_LOOKS: Record<TitleLookName, TitleLookStyles> = {
  plain: {
    root: "relative isolate flex flex-col justify-center overflow-hidden",
    content: "flex w-full flex-col gap-6 sm:gap-8",
    breadcrumb: "font-body text-xs leading-5 text-on-surface-variant",
    eyebrow: "max-w-[570px] font-label text-sm leading-5 text-on-surface-variant",
    title: PLAIN_TITLE,
    subtitle: "max-w-[600px] font-body text-base leading-6 text-on-surface sm:text-xl sm:leading-7",
    meta: "flex max-w-[600px] flex-col gap-1 font-body text-sm leading-6 sm:text-base",
    actions: "flex flex-wrap gap-3",
  },
  photo: {
    root: "relative isolate flex items-center overflow-hidden bg-[var(--title-picture-bg,var(--color-brand-obsidian,#000))] text-[color:var(--color-hero-foreground,#fff)] min-h-[20rem] md:min-h-[31.25rem] has-[[data-title-picture-failed]]:min-h-[240px] has-[[data-title-picture-failed]]:bg-transparent has-[[data-title-picture-failed]]:text-on-surface lg:has-[[data-title-picture-failed]]:min-h-[300px]",
    content: `${MARKETING_PAGE_SHELL} flex flex-col items-center gap-4 py-16 text-center group-has-[[data-title-picture-failed]]/title:gap-6 sm:group-has-[[data-title-picture-failed]]/title:gap-8 group-has-[[data-title-picture-failed]]/title:py-8`,
    // A local 30% black behind the trail alone (the band keeps its 40% scrim): white on a pale
    // photograph is near 2.9:1 under the scrim, and about 5:1 with this behind the words.
    breadcrumb:
      "w-fit rounded-full bg-black/30 px-3 py-0.5 font-body text-xs leading-5 text-[color:var(--color-hero-foreground,#fff)] group-has-[[data-title-picture-failed]]/title:bg-transparent group-has-[[data-title-picture-failed]]/title:p-0 group-has-[[data-title-picture-failed]]/title:text-on-surface-variant",
    eyebrow:
      "max-w-[570px] font-label text-sm leading-5 group-has-[[data-title-picture-failed]]/title:text-on-surface-variant",
    title:
      "max-w-[800px] text-balance font-headline text-[length:var(--text-title-section)] font-medium leading-tight group-has-[[data-title-picture-failed]]/title:text-[length:var(--text-display-lg)] group-has-[[data-title-picture-failed]]/title:font-semibold group-has-[[data-title-picture-failed]]/title:leading-[1.2]",
    subtitle:
      "max-w-xl font-body text-sm leading-6 md:text-base group-has-[[data-title-picture-failed]]/title:max-w-[600px] group-has-[[data-title-picture-failed]]/title:text-base sm:group-has-[[data-title-picture-failed]]/title:text-xl sm:group-has-[[data-title-picture-failed]]/title:leading-7",
    meta: "flex max-w-[600px] flex-col gap-1 font-body text-sm leading-6 sm:text-base",
    actions: "flex flex-wrap justify-center gap-3 pt-2",
  },
  object: {
    root: "relative isolate overflow-hidden bg-[var(--lax-paper,#f6f4ee)] pt-6 pb-8 text-on-surface md:py-14 has-[[data-title-picture-failed]]:flex has-[[data-title-picture-failed]]:min-h-[240px] has-[[data-title-picture-failed]]:flex-col has-[[data-title-picture-failed]]:justify-center has-[[data-title-picture-failed]]:bg-transparent has-[[data-title-picture-failed]]:py-8 lg:has-[[data-title-picture-failed]]:min-h-[300px]",
    content: `${MARKETING_PAGE_SHELL} grid items-center gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,440px)] md:gap-14 group-has-[[data-title-picture-failed]]/title:md:grid-cols-1 group-has-[[data-title-picture-failed]]/title:text-center`,
    breadcrumb: "font-body text-xs leading-5 text-on-surface-variant",
    eyebrow: "max-w-[570px] font-label text-sm leading-5 text-on-surface-variant",
    title: OBJECT_TITLE,
    subtitle: "max-w-[600px] font-body text-base leading-6 text-on-surface-variant",
    meta: "flex max-w-[600px] flex-col gap-1 font-body text-sm leading-6 text-on-surface-variant",
    actions: "flex flex-wrap gap-3 pt-2",
  },
  // Figma "Page titel" (875:19061). The on-media text reads a CSS variable with a fallback so
  // products without the token still get white type. The text sits straight in the band, so the
  // actions wrapper is `contents` and its children are the band's own flex items.
  media: {
    root: "relative isolate flex min-h-[400px] flex-col items-center justify-center gap-6 overflow-hidden px-4 py-8 text-center text-[color:var(--color-hero-foreground,#fff)] sm:gap-8 lg:min-h-[500px]",
    breadcrumb: "font-body text-xs leading-5",
    eyebrow: "max-w-[570px] font-label text-sm leading-5",
    title:
      "max-w-[800px] text-balance font-headline text-[length:var(--text-display-lg)] font-semibold leading-[1.2]",
    subtitle: "max-w-[600px] font-body text-base leading-6 sm:text-xl sm:leading-7",
    meta: "flex max-w-[600px] flex-col gap-1 font-body text-sm leading-6 sm:text-base",
    actions: "contents",
  },
};

/** Alignment of the text column in each look. `photo` is always centred. */
export const TITLE_ALIGN = {
  center: "items-center text-center",
  start: "items-start text-start",
} as const;

export type TitleAlign = keyof typeof TITLE_ALIGN;

/** Pulls a hero up under the fixed header; dropped with the picture, so the plain title is not. */
export const UNDER_HEADER =
  "-mt-[calc(var(--header-height)+env(safe-area-inset-top,0px))] pt-[calc(var(--header-height)+env(safe-area-inset-top,0px)+2rem)] has-[[data-title-picture-failed]]:mt-0 has-[[data-title-picture-failed]]:pt-0";

/**
 * The space between a photo, object or media title band and the content under it: 32px on a
 * phone, 40px from md. One rule for every page that puts content right under a picture band.
 */
export const AFTER_PICTURE_TITLE = "pt-8 md:pt-10";

/**
 * `AFTER_PICTURE_TITLE`, but only while the title band just before the element is a photo or
 * object band whose picture has not failed. Written out in full so Tailwind finds it; the
 * values must stay equal to `AFTER_PICTURE_TITLE`.
 */
export const AFTER_LIVE_PICTURE_TITLE =
  "[header:is([data-variant=photo],[data-variant=object]):not(:has([data-title-picture-failed]))~&]:pt-8 md:[header:is([data-variant=photo],[data-variant=object]):not(:has([data-title-picture-failed]))~&]:pt-10";

/** What a page knows about its title: it shows a picture, has none, or the picture failed to load. */
export type TitleCoverState = "picture" | "none" | "failed";

/**
 * The classes for the content under a page title, one rule for every page.
 *
 * - `picture`: the shared space, kept by CSS only while the picture is live. A failed picture is
 *   only known in the browser, where the band turns into the plain title and the space drops
 *   away, so the failed look is the no-picture look with no per-page code.
 * - `failed`: no space. The plain title the band falls back to carries its own air, so this is
 *   what the CSS of a `picture` page does in the browser, and what Bid's info pages always had.
 * - `none`: the page has no picture at all. `noPicture` is that page's established look for it
 *   (none by default), kept as it was.
 */
export function afterTitleSpace(state: TitleCoverState, noPicture = ""): string {
  if (state === "picture") return AFTER_LIVE_PICTURE_TITLE;
  return state === "none" ? noPicture : "";
}

/** The picture frames: the photo fills the band, the object sits whole on the mat. */
export const PHOTO_FRAME = "absolute inset-0 -z-10";
export const MEDIA_FRAME = "absolute inset-0 -z-20 size-full";
export const MEDIA_SCRIM =
  "absolute inset-0 -z-10 backdrop-blur-[4px] bg-[var(--color-scrim-page-title,rgb(0_0_0/0.6))]";
export const PHOTO_SCRIM = "absolute inset-0 bg-[var(--color-scrim-hero-mid,rgb(0_0_0/0.4))]";
export const OBJECT_FRAME =
  "relative h-[300px] w-full md:h-[440px] [&_img]:drop-shadow-[0_18px_24px_rgb(0_0_0/0.12)]";

/** The object look's text column: at the start beside the picture, centred once the picture is gone. */
export const OBJECT_TEXT =
  "flex max-w-[560px] flex-col items-start gap-3.5 text-start group-has-[[data-title-picture-failed]]/title:max-w-none group-has-[[data-title-picture-failed]]/title:items-center group-has-[[data-title-picture-failed]]/title:text-center";

/** The object look's picture figure: above the title on a phone, gone with the picture. */
export const OBJECT_FIGURE =
  "order-first m-0 flex w-full flex-col gap-2.5 md:order-none md:justify-self-end group-has-[[data-title-picture-failed]]/title:hidden";

/** Added to a centred plain title's actions so wrapped buttons stay centred. */
export const PLAIN_ACTIONS_CENTER = "justify-center";
