import { MARKETING_PAGE_SHELL } from "@auction/branding";
import { cn } from "@auction/ui";
import { TextLink } from "@auction/ui/lax/text-link";
import NextLink from "next/link";
import type { ComponentType, ReactNode } from "react";
import { MarketingSectionHeader } from "./marketing-section-header.js";

/** The words every product uses for this row (spec F4: same words for the same action). */
export const FOR_YOU_CHANGE_INTERESTS_LABEL = "Change interests";

export function forYouHeading(department: string): string {
  return `From ${department}`;
}

export function forYouSubtitle(department: string): string {
  return `Because you chose ${department}`;
}

/**
 * What the filled row measured (its `getBoundingClientRect().height`, in px) on a production build
 * with four lots, at each viewport width. The reserved height below is fitted to these, so the
 * page below does not jump when the row fills in. Re-measure and update both together.
 */
export const FOR_YOU_MEASURED_HEIGHTS: Readonly<Record<number, number>> = {
  320: 1061,
  375: 1103.75,
  414: 1112.5,
  500: 1151.5,
  600: 1276.5,
  767: 1441.25,
  768: 1247.3125,
  900: 1333.3125,
  1024: 1352.625,
  1279: 1565.125,
  1280: 788.5,
  1300: 794.75,
  1350: 788.375,
  1400: 804,
  1440: 816.5,
  1920: 816.5,
};

/**
 * Room kept for the row while its lots load, so the page below barely moves when it fills in. Used
 * only for a browser that is known to show the row; everyone else keeps no space.
 *
 * The row's height follows the width of the screen, because the lot cards scale with it, and the
 * grid changes shape at two widths: two columns up to 767px, three columns from `md` (768px), four
 * from `xl` (1280px). One number per breakpoint cannot hold across a range, so each range is a
 * line through the measured heights (see FOR_YOU_MEASURED_HEIGHTS): the phone range grows 0.78px
 * per px of width from 1061px at 320px to a 1112px plateau (reached near 386px), then 1.09px per px
 * from about 464px; the three-column range grows 0.6px per px, and the four-column range grows
 * 0.3125px per px up to the 1440px shell, where it stops at 817px. Below 375px the "Change
 * interests" link stacks under the heading, which adds one line to the row at 320px.
 */
export const FOR_YOU_RESERVED_HEIGHT =
  "min-h-[max(min(1112px,calc(77.7vw+812px)),calc(108.5vw+609px))] md:min-h-[calc(60vw+786.5px)] xl:min-h-[min(817px,calc(31.25vw+375px))]";

export type MarketingForYouRowProps = {
  /** Names the row; the heading's id is `${id}-heading`. */
  id?: string;
  /** The department the lots come from ("Paintings"). */
  department: string;
  /** Where interests are edited. */
  changeInterestsHref: string;
  /** The product's own link component; defaults to `next/link`. */
  Link?: ComponentType<{ href: string; className?: string; children?: ReactNode }>;
  /** The lots, as the product's own standard lot cards. */
  children: ReactNode;
  className?: string;
};

/**
 * "For you": one titled row of a signed-in buyer's chosen department. Presentation only; the
 * product supplies the department, the link to its interests page and the lot cards (spec H11, F3).
 */
export function MarketingForYouRow({
  id = "for-you",
  department,
  changeInterestsHref,
  Link = NextLink,
  children,
  className,
}: MarketingForYouRowProps) {
  const headingId = `${id}-heading`;
  return (
    <section aria-labelledby={headingId} className={cn("pt-16 md:pt-24", className)}>
      <div className={MARKETING_PAGE_SHELL}>
        <MarketingSectionHeader
          heading={
            <h2
              id={headingId}
              className="font-headline font-medium tracking-[-0.01em] text-on-surface text-2xl leading-[30px] md:text-[40px] md:leading-[48px]"
            >
              {forYouHeading(department)}
            </h2>
          }
          subtitle={forYouSubtitle(department)}
          stackActionOnNarrow
          subtitleClassName="text-base leading-6 md:text-lg"
          action={
            <TextLink Link={Link} chevron href={changeInterestsHref}>
              <span>{FOR_YOU_CHANGE_INTERESTS_LABEL}</span>
              <span className="sr-only"> for {department}</span>
            </TextLink>
          }
        />
        <div className="mt-5 md:mt-8">{children}</div>
      </div>
    </section>
  );
}
