import { MARKETING_PAGE_SHELL } from "@/lib/marketing/chrome";
import { AFTER_LIVE_PICTURE_TITLE } from "@auction/marketing-ui/page-title/title-look";
import { cn } from "@auction/ui/lib/utils";
import type { ReactNode } from "react";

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
          AFTER_LIVE_PICTURE_TITLE,
          className,
        )}
      >
        {children}
      </div>
    </div>
  );
}
