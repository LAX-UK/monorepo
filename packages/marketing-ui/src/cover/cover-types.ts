import type { SaleCloseSpec } from "@auction/domain";
import type { CoverScrimSetting, UnitPoint, UnitRect } from "@auction/types";
import type { ElementType, ReactNode } from "react";

/** The colour of the type: "light" is white type on a dark scrim, "dark" is ink type on paper. */
export type CoverTone = "light" | "dark";
export type CoverSide = "left" | "right";

/** One art-directed picture: where the subject sits, what must stay in frame, how far to zoom. */
export type CoverPhotoSlot = {
  src: string;
  width: number;
  height: number;
  blurDataURL?: string;
  focal: UnitPoint;
  keep?: UnitRect;
  /** 1 shows the whole picture; up to 2.5 shows a detail. */
  zoom: number;
};

/** A cover photograph: the default slot always, a wide and a phone slot when staff made them. */
export type CoverPhotoMedia = {
  kind: "photo";
  alt: string;
  side: CoverSide;
  slots: { default: CoverPhotoSlot; wide?: CoverPhotoSlot; phone?: CoverPhotoSlot };
  /** The measured scrim per text-bearing hero size; a photo without one is not used. */
  scrim: { desktop?: CoverScrimSetting | null; wide?: CoverScrimSetting | null };
  /** The picture's dominant colour, shown while it loads. */
  colour: string;
};

/** The lead work, whole, on a flat field of its own deepest colour (white type passes 13:1). */
export type CoverPlateMedia = {
  kind: "plate";
  alt: string;
  side: CoverSide;
  src: string;
  width: number;
  height: number;
  blurDataURL?: string;
  /** Resized files of the picture and the sizes they are shown at, so a small plate is not served the original. */
  srcSet?: string;
  sizes?: string;
  field: string;
  /** Type colour on the field: light on a deep field, dark on a pale one. */
  tone: CoverTone;
  /**
   * A deep field for the dark theme, for a plate whose `field` is pale (tone "dark"). In the dark
   * theme the field and the type switch to it, so the plate is never the brightest thing on the
   * page. White type must reach AA on it; the light theme is unchanged.
   */
  fieldDark?: string;
};

/** Sources in order of preference. When one fails to load, the next is used; none left, type. */
export type CoverMedia = CoverPhotoMedia | CoverPlateMedia;

export type CoverAction = { label: string; href: string };

/** "Lot 4 · Estuary, Evening (detail) · current bid £7,000"; a link when the lot has a page. */
export type CoverCredit = { text: string; href?: string };

/**
 * A time that counts down in the final hour. `template` holds `{time}` where the clock goes
 * ("Lots close from 21:00 GMT · {time} left"); the page shows the static `time` until it wakes up.
 */
export type CoverTimeTick =
  | { endsAt: string; template: string }
  /** A sale's close: the line is worded and kept current by the domain close-line rule. */
  | { close: SaleCloseSpec };

/** An email field before the primary action, which becomes its submit button. */
export type CoverAlert = {
  /** Where the form posts the address (field name `email`). */
  action: string;
  /** The field's accessible name and placeholder, such as "Your email address". */
  fieldLabel: string;
};

/** A film shown in the cover's place when the person presses "Play film". */
export type CoverFilm = {
  /** The embed address, already set to start muted with captions on. Nothing loads until pressed. */
  src: string;
  /** Names the player for screen readers. */
  title: string;
};

/** One row of the season list: "Consign by" / "Fri 4 Dec". */
export type CoverSeasonRow = { label: string; value: string };

export type CoverSlide = {
  id: string;
  /** Status, such as "Live now". Neutral: one badge style, never an accent. */
  badge?: string;
  /** The badge names something happening now: it carries the pulsing live dot. */
  badgeLive?: boolean;
  /** The time that goes with the status, already worded by the product's time rule. */
  time?: string;
  /** Set in the final hour: the time line then updates every second. */
  timeTick?: CoverTimeTick;
  title: string;
  /** One sentence. Never two. */
  fact?: string;
  primary: CoverAction;
  /** Puts an email field before the primary action, which then submits it (between seasons). */
  alert?: CoverAlert;
  link?: CoverAction;
  /** The season ahead, shown on a type cover only: ruled rows under the line of fact. */
  seasons?: readonly CoverSeasonRow[];
  /** Where the person stands, such as "You're approved to bid in this sale". */
  status?: { text: string; icon: "check" | "clock" | "info" };
  /** A sale set to video: the cover stays as its poster and the film plays only when pressed. */
  film?: CoverFilm;
  credit?: CoverCredit;
  /**
   * Below 768px the type comes before the picture, in the markup as well as on screen, so the
   * reading and tab order match what is seen. Wider screens look the same; the markup order
   * applies at every width.
   */
  textFirstOnPhone?: boolean;
  media: readonly CoverMedia[];
};

/** A `srcset` for a picture address and its own width; empty when it cannot be resized. */
export type CoverSrcSetFor = (src: string, intrinsicWidth: number) => string;

export type MarketingCoverProps = {
  /** One to three slides. More than one adds previous and next; nothing rotates by itself. */
  slides: readonly CoverSlide[];
  /** Names the region for screen readers, for example "Featured sales". */
  label: string;
  /** The app's link component (e.g. `next/link`). */
  Link?: ElementType;
  /** The first slide's picture is the page's largest element: load it eagerly. */
  priority?: boolean;
  /**
   * The resized files of a cover photograph, as a `srcset` for an address and the picture's own
   * width (see `nextImageSrcSet`). Without it each picture is served as the one file staff
   * uploaded, however small the screen. If a resized file is refused the original is used.
   */
  srcSetFor?: CoverSrcSetFor | undefined;
  /** Called once per picture, with its address, when resized files were refused and the original took over. */
  onSrcSetFallback?: ((src: string) => void) | undefined;
  /**
   * Set by a page whose header turns transparent over the cover. When the lead slide is a
   * photograph, the whole cover starts under the header (pulled up by `--header-height`, with a
   * dark band so the header's light type stays readable) and renders this node once, which tells
   * the header to go transparent. It is decided from the lead slide alone, so the page never
   * moves when the slides change; a plate or type-only slide in that cover draws within the same
   * layout, under the same band. A cover that leads with a plate or type sits below the header.
   */
  headerSignal?: ReactNode;
  className?: string;
};
