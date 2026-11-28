import { LotCardLine } from "@/components/lot-card/lot-card-line";
import { LotEstimateLine } from "@/components/lot-card/lot-estimate-line";
import { lotCardLeadsWithResult } from "@/lib/lot-card/lot-card-lead";
import type { LotCardLineModel } from "@/lib/lot-card/lot-card-line";
import type { ReactNode } from "react";

/**
 * The estimate and the price line of a lot card, in their one order: the estimate first, then the
 * price. The exception is a sold lot run on ATG, whose hammer is the news, so it leads and the
 * estimate follows.
 */
export function LotCardFigures({
  estimate,
  model,
  line,
}: {
  estimate: string | null;
  model: LotCardLineModel;
  /** The price line when the caller draws its own (the sale card's live line). */
  line?: ReactNode;
}) {
  const price = line ?? <LotCardLine model={model} />;
  const estimateLine = <LotEstimateLine value={estimate} />;
  return lotCardLeadsWithResult(model) ? (
    <>
      {price}
      {estimateLine}
    </>
  ) : (
    <>
      {estimateLine}
      {price}
    </>
  );
}
