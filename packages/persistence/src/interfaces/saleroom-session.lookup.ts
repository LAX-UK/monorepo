/** Narrow port for bid paths that must respect live saleroom floor control. */
export interface ISaleroomSessionLookup {
  /** When true, anti-sniping must not extend lot end — clerk hammer drives close. */
  shouldSkipAntiSnipeForLot(lotId: string): Promise<boolean>;
  /** When true, web bids must pass saleroom live + on-block checks. */
  shouldEnforceOnBlockGateForLot(lotId: string): Promise<boolean>;
  /**
   * When true, the lot's sale ends manually (onsite or hybrid): only the room closes its lots, so
   * every timed close skips it, before the room opens as well as while it runs.
   */
  isLotClosedByRoomOnly(lotId: string): Promise<boolean>;
}
