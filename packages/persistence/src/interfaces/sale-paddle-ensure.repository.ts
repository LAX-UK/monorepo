import type { SaleRegistrationOrigin } from "@auction/db/schema";
import type { LegalEntityMemberRole, SaleDeliveryMode } from "@auction/types";
import type { DomainEventConnection } from "../lib/domain-event.types.js";

/** The sale to give a paddle in: named directly, or by one of its lots. */
export type SalePaddleTarget = { saleId: string } | { lotId: string };

/** Who the paddle is for: a person buying for one entity. */
export type SalePaddleBuyer = { userId: string; buyerLegalEntityId: string };

/** What decides whether a bidder gets an automatic paddle, read in one query. */
export type SalePaddleStanding = {
  saleId: string;
  saleStatus: string;
  deliveryMode: SaleDeliveryMode;
  /** The buyer's active role on the entity; null when they are not an active member. */
  memberRole: LegalEntityMemberRole | null;
  registration: {
    status: "pending" | "approved" | "rejected" | "withdrawn";
    origin: SaleRegistrationOrigin;
    paddleNumber: number | null;
  } | null;
};

export type AutomaticPaddleWritten = {
  saleId: string;
  registrationId: string;
  userId: string;
  buyerLegalEntityId: string;
  paddleNumber: number;
  /** True when this call made the registration row; false when it gave a paddle to an existing one. */
  registrationCreated: boolean;
};

/** Runs in the transaction that wrote the paddle, so the record commits or rolls back with it. */
export type AutomaticPaddleWrittenHook = (
  tx: DomainEventConnection,
  written: AutomaticPaddleWritten,
) => Promise<void>;

export type AutomaticPaddleOutcome =
  | ({ outcome: "assigned" } & AutomaticPaddleWritten)
  | {
      outcome: "skipped";
      reason: "registration_decided" | "already_assigned" | "sale_busy";
    };

export type AutomaticPaddleOptions = {
  /** How long a row lock may be waited for, in milliseconds. The sale's paddle lock is never waited for. */
  lockTimeoutMs: number;
  /** The longest any statement may run, in milliseconds. */
  statementTimeoutMs: number;
  /**
   * How long the transaction may sit idle between statements before the database ends it, in
   * milliseconds. With the statement limit this bounds an attempt whose caller is gone, so it can
   * hold neither the sale's lock nor a connection for long.
   */
  transactionTimeoutMs: number;
};

/** Reads what the automatic paddle decision needs. One indexed read; no transaction. */
export interface ISalePaddleStandingReader {
  find(target: SalePaddleTarget, buyer: SalePaddleBuyer): Promise<SalePaddleStanding | null>;
}

/** Writes the automatic registration row and its paddle. */
export interface IAutomaticSalePaddleWriter {
  /**
   * Makes the bidder's approved, automatic registration for the sale if they have none, and gives
   * it a paddle if it holds none. Never touches a pending, rejected or withdrawn registration,
   * a registration someone decided on, or `checked_in_at`. Safe to call many times at once: the
   * sale's paddle lock serialises the writers, so one row and one paddle result. It never waits
   * for that lock: when staff or another bidder hold it, nothing is written and the outcome is
   * `skipped` with reason `sale_busy`; the next attempt or the backfill gives the paddle.
   */
  ensure(
    input: SalePaddleBuyer & { saleId: string },
    options: AutomaticPaddleOptions,
    onWritten?: AutomaticPaddleWrittenHook,
  ): Promise<AutomaticPaddleOutcome>;
}
