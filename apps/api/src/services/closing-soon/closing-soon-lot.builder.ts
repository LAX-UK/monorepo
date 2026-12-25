import { LONDON_TIME_ZONE } from "@auction/datetime";
import type { RecipientClock, TemplateVarsByName } from "@auction/email";
import { formatMoneyMajor } from "@auction/email";
import type { Lot } from "@auction/types";

type ClosingSoonLot = TemplateVarsByName["lot-closing-soon"]["lots"][number];
type ClosingSoonStanding = ClosingSoonLot["standing"];

/** One lot's row of a closing-soon email, with its figures read now and its close on the clock. */
export function buildClosingSoonLot(input: {
  lot: Pick<Lot, "title">;
  closeAt: Date;
  saleTimeZone: string | undefined;
  clock: RecipientClock;
  lotUrl: string;
  imageUrl: string | null;
  /** The lot's current price when someone has bid; null when nobody has. */
  currentBid: string | null;
  /** Every amount the person has bid on the lot. */
  yourBidAmounts: readonly string[];
  standing: ClosingSoonStanding;
}): ClosingSoonLot {
  const highest = input.yourBidAmounts.reduce<string | null>(
    (best, amount) => (best === null || Number(amount) > Number(best) ? amount : best),
    null,
  );
  return {
    lotTitle: input.lot.title,
    lotUrl: input.lotUrl,
    imageUrl: input.imageUrl,
    currentBid: input.currentBid ? formatMoneyMajor(input.currentBid) : null,
    yourBid: highest ? formatMoneyMajor(highest) : null,
    standing: input.standing,
    closesAt: input.clock.moment(input.closeAt, input.saleTimeZone ?? LONDON_TIME_ZONE),
  };
}
