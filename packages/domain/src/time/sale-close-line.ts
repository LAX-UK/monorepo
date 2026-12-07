import { formatWhen } from "@auction/datetime";
import {
  type SaleCloseLine,
  type SaleCloseLineInput,
  saleCloseLineWith,
} from "./sale-close-line-rule.js";

export type { SaleCloseLine, SaleCloseLineInput } from "./sale-close-line-rule.js";

/**
 * What a sale says about when it closes: the one rule, with its date written as
 * "Thu 17 Dec, 18:00 GMT" in the sale's zone. "Closes now" is never a result.
 */
export function saleCloseLine(input: SaleCloseLineInput): SaleCloseLine | null {
  return saleCloseLineWith(input, (at, now, zone) => formatWhen(at, zone, now));
}
