import type { Database } from "@auction/db";

/**
 * Runs once the surrounding transaction has committed. Never throws: a failed enqueue is
 * recovered by the outbox poller.
 */
export type AfterCommit = () => Promise<void>;

/**
 * Conversions the server finishes without a browser request. The callers pass facts only: whether
 * a person agreed to marketing is decided behind this port and never seen by them.
 */
export interface IServerConversions {
  /**
   * Stages a Purchase in `tx` when it may be sent. Returns what to run after the commit, or null
   * when nothing was staged. A failure inside is contained: it never reaches the caller's
   * transaction, so it cannot undo the capture.
   */
  purchaseCaptured(
    facts: {
      paymentId: string;
      paymentGroupId: string | null;
      lotId: string;
      valueMinor: number;
      currency: string;
    },
    tx: Database,
  ): Promise<AfterCommit | null>;

  /**
   * Stages a Purchase for a private sale payment that has just been marked paid, in `tx`, when it
   * may be sent. `dealPaymentId` is the private sale payment id the checkout was started for.
   * Returns what to run after the commit, or null when nothing was staged.
   */
  privateSalePaymentSettled(
    facts: { dealPaymentId: string; valueMinor: number; currency: string },
    tx: Database,
  ): Promise<AfterCommit | null>;

  /**
   * Stages a CompleteRegistration in `tx` when it may be sent. `kycSessionId` is the id of our own
   * verification row, not the identity provider's. Returns what to run after the commit, or null
   * when nothing was staged.
   */
  identityCheckApproved(
    facts: { kycSessionId: string; userId: string },
    tx: Database,
  ): Promise<AfterCommit | null>;
}
