import type { ISaleRepository } from "@auction/persistence/interfaces";
import { saleModeAllowsBidding } from "@auction/validators";
import type { ReadableLot } from "../lib/public-lot-parties.js";

/**
 * Public lot lists draw lots without their sale (search, home, artists, departments), so a card
 * cannot tell that a lot is sold in the room alone. Lots of an in-room-only sale, which takes no
 * web bid, are tagged `inRoomOnly`; every other lot passes through unchanged.
 */
export async function withInRoomOnlyLots<T extends ReadableLot>(
  saleRepo: Pick<ISaleRepository, "findByIds"> | null | undefined,
  lots: T[],
): Promise<T[]> {
  const saleIds = [...new Set(lots.flatMap((l) => (l.saleId ? [l.saleId] : [])))];
  if (!saleRepo || saleIds.length === 0) return lots;
  const sales = await saleRepo.findByIds(saleIds);
  const inRoomOnly = new Set(
    sales.filter((sale) => !saleModeAllowsBidding(sale.deliveryMode)).map((sale) => sale.id),
  );
  if (inRoomOnly.size === 0) return lots;
  return lots.map((lot) =>
    lot.saleId && inRoomOnly.has(lot.saleId) ? { ...lot, inRoomOnly: true as const } : lot,
  );
}
