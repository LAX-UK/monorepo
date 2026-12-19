import { Disclosure } from "@auction/ui/lax/disclosure";
import type { SaleOverviewVM } from "./view-models";

type Props = {
  overview: SaleOverviewVM;
};

/** Collapsible full terms body. */
export function SaleroomOverviewTerms({ overview }: Props) {
  if (!overview.terms) return null;

  return (
    <Disclosure framed title="Terms & conditions" className="mt-6">
      <div className="whitespace-pre-wrap text-base leading-6 text-lax-fg">{overview.terms}</div>
    </Disclosure>
  );
}
