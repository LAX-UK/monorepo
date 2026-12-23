import type { EditionRunSpec, ProofsKept } from "@auction/shop-domain";

/** A run and the proofs its artist kept outside it. */
export type EditionRunConfig = { spec: EditionRunSpec; proofsKept: ProofsKept };

export type StoredEditionRun = EditionRunConfig & { artworkId: string };

export type StockBatchCustody = "unprinted" | "stored";

/** One addition of unnumbered prints to an open edition. */
export type EditionStockBatch = {
  id: string;
  artworkId: string;
  firstStockRef: number;
  quantity: number;
  /** Prints the buyer of the original owns. */
  buyerCount: number;
  artistCount: number;
  /** Every print LAX owns, including those held for the collector. */
  laxCount: number;
  /** Of LAX's prints, those made from the collector's part while the original had not sold. */
  heldForBuyerCount: number;
  /** The run's ratio period the batch was apportioned in; a ratio change starts a new one. */
  ratioPeriod: number;
  custodyStatus: StockBatchCustody;
  storageLocation: string | null;
  addedBySubjectId: string;
  createdAt: Date;
};

/** Counts as the shop domain apportioned and allocated them (allocateOpenBatch). */
export type AddStockBatchCommand = {
  artworkId: string;
  /** The ratio period the counts were apportioned in. */
  ratioPeriod: number;
  buyerCount: number;
  artistCount: number;
  laxCount: number;
  heldForBuyerCount: number;
  /** Owner of the buyer's prints; required when `buyerCount` is above 0. */
  buyerPartyId: string | null;
  custodyStatus: StockBatchCustody;
  storageLocation?: string | null;
  addedBySubjectId: string;
};

/** Reads and writes the run an artwork sells, and the batches that stock an open edition. */
export interface EditionRunRepository {
  /** The run, or null for an original. */
  getRun(artworkId: string): Promise<StoredEditionRun | null>;
  /**
   * Records the run. Does not create or change prints. Saving an open run with a different ratio
   * starts a new ratio period.
   */
  saveRun(artworkId: string, config: EditionRunConfig): Promise<void>;
  /** An open run's current ratio period (0 until its ratio first changes). */
  openRatioPeriod(artworkId: string): Promise<number>;
  listStockBatches(artworkId: string): Promise<EditionStockBatch[]>;
  /**
   * The buyer of the run's linked original once that sale is assigned (the collector), or null
   * while there is none: no linked original, or not sold yet.
   */
  findCollector(artworkId: string): Promise<{ partyId: string } | null>;
  /** Adds unnumbered prints to an open edition, owned as the batch says. */
  addStockBatch(command: AddStockBatchCommand): Promise<EditionStockBatch>;
}
