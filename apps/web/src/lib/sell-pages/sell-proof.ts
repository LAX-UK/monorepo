import type { Lot } from "@auction/types";

/** Every proof row shows exactly this many works: one row of four, never a part-filled one. */
export const PROOF_ROW_SIZE = 4;

/**
 * The works of the Recently sold row: four sold works that have a picture, or none at all. A row
 * with fewer than four reads as a house that has sold little, so the page leaves it out.
 */
export function recentlySoldRow(lots: readonly Lot[]): Lot[] {
  const pictured = lots.filter((lot) => lot.images.length > 0);
  return pictured.length >= PROOF_ROW_SIZE ? pictured.slice(0, PROOF_ROW_SIZE) : [];
}

/** The works of the On sale now row: up to four, and none when the department has none on sale. */
export function onSaleRow(lots: readonly Lot[]): Lot[] {
  return lots.slice(0, PROOF_ROW_SIZE);
}
