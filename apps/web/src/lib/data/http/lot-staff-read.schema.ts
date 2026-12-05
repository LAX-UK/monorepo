import { isIndexableObject } from "@/lib/data/http/object-guards";
import { parseSaleStaffRead } from "@/lib/data/http/sale-staff-read.schema";
import type { LotStaffRead } from "@auction/domain";
import type { AtgLotOutcome } from "@auction/types";

const OUTCOMES: readonly AtgLotOutcome[] = ["open", "sold", "not_sold"];

/**
 * What the staff state rule reads of a lot on ATG, read strictly. A lot whose facts cannot be read
 * has none, and the list shows the lot as LAX stores it rather than guessing. Facts the API did
 * not send are not an error.
 */
export function parseLotStaffRead(raw: unknown, lotId?: unknown): LotStaffRead | undefined {
  if (!isIndexableObject(raw)) return undefined;
  const outcome = OUTCOMES.find((o) => o === raw.outcome);
  const sale = parseSaleStaffRead({ state: raw.sale }, lotId)?.state;
  const bids = raw.numberOfBids;
  const numberOfBids =
    typeof bids === "number" && Number.isInteger(bids) && bids >= 0 ? bids : null;
  if (!outcome || !sale || numberOfBids === null) return undefined;
  const hammerPrice = typeof raw.hammerPrice === "string" ? raw.hammerPrice : null;
  return { sale, outcome, hammerPrice, numberOfBids };
}
