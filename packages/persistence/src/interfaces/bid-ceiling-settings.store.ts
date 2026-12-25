import type { BidCeilingRefusal } from "@auction/domain";

/** One ceiling as the staff screens read it. Every amount is a money string in pounds. */
export type BidCeilingView = {
  /** The override stored on this lot or sale; null when none. For the platform, the stored default. */
  override: string | null;
  /** The ceiling that applies to this lot or sale now. */
  effective: string;
  /** What an override replaces: the platform default (sale) or the larger of it and the sale's (lot). */
  inherited: string;
  platformDefault: string;
  /** The most a ceiling can ever be. */
  maximum: string;
};

/** What changed, handed to the caller inside the transaction so it can write its audit event there. */
export type BidCeilingChange = {
  level: "lot" | "sale" | "platform";
  /** The lot or sale id; the setting key for the platform default. */
  subjectId: string;
  /** The lot's sale, for a lot. */
  saleId: string | null;
  previous: string | null;
  value: string | null;
};

export type BidCeilingChangeOutcome =
  | { outcome: "not_found" }
  | { outcome: "refused"; refusal: BidCeilingRefusal }
  | { outcome: "unchanged"; view: BidCeilingView }
  | { outcome: "changed"; change: BidCeilingChange; view: BidCeilingView };

export type BidCeilingChangeInput = {
  /** The new override; `null` clears it (a lot or a sale only). */
  proposed: string | null;
  userId: string;
  /** Runs in the same transaction as the write; a failure rolls the change back. */
  record: (tx: unknown, change: BidCeilingChange) => Promise<void>;
};

/** Reads and changes the three places a bid ceiling is kept (bid limits design, "Configuration"). */
export interface IBidCeilingSettingsStore {
  viewLot(lotId: string): Promise<BidCeilingView | null>;
  viewSale(saleId: string): Promise<BidCeilingView | null>;
  viewPlatform(): Promise<BidCeilingView>;
  changeLot(lotId: string, input: BidCeilingChangeInput): Promise<BidCeilingChangeOutcome>;
  changeSale(saleId: string, input: BidCeilingChangeInput): Promise<BidCeilingChangeOutcome>;
  changePlatformDefault(input: BidCeilingChangeInput): Promise<BidCeilingChangeOutcome>;
}
