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
  320: 1006.5,
  375: 1055.25,
  414: 1054,
  500: 1161.5,
  600: 1286.5,
  767: 1495.25,
  768: 1225.3125,
  900: 1335.328125,
  1024: 1398.640625,
  1279: 1611.140625,
  1280: 766.5,
  1300: 772.75,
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
 * line through the measured heights (see FOR_YOU_MEASURED_HEIGHTS): the phone range holds about
 * 1055px from 375px to 414px (0.89px per px of width below that, down to 1006px at 320px) and then
 * grows 1.25px per px, the three-column range grows 0.755px per px, and the four-column range
 * grows 0.3125px per px up to the 1440px shell, where it stops at 817px.
 */
export const FOR_YOU_RESERVED_HEIGHT =
  "min-h-[max(min(1055px,calc(89vw+721px)),calc(125vw+536px))] md:min-h-[calc(75.5vw+645px)] xl:min-h-[min(817px,calc(31.25vw+366.5px))]";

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
