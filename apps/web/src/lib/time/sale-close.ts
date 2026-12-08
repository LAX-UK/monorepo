import { LONDON_TIME_ZONE } from "@auction/datetime";
import { type SaleCloseLine, type SaleCloseSpec, saleCloseLine } from "@auction/domain";
import type { Sale } from "@auction/types";

export type { SaleCloseSpec };

/** The line the server drew, with the spec the client redraws it from. */
export type SaleCloseView = {
  text: string;
  icon: SaleCloseLine["icon"];
  /**
   * The tone of the line as the server drew it, so the first paint is already urgent in the final
   * hour and does not turn urgent when the ticking code takes over.
   */
  tone?: SaleCloseLine["tone"];
  spec: SaleCloseSpec;
};

type CloseSale = Pick<
  Sale,
  "endTime" | "timeZone" | "deliveryMode" | "inRoomNow" | "sellingPlatform"
>;

export function saleCloseSpec(sale: CloseSale): SaleCloseSpec {
  return {
    firstCloseAt: sale.endTime.toISOString(),
    zone: sale.timeZone || LONDON_TIME_ZONE,
    deliveryMode: sale.deliveryMode,
    inRoomNow: sale.inRoomNow === true,
    external: sale.sellingPlatform === "atg",
  };
}

/** The close line of a sale as of `now`, by the one rule. `null` when it has nothing to say. */
export function lineForSpec(spec: SaleCloseSpec, now: Date): SaleCloseLine | null {
  return saleCloseLine({ ...spec, firstCloseAt: new Date(spec.firstCloseAt), now });
}

export function saleCloseView(sale: CloseSale, now: Date): SaleCloseView | null {
  const spec = saleCloseSpec(sale);
  const line = lineForSpec(spec, now);
  return line ? { text: line.text, icon: line.icon, tone: line.tone, spec } : null;
}
