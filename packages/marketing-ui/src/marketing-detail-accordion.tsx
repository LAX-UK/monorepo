import { cn } from "@auction/ui";
import { ChevronDownIcon } from "lucide-react";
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
 * Bid lot-page accordion: hairline rules, label-caps triggers, body-copy panels. Native `details`
 * and `summary`, so it ships no script, a closed answer stays in the page and page search opens it.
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
        <details
          key={item.id}
          data-slot="disclosure"
          className="group/d border-b border-outline-variant/40"
          {...(exclusive ? { name } : {})}
          {...(defaultOpen.includes(item.id) ? { open: true } : {})}
        >
          <summary
            data-slot="disclosure-summary"
            className="flex min-h-11 w-full cursor-pointer list-none items-start justify-between gap-4 rounded-md py-4 text-left font-label text-sm font-semibold text-on-surface outline-none marker:content-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden"
          >
            {Heading ? (
              <Heading className="m-0 min-w-0 flex-1 text-inherit [font:inherit]">
                {item.title}
              </Heading>
            ) : (
              <span className="min-w-0 flex-1">{item.title}</span>
            )}
            <ChevronDownIcon
              aria-hidden
              className="pointer-events-none size-5 shrink-0 text-on-surface transition-transform duration-lax-enter group-open/d:rotate-180 motion-reduce:transition-none"
            />
          </summary>
          <div className="pb-8 text-sm leading-7 text-on-surface-variant">{item.content}</div>
        </details>
      ))}
    </div>
  );
}
