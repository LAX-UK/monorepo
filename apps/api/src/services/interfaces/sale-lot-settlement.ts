/** Closes the lots of a saleroom sale that were not hammered in the room. */
export interface ISaleLotSettlement {
  /** Locks and closes each active lot as no sale (no winner, no invoice, notices staged); returns how many it closed. */
  closeActiveLotsUnsold(
    saleId: string,
    options?: { recordTrigger?: "onsite_sale_end" },
  ): Promise<number>;
}
