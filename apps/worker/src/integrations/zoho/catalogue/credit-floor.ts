/**
 * Zoho CRM API credits. The gateway reads `X-API-CREDITS-REMAINING` on every call; below a floor
 * the catalogue's incremental and nightly passes stop and only notices are handled (design 2.5),
 * so a long pass can never spend the credits every other integration needs.
 */
export type CreditFloor = {
  /** Credits below which a pass stops. */
  floor: number;
  /** The daily allowance the floor is a share of. */
  allowance: number;
  percent: number;
};

export function creditFloorOf(allowance: number, percent: number): CreditFloor {
  return { floor: Math.ceil((allowance * percent) / 100), allowance, percent };
}

/**
 * True when a pass must stop: the last reading is known and below the floor. Before the first
 * call of the process no reading exists, so the pass starts and stops after its first page if low.
 */
export function belowCreditFloor(remaining: number | null, floor: CreditFloor): boolean {
  return remaining !== null && remaining < floor.floor;
}
