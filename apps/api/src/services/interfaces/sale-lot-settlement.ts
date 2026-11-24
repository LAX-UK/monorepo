/** Settles the lots of a sale that are still being bid on, exactly as a normal close does. */
export interface ISaleLotSettlement {
  /** Locks and settles each active lot (winner or no sale, notices, invoice staging); returns how many it settled. */
  finalizeActiveLotsPastEnd(
    saleId: string,
    now?: Date,
    options?: { recordTrigger?: "onsite_sale_end" },
  ): Promise<number>;
}
