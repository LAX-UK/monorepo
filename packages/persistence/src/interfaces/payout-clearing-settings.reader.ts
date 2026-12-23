import type { PayoutClearingSettings } from "@auction/domain";

/**
 * The finance settings that decide when a sale may join a seller's payout: the hold for each way of
 * paying, the settlement period and which date it counts from. A setting with no row reads as
 * unset, and a payout run refuses to prepare anything while any is.
 */
export interface IPayoutClearingSettingsReader {
  read(): Promise<PayoutClearingSettings>;
}
