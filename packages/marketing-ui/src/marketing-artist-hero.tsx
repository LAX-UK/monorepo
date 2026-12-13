import { cn } from "@auction/ui";
import type { ReactNode } from "react";
import { MarketingPageTitle } from "./marketing-page-title.js";
import { PlainTitle } from "./page-title/plain-title.js";

export type MarketingArtistHeroProps = {
  name: string;
  /** Short line above the name, e.g. "Featured artist" or "Editions by". */
  eyebrow?: ReactNode;
  /** `MarketingArtistFacts` line under the name. */
  facts?: ReactNode;
  /** Product badges, e.g. Verified. */
  badges?: ReactNode;
  /** Short introduction, usually `MarketingReadMore` around the short biography. */
  summary?: ReactNode;
  /** Follow, share and similar controls. */
  actions?: ReactNode;
  /** `MarketingArtistCrossLinks` to the artist elsewhere at LAX. */
  crossLinks?: ReactNode;
  /**
   * Portrait image filling its frame (absolutely positioned, `object-cover`). The column is
   * left out when there is no portrait, and collapses when the `<img>` inside it is removed
   * because it failed to load, so a failed portrait looks like no portrait. It must contain an
   * `<img>`.
   */
  portrait?: ReactNode;
  /** `compact` for product views of an artist (Shop editions); `default` for full profiles. */
  size?: "default" | "compact";
  /**
   * `split`: portrait beside the text (LAX Bid, LAX Shop). `band`: the centred full-bleed title
   * band from the lax.art Figma (`439:6125`), over `backdrop` with a scrim, or plain without one.
   * The band shows a text eyebrow, the name, facts, badges, actions and links; no portrait.
   */
  variant?: "split" | "band";
  /** Band only: full-bleed image behind the band. */
  backdrop?: { src: string; alt?: string; priority?: boolean } | null;
  headingId?: string;
  className?: string;
};

/**
 * The artist hero shared by LAX Bid, LAX Shop and lax.art: portrait on a mat beside the name,
 * facts, a short introduction, actions and links to the artist elsewhere at LAX.
 */
export function MarketingArtistHero({
  name,
  eyebrow,
  facts,
  badges,
  summary,
  actions,
  crossLinks,
  portrait,
  size = "default",
  variant = "split",
  backdrop,
  headingId = "artist-hero-title",
  className,
}: MarketingArtistHeroProps) {
  if (variant === "band") {
    const content = {
      title: name,
      eyebrow: typeof eyebrow === "string" ? eyebrow : null,
      actions:
        facts || badges || summary || actions || crossLinks ? (
          <div
            className="flex w-full max-w-[600px] flex-col items-center gap-6 sm:gap-8"
            data-testid="marketing-artist-hero"
          >
            {facts}
            {badges ? <div className="flex flex-wrap justify-center gap-2">{badges}</div> : null}
            {summary ? (
              <div className="max-w-prose font-body text-base leading-7">{summary}</div>
            ) : null}
            {actions ? (
              <div className="flex flex-wrap items-center justify-center gap-3">{actions}</div>
            ) : null}
            {crossLinks ? <div className="w-full max-w-sm text-left">{crossLinks}</div> : null}
          </div>
        ) : null,
    };
    return backdrop ? (
      <MarketingPageTitle
        variant="media"
        {...content}
        // The backdrop sits behind the name, so it is empty unless staff describe it.
        image={{ src: backdrop.src, alt: backdrop.alt ?? "" }}
        priority={backdrop.priority}
        className={className}
      />
    ) : (
      <PlainTitle content={content} className={className} />
    );
  }

  const compact = size === "compact";
  return (
    <section
      aria-labelledby={headingId}
      data-testid="marketing-artist-hero"
      className={cn(
        "grid gap-8 md:items-center md:gap-12 lg:gap-16",
        portrait
          ? compact
            ? "md:has-[[data-artist-portrait]_img]:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]"
            : "md:has-[[data-artist-portrait]_img]:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"
          : undefined,
        className,
      )}
    >
      {portrait ? (
        <div
          data-artist-portrait=""
          className={cn(
            "relative hidden aspect-[4/5] w-full overflow-hidden bg-surface-container-low has-[img]:block",
            compact ? "max-w-[14rem] md:max-w-[20rem]" : "max-w-[18rem] md:max-w-none",
          )}
        >
          {portrait}
        </div>
      ) : null}
      <div className="flex min-w-0 flex-col items-start gap-5 md:gap-6">
        <div className="flex flex-col gap-3">
          {eyebrow ? (
            <p className="font-body text-sm font-medium leading-5 text-on-surface-variant">
              {eyebrow}
            </p>
          ) : null}
          <h1
            id={headingId}
            className={cn(
              "text-balance font-headline font-semibold tracking-tight text-on-surface",
              compact
                ? "text-[length:clamp(2rem,4vw,3.25rem)] leading-[1.1]"
                : "text-[length:clamp(2.25rem,5vw,4.5rem)] leading-[1.05]",
            )}
          >
            {name}
          </h1>
          {facts}
        </div>
        {badges ? <div className="flex flex-wrap items-center gap-2">{badges}</div> : null}
        {summary ? (
          <div className="max-w-prose font-body text-base leading-7 text-on-surface-variant">
            {summary}
          </div>
        ) : null}
        {actions ? <div className="flex flex-wrap items-center gap-3">{actions}</div> : null}
        {crossLinks ? <div className="w-full max-w-prose">{crossLinks}</div> : null}
      </div>
    </section>
  );
}
