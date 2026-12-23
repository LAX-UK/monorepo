import type { SecurityNoticePublisher } from "@auction/auth";
import {
  ACCOUNT_DELETION_GRACE_DAYS,
  type AccountDeletionHold,
  type AccountDeletionOutcome,
  type AccountDeletionProduct,
  type AccountDeletionStatus,
  type DeletionBlocker,
  type DeletionEligibilityProduct,
  accountDeletionVerdict,
  deletionBlockerSchema,
} from "@auction/identity-contracts";
import type { ReauthRequired } from "./account-contact.service.js";
import type { ProductDeletionEligibilityProbe } from "./account-deletion.ports.js";
import type { IdentityOperationsService } from "./identity-operations.service.js";
import { RecentSessionGuard } from "./recent-session-guard.js";

const DAY_MS = 86_400_000;

/** What the daily purge may do with one person whose grace period has ended. */
export type PurgeEligibility =
  | { state: "clear" }
  | { state: "blocked"; blockers: DeletionBlocker[] }
  | { state: "unavailable" };

function readHold(heldAt: Date | null, reasons: unknown): AccountDeletionHold | null {
  if (!heldAt) return null;
  const parsed = deletionBlockerSchema.array().safeParse(reasons);
  return { heldAt: heldAt.toISOString(), reasons: parsed.success ? parsed.data : [] };
}

export type AccountDeletionPorts = {
  operations: Pick<
    IdentityOperationsService,
    "readSecurityStatus" | "markDeletionRequested" | "cancelDeletionRequested" | "listSessions"
  >;
  products: ProductDeletionEligibilityProbe;
  /**
   * The products this environment runs, and so the ones asked. A product left out is not asked
   * at all; a listed product that cannot be reached blocks deletion. Never empty.
   */
  checkedProducts: readonly DeletionEligibilityProduct[];
  /** Tells the person by email; it never throws, so a failed notice cannot undo the change. */
  notices: SecurityNoticePublisher;
  /** Called with the product and the cause when one cannot be asked; deletion is then blocked. */
  onProductUnavailable?: (product: string, error: unknown) => void;
};

/**
 * Deleting an account, decided in one place for every caller.
 *
 * Identity asks each product this environment runs what the person still has in flight there, in
 * parallel, and starts the deletion grace period only when every one answers "nothing". A product that
 * cannot be reached counts as blocking: the alternative is deleting someone's identity while
 * they may still owe a payment or be owed a payout. Eligibility is re-checked at the moment of
 * the request, so the answer a page showed earlier is never trusted.
 *
 * LAX Account (with a step-up and a typed confirmation) and LAX Bid (with its own password
 * step-up) both end up in `requestDeletion`.
 */
export class AccountDeletionService {
  private readonly sessions: RecentSessionGuard;

  constructor(
    private readonly ports: AccountDeletionPorts,
    private readonly now: () => Date = () => new Date(),
  ) {
    // With nothing to ask, every deletion would pass unchecked.
    if (ports.checkedProducts.length === 0) {
      throw new Error("AccountDeletionService needs at least one product to ask");
    }
    this.sessions = new RecentSessionGuard(ports.operations, now);
  }

  /** The combined answer, or null when the person no longer exists. */
  async status(subjectId: string): Promise<AccountDeletionStatus | null> {
    const [security, products] = await Promise.all([
      this.ports.operations.readSecurityStatus(subjectId),
      this.askProducts(subjectId),
    ]);
    if (!security) return null;
    const hold = readHold(security.deletionHeldAt, security.deletionHoldReasons);
    return {
      requestedAt: security.deletionRequestedAt?.toISOString() ?? null,
      products,
      ...(hold ? { hold } : {}),
    };
  }

  /**
   * Asks every checked product the same question that was asked when the person made the request, at
   * the moment of the purge. A product that cannot be reached is reported as unavailable, not
   * as clear: the purge then waits a day instead of erasing someone it could not check.
   */
  async checkPurgeEligibility(subjectId: string): Promise<PurgeEligibility> {
    const products = await this.askProducts(subjectId);
    const blockers = products.flatMap((product) => product.blockers);
    if (blockers.length > 0) return { state: "blocked", blockers };
    if (products.some((product) => product.state === "unavailable")) {
      return { state: "unavailable" };
    }
    return { state: "clear" };
  }

  /** Starts the grace period if nothing is in the way. No step-up: callers apply their own. */
  async requestDeletion(subjectId: string): Promise<AccountDeletionOutcome | null> {
    const status = await this.status(subjectId);
    if (!status) return null;
    const verdict = accountDeletionVerdict(status);
    if (verdict === "requested" && status.requestedAt) {
      return { outcome: "already_requested", requestedAt: status.requestedAt };
    }
    if (verdict !== "eligible") return { outcome: "not_eligible", status };
    const requestedAt = await this.ports.operations.markDeletionRequested(subjectId);
    await this.ports.notices.notify({
      kind: "account_deletion_requested",
      userId: subjectId,
      at: this.now(),
      effectiveAt: new Date(requestedAt.getTime() + ACCOUNT_DELETION_GRACE_DAYS * DAY_MS),
    });
    return { outcome: "requested", requestedAt: requestedAt.toISOString() };
  }

  /** Account's request: needs a sign-in from the last few minutes. */
  async requestDeletionWithStepUp(
    subjectId: string,
    currentSessionId: string,
  ): Promise<ReauthRequired | { ok: true; outcome: AccountDeletionOutcome | null }> {
    if (!(await this.sessions.findRecent(subjectId, currentSessionId))) {
      return { ok: false, reason: "reauth_required" };
    }
    return { ok: true, outcome: await this.requestDeletion(subjectId) };
  }

  /**
   * Cancels a deletion during the grace period. It only restores the status quo, so a live
   * sign-in is enough; it does nothing (and publishes nothing) when none was requested.
   */
  async cancelDeletion(
    subjectId: string,
    currentSessionId: string,
  ): Promise<ReauthRequired | { ok: true; outcome: "cancelled" | "not_requested" }> {
    if (!(await this.sessions.findLive(subjectId, currentSessionId))) {
      return { ok: false, reason: "reauth_required" };
    }
    return { ok: true, outcome: await this.cancelForSubject(subjectId) };
  }

  /**
   * Cancels for a caller that has already authenticated the person (LAX Bid also uses this).
   * The confirmation email goes out only when a request was actually pending.
   */
  async cancelForSubject(subjectId: string): Promise<"cancelled" | "not_requested"> {
    const security = await this.ports.operations.readSecurityStatus(subjectId);
    if (!security?.deletionRequestedAt) return "not_requested";
    await this.ports.operations.cancelDeletionRequested(subjectId);
    await this.ports.notices.notify({
      kind: "account_deletion_cancelled",
      userId: subjectId,
      at: this.now(),
    });
    return "cancelled";
  }

  private askProducts(subjectId: string): Promise<AccountDeletionProduct[]> {
    return Promise.all(
      this.ports.checkedProducts.map(async (product): Promise<AccountDeletionProduct> => {
        try {
          const answer = await this.ports.products.check(product, subjectId);
          return {
            product,
            state: answer.blockers.length > 0 ? "blocked" : "clear",
            blockers: answer.blockers,
          };
        } catch (error) {
          this.ports.onProductUnavailable?.(product, error);
          return { product, state: "unavailable", blockers: [] };
        }
      }),
    );
  }
}
