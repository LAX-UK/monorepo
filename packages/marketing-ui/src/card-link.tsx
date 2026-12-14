import { cn } from "@auction/ui/lib/utils";
import NextLink from "next/link";
import type { ComponentPropsWithoutRef, ComponentType, ReactNode } from "react";

/**
 * A click anywhere on a card opens it: the card's title link is stretched over the card by an
 * invisible `::after` layer, so the card has exactly one real link. Cmd-click, middle-click and
 * "Copy link" work anywhere on it, a keyboard stops on it once, and a screen reader names it by
 * the title. Card text cannot be selected by dragging; lot pages keep theirs selectable.
 *
 * To adopt it (MarketingWorkCard, the Bid lot card, department, artist and press cards, the Art
 * Hub spotlight), without changing this file (a card with its own link component, such as the
 * lot card's view-transition link, passes it as `Link`):
 *   1. Put `CARD_LINK_CARD` on the card element, beside `MARKETING_CARD_LIFT` for the hover.
 *      Nothing between the card and the link may be positioned, or the layer fills that instead.
 *   2. Make the card's title a `CardLink`. Its text is the link's name, so images inside the
 *      card are `alt=""` and a picture link beside it is removed, not hidden.
 *   3. Wrap each control with its own job (a heart, quick look, Remind me) in `CardLinkRaised`.
 *   4. An action that goes where the card goes is drawn as a `CardLinkCue`, not a second link;
 *      one that goes elsewhere stays a real link inside `CardLinkRaised`.
 * Hover (`MARKETING_CARD_LIFT`, `MARKETING_CARD_MEDIA_HOVER`) is the kit's, so it only applies
 * where a mouse can hover. Keyboard focus draws the ring around the whole card.
 */

/**
 * The card element: the box the link layer fills, and the focus ring around all of it while the
 * link has keyboard focus. Controls raised above the layer keep their own ring.
 */
export const CARD_LINK_CARD = cn(
  "relative",
  // The link's own outline goes only where the card draws the ring instead, so a browser
  // without `:has()` keeps the link's.
  "supports-[selector(:has(*))]:[&_[data-card-link]:focus-visible]:outline-none",
  "has-[[data-card-link]:focus-visible]:outline has-[[data-card-link]:focus-visible]:outline-2",
  "has-[[data-card-link]:focus-visible]:outline-offset-2 has-[[data-card-link]:focus-visible]:outline-ring",
);

type NextLinkProps = ComponentPropsWithoutRef<typeof NextLink>;

export type CardLinkProps<Extra extends object = object> = Omit<NextLinkProps, "children"> &
  Extra & {
    /** The card's title. */
    children: ReactNode;
    /**
     * The app's link component, for a card that needs its own (a view-transition link). It takes
     * the link's props plus `Extra`, which `CardLink` passes through from its own props (the lot
     * the link names, say), so the card needs no adapter that is rebuilt on every render.
     */
    Link?: ComponentType<NextLinkProps & Extra>;
  };

/** The card's one real link: the title, with its layer stretched over the nearest `CARD_LINK_CARD`. */
export function CardLink<Extra extends object = object>({
  Link,
  className,
  children,
  ...link
}: CardLinkProps<Extra>) {
  const Component = (Link ?? NextLink) as ComponentType<NextLinkProps & Extra>;
  return (
    <Component
      className={cn(
        "lax-card-title rounded-sm underline-offset-4",
        "after:absolute after:inset-0 after:content-['']",
        className,
      )}
      {...(link as unknown as NextLinkProps & Extra)}
      data-card-link=""
    >
      {children}
    </Component>
  );
}

type CardLinkRaisedProps = {
  className?: string;
  "data-testid"?: string;
  children: ReactNode;
};

/**
 * A control with its own job, raised above the link layer. Its buttons and links are at least
 * 44×44px; keep 8px clear around it.
 */
export function CardLinkRaised({
  className,
  "data-testid": testId,
  children,
}: CardLinkRaisedProps) {
  return (
    <div
      data-testid={testId}
      className={cn(
        "relative z-10 [&_:is(a,button)]:min-h-11 [&_:is(a,button)]:min-w-11",
        className,
      )}
    >
      {children}
    </div>
  );
}

type CardLinkCueProps = {
  /** The look of the action, e.g. `buttonVariants({ variant: "primary" })`. */
  className?: string;
  children: ReactNode;
};

/**
 * An action that goes where the card goes ("Preview", "View sale"): drawn as the button it would
 * be, but part of the card link and hidden from assistive technology, so there is no second link.
 * It takes no pointer events: a button look is positioned (`relative`) and would otherwise paint
 * above the link layer and swallow the click.
 */
export function CardLinkCue({ className, children }: CardLinkCueProps) {
  return (
    <span aria-hidden className={cn(className, "pointer-events-none")}>
      {children}
    </span>
  );
}
