/**
 * The most a bid or maximum may commit to (bid limits design, rule R2): the lot's own ceiling, else
 * its sale's, else the platform default. Every amount is a money string in pounds with two decimals.
 */
export interface IBidCeilingReader {
  /** The effective ceiling of one lot; `null` when there is no such lot. */
  forLot(lotId: string): Promise<string | null>;
  /** The effective ceiling of each lot found, by lot id, in two queries however many lots there are. */
  forLots(lotIds: readonly string[]): Promise<Map<string, string>>;
  /** The platform default ceiling: the stored setting, else the built-in £100,000,000. */
  platformDefault(): Promise<string>;
}
