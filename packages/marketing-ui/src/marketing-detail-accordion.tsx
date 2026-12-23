import { cn } from "@auction/ui";
import { Disclosure } from "@auction/ui/lax/disclosure";
import type { ReactNode } from "react";
import { useId } from "react";

export type MarketingDetailAccordionItem = {
  id: string;
  title: string;
  content: ReactNode;
};

export type MarketingDetailAccordionProps = {
  items: readonly MarketingDetailAccordionItem[];
  /** Item ids expanded on first render. */
  defaultOpen?: readonly string[];
  /** One item open at a time: the items share a `name`, so opening one closes the others. */
  exclusive?: boolean;
  /**
   * A heading the title sits in, inside the summary. Leave it out for an FAQ: the section's own
   * heading is the outline and a question is a control, not a heading.
   */
  headingAs?: "h2" | "h3" | "h4";
  className?: string;
};

/**
 * Bid lot-page accordion: hairline rules, label-caps triggers, body-copy panels, drawn by the kit
 * `Disclosure` (native `details` and `summary`), so it ships no script, a closed answer stays in the page and page search opens it.
 * The open fade follows in a separate change (CSS only, `::details-content`).
 */
export function MarketingDetailAccordion({
  items,
  defaultOpen = [],
  exclusive = false,
  headingAs: Heading,
  className,
}: MarketingDetailAccordionProps) {
  const name = useId();
  if (items.length === 0) return null;
  return (
    <div className={cn("w-full border-t border-outline-variant/40", className)}>
      {items.map((item) => (
        <Disclosure
          key={item.id}
          title={item.title}
          className="border-b border-outline-variant/40"
          summaryClassName="min-h-11 items-start rounded-md py-4 font-label text-sm font-semibold text-on-surface hover:text-on-surface"
          chevronClassName="size-5 text-on-surface"
          panelClassName="pb-8 font-[family-name:inherit] text-sm leading-7 text-on-surface-variant"
          {...(Heading ? { headingAs: Heading } : {})}
          {...(exclusive ? { name } : {})}
          {...(defaultOpen.includes(item.id) ? { defaultOpen: true } : {})}
        >
          {item.content}
        </Disclosure>
      ))}
    </div>
  );
}
