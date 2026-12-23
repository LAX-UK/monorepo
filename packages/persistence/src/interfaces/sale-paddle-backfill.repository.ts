import type { DomainEventConnection } from "../lib/domain-event.types.js";
import type { SalePaddleBuyer } from "./sale-paddle-ensure.repository.js";

/** A sale the backfill may look at. */
export type PaddleBackfillSale = {
  saleId: string;
  title: string;
  status: string;
};

/** An approved registration that holds no paddle yet. */
export type ApprovedWithoutPaddle = SalePaddleBuyer & { registrationId: string };

/** A bidder who has committed to bidding in the sale and holds no paddle, and when they first did. */
export type CommittedBidderWithoutPaddle = SalePaddleBuyer & { firstCommittedAt: Date };

/** What the backfill reads. Every list is in a fixed order, so a re-run gives the same numbers. */
export interface ISalePaddleBackfillReader {
  /** One sale (any status), or every scheduled and active sale. Deleted sales are never listed. */
  listSales(saleId?: string): Promise<PaddleBackfillSale[]>;
  /**
   * Requested and desk registrations that are approved with no paddle, by decision time, then
   * request time, then id. A page of `limit` rows after the first `offset`.
   */
  approvedWithoutPaddle(
    saleId: string,
    page: { offset: number; limit: number },
  ): Promise<ApprovedWithoutPaddle[]>;
  /**
   * Bidders with a bid or maximum, a live absentee booking or a live telephone request in the
   * sale, who have no registration (or an automatic approved one with no paddle), by their first
   * commitment, then account, then entity. A page of `limit` rows after the first `offset`.
   */
  committedBiddersWithoutPaddle(
    saleId: string,
    page: { offset: number; limit: number },
  ): Promise<CommittedBidderWithoutPaddle[]>;
}

export type ApprovedPaddleWritten = SalePaddleBuyer & {
  saleId: string;
  registrationId: string;
  paddleNumber: number;
};

/** Runs in the transaction that wrote the paddle, so the record commits or rolls back with it. */
export type ApprovedPaddleWrittenHook = (
  tx: DomainEventConnection,
  written: ApprovedPaddleWritten,
) => Promise<void>;

export type ApprovedPaddleOutcome =
  | ({ outcome: "assigned" } & ApprovedPaddleWritten)
  | {
      outcome: "skipped";
      /** `changed`: no longer approved without a paddle, or its sale is no longer open. */
      reason: "changed" | "sale_busy";
    };

/** Gives a paddle to an approved registration that has none. */
export interface IApprovedRegistrationPaddleWriter {
  /**
   * Gives the registration the sale's next paddle in one short transaction. It never waits for
   * the sale's paddle lock: when another writer holds it the outcome is `skipped` / `sale_busy`
   * and nothing is written. Never touches `checked_in_at`, the limit or the registration's status.
   */
  assign(
    registrationId: string,
    options: { lockTimeoutMs: number; statementTimeoutMs: number },
    onWritten?: ApprovedPaddleWrittenHook,
  ): Promise<ApprovedPaddleOutcome>;
}
