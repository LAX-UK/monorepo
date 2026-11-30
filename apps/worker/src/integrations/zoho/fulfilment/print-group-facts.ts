/** What LAX knows about one prints listing, as the Zoho print group is worked out from it. */
export type PrintGroupFacts = {
  printsArtworkId: string;
  title: string;
  medium: string | null;
  dimensions: string | null;
  year: number | null;
  /**
   * Whether this listing is the main run. Proof and companion listings are made from a main run and
   * copy its original, so they would map to the same group code as the main run.
   */
  isMainRun: boolean;
  /**
   * How many other main-run listings were made from the same original. Each would map to the same
   * group code, so more than one cannot be mirrored without one overwriting the other.
   */
  otherMainRunsOnOriginal: number;
  /** The original the prints were made from; null for a listing that is not a print of one. */
  original: { artworkId: string; zohoProductId: string | null } | null;
  /** "Numbered" for a limited run, "Open" for an open edition; null while no run is recorded. */
  editionType: "Numbered" | "Open" | null;
  /** Prints in the run, and how many each holder owns. */
  total: number;
  collector: number;
  artist: number;
  lax: number;
  /**
   * Open runs only: the ratio new prints are apportioned by, as whole-number parts (10 / 10 / 4
   * by default). Null for a numbered run, or an open run with no ratio stored.
   */
  openRatio: { collector: number; artist: number; lax: number } | null;
  /** Open runs only: prints held for the collector (the original unsold) and not yet sold. */
  heldForCollector: number;
};

/** Reads the prints listing behind an event. The mirror depends on this, not on Shop's tables. */
export interface PrintGroupFactsReader {
  /** Null when the listing no longer exists. */
  read(printsArtworkId: string): Promise<PrintGroupFacts | null>;
}
