import type { ISaleroomRunningReader } from "@auction/persistence/interfaces";
import type { Sale } from "@auction/types";
import { isSaleroomDeliveryMode } from "@auction/validators";

/** Only an active room or hybrid sale can be running in the room. */
export function canRunInTheRoom(sale: Pick<Sale, "status" | "deliveryMode">): boolean {
  return sale.status === "active" && isSaleroomDeliveryMode(sale.deliveryMode);
}

/**
 * Sets `inRoomNow` on active room and hybrid sales whose saleroom session is live or paused. One
 * batched read, and none at all unless the page holds such a sale. Other sales pass through.
 */
export async function withRoomSessions<T extends Sale>(
  reader: ISaleroomRunningReader | null | undefined,
  sales: T[],
): Promise<T[]> {
  if (!reader) return sales;
  const candidates = sales.filter(canRunInTheRoom).map((sale) => sale.id);
  if (candidates.length === 0) return sales;
  const running = await reader.findRunningSaleIds(candidates);
  if (running.size === 0) return sales;
  return sales.map((sale) => (running.has(sale.id) ? { ...sale, inRoomNow: true } : sale));
}
