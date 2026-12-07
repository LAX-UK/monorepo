import { LONDON_TIME_ZONE } from "@auction/datetime";
import { type SaleCloseLine, saleCloseLine } from "@auction/domain";
import type { Sale } from "@auction/types";

/**
 * What a surface needs to word a sale's close itself, with the visitor's clock. Plain data, so a
 * server component can hand it to the client piece that keeps the line current.
 */
export type SaleCloseSpec = {
  /** When the first lot closes, ISO 8601. */
  firstCloseAt: string;
  /** The zone the sale quotes its times in. */
  zone: string;
  deliveryMode: Sale["deliveryMode"];
  /** The saleroom session is live or paused. */
  inRoomNow: boolean;
  /** Run on ATG: a date only. */
  external: boolean;
};

/** The line the server drew, with the spec the client redraws it from. */
export type SaleCloseView = {
  text: string;
  icon: SaleCloseLine["icon"];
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
  return line ? { text: line.text, icon: line.icon, spec } : null;
}
