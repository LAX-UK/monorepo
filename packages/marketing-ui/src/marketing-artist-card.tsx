import { cn } from "@auction/ui";
import { MediaPlaceholder } from "@auction/ui/components/media-placeholder";
import { Children, type ReactNode, isValidElement } from "react";
import { CARD_LINK_CARD, CardLink, CardLinkRaised } from "./card-link.js";
import { MarketingCardMedia } from "./marketing-card-media.js";
import { MarketingCardReveal } from "./motion/index.js";

export type MarketingArtistCardProps = {
  href: string;
  name: string;
  /** h2 on the directory, h3 or h4 inside titled sections. */
  nameAs?: "h2" | "h3" | "h4";
  /** Portrait filling the frame (absolutely positioned, `object-cover`). Initials show without one. */
  portrait?: ReactNode;
  /** Plain facts line, e.g. "British · b. 1956". */
  facts?: string | null;
  /** What this product holds for the artist, e.g. "12 lots" or "3 editions". */
  caption?: ReactNode;
  /**
   * A representative work for an artist without a portrait: shown whole on the paper mat, as on
   * the work cards.
   */
  work?: ReactNode;
  /**
   * What an artist with neither portrait nor work gets. `placeholder` keeps the hatched initials
   * (lax.art); `initials` shows the initials alone on the plain surface, with no hatch (Shop);
   * `text` is a card of text only: name, facts and caption, no image area.
   */
  withoutImage?: "placeholder" | "initials" | "text";
  /** Badges over the top-left of the portrait, e.g. Featured. */
  badges?: ReactNode;
  /** Icon control over the bottom-right of the portrait, e.g. a watch heart. */
  overlayAction?: ReactNode;
  /** Control beside the name, e.g. a Follow button or a follow heart (kept off the picture). */
  action?: ReactNode;
  /**
   * `stack` (default): a wide action such as a Follow button drops under the name on phones.
   * `inline`: a small icon action stays at the right end of the name line at every width, as the
   * save heart does on the lot card's "Lot N" line.
   */
  actionPlacement?: "stack" | "inline";
  /**
   * `compact`: smaller type and spacing for rails. `menu`: the fixed 152px tile of a header menu,
   * with the name as plain link text (no heading) and one muted line under it.
   */
  density?: MarketingArtistCardDensity;
  /** Extra data attributes for the card's one link, e.g. a menu's `data-megamenu-link`. */
  linkAttributes?: Record<`data-${string}`, string>;
  className?: string;
};

export type MarketingArtistCardDensity = "default" | "compact" | "menu";

/** What each density changes: the card's width, the gap above the name, and the two text lines. */
const DENSITY_CLASSES = {
  default: {
    card: "",
    body: "pt-3 md:pt-4",
    name: "font-headline text-base leading-6 md:text-lg md:leading-7",
    facts: "text-sm leading-5",
  },
  compact: {
    card: "",
    body: "pt-2",
    name: "font-headline text-sm leading-5",
    facts: "text-sm leading-5",
  },
  menu: {
    card: "w-[152px] shrink-0",
    body: "pt-2",
    name: "font-label text-sm leading-5",
    facts: "text-xs leading-4",
  },
} as const satisfies Record<
  MarketingArtistCardDensity,
  { card: string; body: string; name: string; facts: string }
>;

export function marketingArtistInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

/** The artist's initials on the plain surface, for an artist with no portrait and no work image. */
export function MarketingArtistInitials({ name }: { name: string }) {
  return (
    <span
      className="absolute inset-0 flex items-center justify-center bg-surface-container-low font-headline text-4xl font-medium tracking-wide text-on-surface-variant"
      data-testid="marketing-artist-initials"
      aria-hidden
    >
      {marketingArtistInitials(name)}
    </span>
  );
}

/** Artist directory card shared by LAX Bid, LAX Shop and lax.art. */
export function MarketingArtistCard({
  href,
  name,
  nameAs: HeadingName = "h2",
  portrait,
  work,
  withoutImage = "placeholder",
  facts,
  caption,
  badges,
  overlayAction,
  action,
  actionPlacement = "stack",
  density = "default",
  linkAttributes,
  className,
}: MarketingArtistCardProps) {
  const classes = DENSITY_CLASSES[density];
  const Name = density === "menu" ? "div" : HeadingName;
  const textOnly = !portrait && !work && withoutImage === "text";
  return (
    <article
      className={cn(
        "lax-card group flex min-w-0 flex-col",
        CARD_LINK_CARD,
        classes.card,
        textOnly ? "h-auto" : "h-full",
        textOnly && "rounded-xl border border-border-hairline p-4",
        className,
      )}
      data-testid="marketing-artist-card"
    >
      {portrait || work || withoutImage !== "text" ? (
        <MarketingCardMedia
          className={cn(
            "aspect-[4/5]",
            work && !portrait ? "marketing-work-mat" : "bg-surface-container-low",
          )}
        >
          {/* The card's link names it; the picture's alt would read the name a second time. */}
          <div aria-hidden className={cn("absolute inset-0 block", work && !portrait && "p-[7%]")}>
            {portrait ??
              (work ? (
                <span className="relative block size-full [&_img]:!object-contain">{work}</span>
              ) : withoutImage === "initials" ? (
                <MarketingArtistInitials name={name} />
              ) : (
                <MediaPlaceholder fill monogram={marketingArtistInitials(name)} />
              ))}
          </div>
          {badges ? (
            <div className="pointer-events-none absolute left-2 top-2 z-[1] flex flex-wrap gap-1">
              {badges}
            </div>
          ) : null}
          {overlayAction ? (
            <CardLinkRaised className="absolute bottom-2 right-2">{overlayAction}</CardLinkRaised>
          ) : null}
        </MarketingCardMedia>
      ) : null}
      <div className={cn("flex min-w-0 flex-1 flex-col", !textOnly && classes.body)}>
        <div
          className={cn(
            "flex items-start justify-between",
            actionPlacement === "inline" ? "gap-3" : "flex-col gap-2 sm:flex-row sm:gap-3",
          )}
        >
          <div className="flex min-w-0 flex-col gap-0.5">
            <Name className={cn("line-clamp-2 font-medium text-on-surface", classes.name)}>
              <CardLink href={href} {...linkAttributes}>
                {name}
              </CardLink>
            </Name>
            {facts ? (
              <p className={cn("line-clamp-1 font-body text-on-surface-variant", classes.facts)}>
                {facts}
              </p>
            ) : null}
          </div>
          {action ? <CardLinkRaised className="shrink-0">{action}</CardLinkRaised> : null}
        </div>
        {caption ? (
          <p className="mt-auto pt-2 font-body text-sm font-medium leading-5 text-on-surface">
            {caption}
          </p>
        ) : null}
      </div>
    </article>
  );
}

export const MARKETING_ARTIST_GRID_CLASS =
  "grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 lg:gap-x-6 2xl:grid-cols-4";

export type MarketingArtistGridProps = {
  children: ReactNode;
  "aria-label"?: string;
  className?: string;
};

/** Directory grid: two columns on phones, three beside the filter rail, four on wide screens. */
export function MarketingArtistGrid({
  children,
  "aria-label": ariaLabel,
  className,
}: MarketingArtistGridProps) {
  return (
    <ul
      className={cn(MARKETING_ARTIST_GRID_CLASS, className)}
      aria-label={ariaLabel}
      data-testid="marketing-artist-grid"
    >
      {Children.toArray(children).map((child, index) => (
        <li
          key={isValidElement(child) && child.key != null ? child.key : index}
          className="min-w-0"
        >
          <MarketingCardReveal index={index}>{child}</MarketingCardReveal>
        </li>
      ))}
    </ul>
  );
}
