import { lotImageAlts } from "@/lib/lot-page/lot-image-alts";
import type { CatalogLotVM, Lot } from "@auction/types";
import { toLotCardTimingVM } from "@auction/validators";

/** Map a server lot row to a catalogue VM with normalized timing (call once per boundary). */
export function toCatalogLotVM(lot: Lot): CatalogLotVM {
  const { startTime: _start, endTime: _end, ...rest } = lot;
  // The artist is not loaded with a catalogue row, so a picture is named by title and medium.
  return { ...rest, ...toLotCardTimingVM(lot), imageAlts: lotImageAlts(lot, null) };
}

export function toCatalogLotVMs(lots: Lot[]): CatalogLotVM[] {
  return lots.map(toCatalogLotVM);
}
