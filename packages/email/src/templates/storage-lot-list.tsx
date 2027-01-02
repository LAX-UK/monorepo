import { BulletList } from "../components/BulletList.js";

/**
 * The works a storage email is about, one per line, each with its storage note under it when it
 * has one (its rate after the free period, or its running total). `notes` follows `lots` by index.
 */
export function StorageLotList({
  lots,
  notes,
}: {
  lots: readonly string[];
  notes: readonly (string | null | undefined)[];
}) {
  return <BulletList items={lots.map((lot, index) => ({ text: lot, note: notes[index] }))} />;
}
