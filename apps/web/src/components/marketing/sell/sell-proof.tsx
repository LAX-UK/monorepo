import { SellLotRow } from "@/components/marketing/sell/sell-lot-row";
import type { DepartmentEvidence } from "@/lib/departments/department-evidence";
import { SELL_SECTION_IDS } from "@/lib/marketing/sell-landing";
import { onSaleRow, recentlySoldRow } from "@/lib/sell-pages/sell-proof";
import {
  type DepartmentDisplayStyle,
  type LotMediaTreatmentIndex,
  lotMediaTreatment,
} from "@auction/domain";
import type { Lot } from "@auction/types";

const SOLD_NOTE = "Prices include the buyer’s premium.";

type ProofProps =
  | {
      /** /sell: works sold across every department, each shown its own department's way. */
      scope: "house";
      sold: readonly Lot[];
      treatments: LotMediaTreatmentIndex;
    }
  | {
      /** A department page: only its own works, all shown the department's way. */
      scope: "department";
      evidence: DepartmentEvidence | null;
      department: string;
      noun: string;
      displayStyle: DepartmentDisplayStyle;
    };

/**
 * Proof, after the explanation: recently sold in one row of four (left out below four with a
 * picture), then, on a department page only, what is on sale now when there is anything.
 */
export function SellProof(props: ProofProps) {
  if (props.scope === "house") {
    const { treatments } = props;
    return (
      <SellLotRow
        id={SELL_SECTION_IDS.recentlySold}
        heading="Recently sold"
        subtitle={SOLD_NOTE}
        action={{
          href: "/results?view=lots",
          label: "All results",
          srSuffix: "recently sold works",
        }}
        works={recentlySoldRow(props.sold)}
        styleOf={(lot) => lotMediaTreatment(lot, treatments).style}
        listId="sell:recently-sold"
        listName="Sell: recently sold"
      />
    );
  }

  const { evidence, department, noun, displayStyle } = props;
  if (!evidence) return null;
  const styleOf = () => displayStyle;
  return (
    <>
      <SellLotRow
        id={SELL_SECTION_IDS.recentlySold}
        heading="Recently sold"
        subtitle={SOLD_NOTE}
        action={{ href: evidence.soldHref, label: "All results", srSuffix: `sold in ${noun}` }}
        works={recentlySoldRow(evidence.sold.map(({ lot }) => lot))}
        styleOf={styleOf}
        listId={`department:${evidence.categoryId}:sold`}
        listName={`${department}: recently sold`}
      />
      <SellLotRow
        id="department-on-sale"
        heading="On sale now"
        action={{ href: evidence.onSaleHref, label: "View all", srSuffix: `on sale in ${noun}` }}
        works={onSaleRow(evidence.onSale)}
        styleOf={styleOf}
        listId={`department:${evidence.categoryId}:on-sale`}
        listName={`${department}: on sale`}
        compact
      />
    </>
  );
}
