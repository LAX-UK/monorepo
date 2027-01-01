import type { PartnerBiddingPlatform } from "@auction/domain/sale-words";

/** The sale behind a new-sale alert, as the alert needs it. */
export type AnnouncedSale = {
  id: string;
  title: string;
  startTime: Date;
  endTime: Date;
  /** The sale's own zone: the clock its times are official in. */
  timeZone: string;
  status: "draft" | "scheduled" | "active" | "ended" | "cancelled";
  deliveryMode: "online" | "onsite" | "hybrid";
  /** The partner platform the sale is on public sale on, while its LAX row stays a draft. */
  partner: PartnerBiddingPlatform | null;
  /** A test sale is never announced. */
  isTest: boolean;
  /** The storage key and alt text of the sale's cover picture; null when it has none. */
  cover: { key: string; alt: string } | null;
};

export interface IBidAlertSaleReader {
  find(saleId: string): Promise<AnnouncedSale | null>;
}

export interface IBidAlertSaleNoticeWriter {
  /** Idempotent: a person is told once per sale. Returns how many notices were written. */
  notifySubscribers(input: { saleId: string; title: string; message: string }): Promise<number>;
}
