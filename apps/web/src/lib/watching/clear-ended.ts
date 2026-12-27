import type { LotStatus } from "@auction/types";
import { isEndedLotStatus } from "./watching.vm";

/** What the person's own watch list holds, as far as clearing needs: the lot and where it stands. */
export type WatchedRow = { lotId: string; lot: { status: LotStatus } | null };

/** The person's own list. The adapters act for the signed-in person; nothing here names a person. */
export type ClearEndedPorts = {
  /** The signed-in person's watched lots; `null` when the list could not be read. */
  list: () => Promise<readonly WatchedRow[] | null>;
  remove: (lotId: string) => Promise<boolean>;
};

export type ClearEndedResult =
  | { ok: true; removed: string[] }
  | { ok: false; removed: string[]; reason: "unreadable" | "some-failed" };

/**
 * Takes the ended lots off the person's watch list and leaves every other lot. The server reads
 * the list itself, so what is removed never depends on what the browser says has ended; a lot
 * whose lot record is gone is left alone. Lots already removed are reported, so Undo can bring
 * back exactly those.
 */
export async function clearEndedWatched(ports: ClearEndedPorts): Promise<ClearEndedResult> {
  const rows = await ports.list();
  if (!rows) return { ok: false, removed: [], reason: "unreadable" };
  const endedIds = rows
    .filter((row) => row.lot && isEndedLotStatus(row.lot.status))
    .map((r) => r.lotId);
  const outcomes = await Promise.all(
    endedIds.map(async (lotId) => ({ lotId, done: await ports.remove(lotId) })),
  );
  const removed = outcomes.filter((o) => o.done).map((o) => o.lotId);
  return removed.length === endedIds.length
    ? { ok: true, removed }
    : { ok: false, removed, reason: "some-failed" };
}

/** "1 ended lot removed", "3 ended lots removed". */
export function clearedEndedMessage(count: number): string {
  return `${count === 1 ? "1 ended lot" : `${count} ended lots`} removed`;
}
