/** How many of each thing a home section shows, and the fewest that make it worth showing. */
export const HOME_SECTION_LIMITS = {
  /** Rails show whole rows of four. */
  lotRail: { max: 8, min: 4, row: 4 },
  /**
   * The lots section, drawn from several sales: whole rows of four, at most three from a
   * department while others have lots, lots read from the first few sales.
   */
  lotPool: { max: 8, min: 4, row: 4, perDepartment: 3, sales: 4 },
  /** The past year's best prices: one row of four, or two, at most two from a department. */
  notableResults: { max: 8, min: 4, row: 4, perDepartment: 2 },
  /** Compact rows for the live sales the cover does not show. */
  alsoLive: { max: 2 },
  comingUp: { max: 4, min: 1 },
  departments: { max: 14, min: 3 },
  artists: { max: 4, min: 3 },
  alertThumbnails: { max: 3 },
  press: { max: 3, min: 2 },
} as const;
