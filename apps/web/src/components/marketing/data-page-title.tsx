import {
  MARKETING_HUB_BREADCRUMB_CLASS,
  MarketingBreadcrumb,
  type MarketingBreadcrumbItem,
} from "@/components/marketing/marketing-breadcrumb";
import { PlainTitle } from "@auction/marketing-ui/page-title/plain-title";
import type { ReactNode } from "react";

type DataPageTitleProps = {
  title: string;
  /** The trail above the title, ending at the current page (e.g. Home / Results). */
  trail?: readonly MarketingBreadcrumbItem[];
  subtitle?: string;
  /** One line of facts under the subtitle (e.g. a result count). */
  meta?: string | null;
  /** A quiet line or controls under the text. */
  actions?: ReactNode;
};

/**
 * The title of a data page (auctions, results, artists, search): the shared plain title (the picture-free part of `MarketingPageTitle`, so no picture code ships),
 * lined up with the toolbar and list beneath it.
 */
export function DataPageTitle({ title, trail, subtitle, meta, actions }: DataPageTitleProps) {
  return (
    <PlainTitle
      align="start"
      density="compact"
      content={{
        title,
        ...(trail && trail.length > 0
          ? {
              breadcrumb: (
                <MarketingBreadcrumb items={trail} className={MARKETING_HUB_BREADCRUMB_CLASS} />
              ),
            }
          : {}),
        ...(subtitle ? { subtitle } : {}),
        ...(meta ? { meta: [meta] } : {}),
        ...(actions ? { actions } : {}),
      }}
    />
  );
}
