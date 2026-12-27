import type { FaqItem } from "@/components/marketing/faq/faq-data";
import { SellClosingCta } from "@/components/marketing/sell/sell-closing-cta";
import { SellFaq } from "@/components/marketing/sell/sell-faq";
import { SellFees } from "@/components/marketing/sell/sell-fees";
import { SellPeople } from "@/components/marketing/sell/sell-people";
import { SellSteps } from "@/components/marketing/sell/sell-steps";
import { MARKETING_PAGE_SHELL } from "@/lib/marketing/chrome";
import type { sellContactHref } from "@/lib/marketing/sell-intake";
import type { CoverTitleView } from "@/lib/sell-pages/sell-cover";
import { cn } from "@auction/ui/lib/utils";
import type { ReactNode } from "react";

type Props = {
  /** The promise: the page title on its cover, with the main action. */
  title: ReactNode;
  cover: CoverTitleView;
  /** What we sell (on /sell) or what to prepare (on a department page). */
  what: ReactNode;
  /** Recently sold, and on sale now on a department page; hidden rows leave nothing here. */
  proof: ReactNode;
  faqItems: readonly FaqItem[];
  /** Analytics source of the closing "Start a submission" link. */
  closingSource: string;
  categorySlug?: string | undefined;
  contactType?: Parameters<typeof sellContactHref>[0] | undefined;
  /** A line under the closing buttons. */
  closingFootnote?: ReactNode;
};

/**
 * The one order of every selling page, explain first and prove after: the promise, how it works,
 * what we sell or what to prepare, what it costs, the proof, the people, the questions and the
 * closing action. The pages differ in their words and their pictures, never in this order.
 */
export function SellPageTemplate({
  title,
  cover,
  what,
  proof,
  faqItems,
  closingSource,
  categorySlug,
  contactType,
  closingFootnote,
}: Props) {
  return (
    <div
      data-testid="sell-page"
      // The header is fixed. A photo cover starts under it; every other title (and a photo whose
      // picture failed, which has become plain) starts below it.
      className={cn(
        "bg-page-bg dark:bg-background",
        cover.look === "photo"
          ? "has-[[data-title-picture-failed]]:pt-[calc(var(--header-height)+1.5rem)]"
          : "pt-[calc(var(--header-height)+1.5rem)]",
      )}
    >
      {title}
      <SellSteps />
      {what}
      <SellFees />
      {proof}
      <SellPeople contactType={contactType} />
      <SellFaq items={faqItems} />
      <section className={cn(MARKETING_PAGE_SHELL, "py-16 md:py-24")}>
        <SellClosingCta
          source={closingSource}
          footnote={closingFootnote}
          {...(categorySlug ? { categorySlug } : {})}
          {...(contactType ? { contactType } : {})}
        />
      </section>
    </div>
  );
}
