import type { LotQuickLookOpenOptions } from "./types";

/** The close button's words, from where the quick look was opened. */
export function quickLookBackLabel(options: Pick<LotQuickLookOpenOptions, "fromResults">): string {
  return options.fromResults ? "Back to results" : "Back";
}

export type DeckDirection = "left" | "right" | null;

export function deckEnterClass(direction: DeckDirection): string {
  if (direction === "left") return "quick-look-deck-enter-from-right";
  if (direction === "right") return "quick-look-deck-enter-from-left";
  return "";
}

export function resolveQuickLookImages(vm: {
  images?: string[];
  imageUrl: string | null;
}): string[] {
  return vm.images?.length ? vm.images : vm.imageUrl ? [vm.imageUrl] : [];
}

export function preloadQuickLookImage(url: string): void {
  const img = new Image();
  img.src = url;
}
