import { ChevronDownIcon } from "lucide-react";
import type { SaleOverviewVM } from "./view-models";

type Props = {
  overview: SaleOverviewVM;
};

/**
 * Collapsible full terms body. Native `details`, so the terms are in the page when it is closed
 * (find-in-page and search engines see them) and no script runs; the kit's motion.css fades the
 * body in when it opens.
 */
export function SaleroomOverviewTerms({ overview }: Props) {
  if (!overview.terms) return null;

  return (
    <details
      data-slot="disclosure"
      className="group mt-6 rounded border border-outline-variant/30 bg-surface-container-low/30 p-4 open:bg-surface-container-low/50 dark:bg-surface-container-low/30 dark:open:bg-surface-container/40"
    >
      <summary className="flex w-full cursor-pointer list-none items-center justify-between text-lg font-semibold text-on-surface marker:content-none [&::-webkit-details-marker]:hidden">
        <span className="underline decoration-outline-variant/50 underline-offset-2 group-open:decoration-on-surface">
          Terms &amp; conditions
        </span>
        <ChevronDownIcon className="size-5 transition-transform group-open:rotate-180" />
      </summary>
      <div className="mt-4 whitespace-pre-wrap text-base leading-6 text-on-surface">
        {overview.terms}
      </div>
    </details>
  );
}
