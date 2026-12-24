import { MARKETING_PAGE_SHELL } from "@/lib/marketing/chrome";
import { cn } from "@auction/ui/lib/utils";
import type { ReactNode } from "react";

/**
 * The shared space under a picture title band, only when the title just before this wrapper is a
 * photo or object band whose picture has not failed (a plain title carries its own air, and a
 * failed picture turns the band into the plain title). These are the values of
 * `AFTER_PICTURE_TITLE` (marketing-ui), written out with the variant so Tailwind finds them;
 * `info-page.test` pins them together.
 */
const AFTER_COVER_BAND =
  "[header:is([data-variant=photo],[data-variant=object]):not(:has([data-title-picture-failed]))~&]:pt-8 md:[header:is([data-variant=photo],[data-variant=object]):not(:has([data-title-picture-failed]))~&]:pt-10";

type Props = {
  /** The page's title (`InfoPageTitle`), full width. */
  title: ReactNode;
  /** The page's sections, in the page's own gutters, one rhythm apart. */
  children: ReactNode;
  className?: string;
};

/**
 * Bid's information pages (About, How to buy, Contact, Press, FAQ, Private sales): a title, then
 * sections in the page gutters, with no side rail. The rail and its "Last updated" belong to the
 * legal documents. The top padding is the fixed header's, so a photo cover can start under it.
 */
export function InfoPage({ title, children, className }: Props) {
  return (
    <div className="bg-page-bg pt-[var(--header-height)] dark:bg-background">
      {title}
      <div
        className={cn(
          MARKETING_PAGE_SHELL,
          "flex flex-col gap-12 pb-12 lg:gap-16 lg:pb-20",
          AFTER_COVER_BAND,
          className,
        )}
      >
        {children}
      </div>
    </div>
  );
}
