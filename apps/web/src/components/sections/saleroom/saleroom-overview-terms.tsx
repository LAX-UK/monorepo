import { Disclosure } from "@auction/ui/lax/disclosure";
import type { SaleOverviewVM } from "./view-models";

type Props = {
  overview: SaleOverviewVM;
};

/**
 * Collapsible full terms body. The kit disclosure (native `details`), so the terms are in the page
 * when it is closed (find-in-page and search engines see them) and no script runs; the kit's
 * motion.css fades the body in when it opens.
 */
export function SaleroomOverviewTerms({ overview }: Props) {
  if (!overview.terms) return null;

  return (
    <Disclosure
      className="mt-6 rounded border border-outline-variant/30 bg-surface-container-low/30 p-4 open:bg-surface-container-low/50 dark:bg-surface-container-low/30 dark:open:bg-surface-container/40"
      summaryClassName="min-h-0 gap-0 rounded-none py-0 font-[family-name:inherit] text-lg font-semibold text-on-surface hover:text-on-surface"
      chevronClassName="size-5 text-inherit"
      panelClassName="mt-4 whitespace-pre-wrap pb-0 font-[family-name:inherit] text-base leading-6 text-on-surface"
      title={
        <span className="underline decoration-outline-variant/50 underline-offset-2 group-open/d:decoration-on-surface">
          Terms &amp; conditions
        </span>
      }
    >
      {overview.terms}
    </Disclosure>
  );
}
