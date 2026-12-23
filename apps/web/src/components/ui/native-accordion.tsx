import { MarketingDisclosure } from "@auction/marketing-ui/marketing-disclosure";
import { cn } from "@auction/ui/lib/utils";
import { ChevronDownIcon } from "lucide-react";
import type { ReactNode } from "react";

/**
 * One item of a list of questions or sections that open one at a time (items sharing a `name`),
 * drawn as a native disclosure (docs/design/motion-coverage.md, MC3). It looks like the kit
 * Accordion it replaces on the public pages (hairline between items, a heading with a chevron) but
 * ships no script: a closed panel stays in the page HTML, so find-in-page and crawlers see it. The
 * open fade and the chevron turn come from the kit's motion.css.
 */
export function NativeAccordionItem({
  name,
  title,
  className,
  titleClassName,
  contentClassName,
  children,
}: {
  name: string;
  title: ReactNode;
  className?: string;
  titleClassName?: string;
  contentClassName?: string;
  children: ReactNode;
}) {
  return (
    <MarketingDisclosure
      name={name}
      className={cn("group/d border-b last:border-b-0", className)}
      summaryClassName={cn(
        "flex cursor-pointer items-start justify-between gap-4 rounded-md py-4 text-left text-sm font-medium outline-none hover:underline focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
        titleClassName,
      )}
      summary={
        <>
          <h3 className="m-0 min-w-0 flex-1 text-inherit [font:inherit]">{title}</h3>
          <ChevronDownIcon
            aria-hidden
            className="pointer-events-none size-4 shrink-0 translate-y-0.5 text-muted-foreground transition-transform duration-lax-enter group-open/d:rotate-180"
          />
        </>
      }
    >
      <div className={cn("pb-4 text-sm", contentClassName)}>{children}</div>
    </MarketingDisclosure>
  );
}
