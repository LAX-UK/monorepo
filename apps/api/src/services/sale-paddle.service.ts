import type {
  EnsureSalePaddleInput,
  ISalePaddleAssigner,
  ISalePaddleFailureReporter,
} from "@auction/bidding-runtime";
import type {
  IAutomaticSalePaddleWriter,
  ISalePaddleStandingReader,
  SalePaddleStanding,
} from "@auction/persistence/interfaces";
import { saleModeAllowsBidding } from "@auction/validators";
import { memberMayRegisterForSale } from "../lib/sale-registration-policy.js";
import type { IDomainEventSink } from "./domain-event-sink.js";
import { publishPaddleAssigned } from "./paddle-events.js";
import { paddleAllocationDurationMs, paddleAssignmentTotal } from "./paddle-metrics.js";

/** Waits this long for the sale's paddle lock: staff approvals and the desk hold it for moments. */
export const AUTOMATIC_PADDLE_LOCK_TIMEOUT_MS = 400;
/** The longest any statement of the automatic assignment may run. */
export const AUTOMATIC_PADDLE_STATEMENT_TIMEOUT_MS = 1_500;

export type EnsureSalePaddleResult =
  | { status: "assigned"; paddleNumber: number }
  | {
      status: "skipped";
      reason:
        | "sale_not_found"
        | "sale_not_open"
        | "no_web_bidding"
        | "not_a_member"
        | "registration_required"
        | "registration_decided"
        | "already_assigned";
    };

/** A failed assignment, carrying the sale it was for so a failure is recorded per sale. */
export class SalePaddleEnsureError extends Error {
  constructor(
    readonly saleId: string,
    options: { cause: unknown },
  ) {
    super("Could not give the bidder a sale paddle", options);
    this.name = "SalePaddleEnsureError";
  }
}

export const SALE_PADDLE_ENSURE_FAILED = "sale_paddle.ensure_failed";

const OPEN_SALE_STATUSES: ReadonlySet<string> = new Set(["scheduled", "active"]);

/**
 * Gives a bidder who needs no registration their paddle for a sale, through an automatic
 * registration row, the first time they commit to bidding in it.
 *
 * The decision is made here, from the sale's mode and the bidder's role, and never relies on a bid
 * gate having run first: where registration is required (buyer agents; every bidder in an
 * in-room-only sale) nothing is created. A row that already exists is left as it is, whatever its
 * status. Registration limits and bid authority are not touched: an automatic row has no limit.
 */
export class SalePaddleService implements ISalePaddleAssigner {
  constructor(
    private readonly standing: ISalePaddleStandingReader,
    private readonly writer: IAutomaticSalePaddleWriter,
    private readonly events: IDomainEventSink,
    private readonly limits = {
      lockTimeoutMs: AUTOMATIC_PADDLE_LOCK_TIMEOUT_MS,
      statementTimeoutMs: AUTOMATIC_PADDLE_STATEMENT_TIMEOUT_MS,
    },
  ) {}

  async assign(input: EnsureSalePaddleInput): Promise<void> {
    await this.ensureSalePaddle(input);
  }

  async ensureSalePaddle(input: EnsureSalePaddleInput): Promise<EnsureSalePaddleResult> {
    const target = input.saleId
      ? { saleId: input.saleId }
      : input.lotId
        ? { lotId: input.lotId }
        : null;
    if (!target) return { status: "skipped", reason: "sale_not_found" };
    const buyer = { userId: input.userId, buyerLegalEntityId: input.buyerLegalEntityId };

    // A bidder who already has what they need costs this one read, however often they bid.
    const standing = await this.standing.find(target, buyer);
    const skipped = standing ? this.skipReason(standing) : "sale_not_found";
    if (!standing || skipped) {
      return { status: "skipped", reason: skipped ?? "sale_not_found" };
    }

    const started = Date.now();
    try {
      const written = await this.writer.ensure(
        { ...buyer, saleId: standing.saleId },
        this.limits,
        (tx, record) =>
          publishPaddleAssigned(this.events.withTx(tx), {
            saleId: record.saleId,
            registrationId: record.registrationId,
            userId: record.userId,
            buyerLegalEntityId: record.buyerLegalEntityId,
            paddleNumber: record.paddleNumber,
            previousPaddleNumber: null,
            trigger: "automatic",
            actorUserId: null,
          }),
      );
      if (written.outcome === "skipped") {
        paddleAssignmentTotal.inc({ outcome: "kept", trigger: "automatic" });
        return { status: "skipped", reason: written.reason };
      }
      paddleAssignmentTotal.inc({ outcome: "assigned", trigger: "automatic" });
      return { status: "assigned", paddleNumber: written.paddleNumber };
    } catch (cause) {
      throw new SalePaddleEnsureError(standing.saleId, { cause });
    } finally {
      paddleAllocationDurationMs.observe({ trigger: "automatic" }, Date.now() - started);
    }
  }

  /** Why this bidder gets no automatic paddle, or null when they should. */
  private skipReason(
    standing: SalePaddleStanding,
  ): Exclude<EnsureSalePaddleResult, { status: "assigned" }>["reason"] | null {
    if (!OPEN_SALE_STATUSES.has(standing.saleStatus)) return "sale_not_open";
    if (!saleModeAllowsBidding(standing.deliveryMode)) return "no_web_bidding";
    if (standing.memberRole == null) return "not_a_member";
    if (memberMayRegisterForSale(standing.memberRole, standing.deliveryMode)) {
      return "registration_required";
    }
    const registration = standing.registration;
    if (!registration) return null;
    // A row made any other way holds someone's decision (or the desk's): it is never touched.
    if (registration.status !== "approved" || registration.origin !== "automatic") {
      return "registration_decided";
    }
    return registration.paddleNumber == null ? null : "already_assigned";
  }
}

/** Records a failed or timed-out assignment: a metric, a log line, and one Sentry issue per sale. */
export function createSalePaddleFailureReporter(deps: {
  log: { error(fields: Record<string, unknown>, message: string): void };
  captureMessage: (
    message: string,
    context: {
      level: "error";
      fingerprint: string[];
      tags: Record<string, string>;
      extra: Record<string, unknown>;
    },
  ) => void;
}): ISalePaddleFailureReporter {
  return {
    failed({ input, reason, error }) {
      paddleAssignmentTotal.inc({ outcome: "failed", trigger: "automatic" });
      const saleKey =
        error instanceof SalePaddleEnsureError
          ? error.saleId
          : (input.saleId ?? (input.lotId ? `lot:${input.lotId}` : "unknown"));
      const fields = {
        event: SALE_PADDLE_ENSURE_FAILED,
        reason,
        saleKey,
        lotId: input.lotId ?? null,
        error: String(error instanceof Error && error.cause !== undefined ? error.cause : error),
      };
      deps.log.error(fields, SALE_PADDLE_ENSURE_FAILED);
      deps.captureMessage(SALE_PADDLE_ENSURE_FAILED, {
        level: "error",
        fingerprint: [SALE_PADDLE_ENSURE_FAILED, saleKey],
        tags: { alert: SALE_PADDLE_ENSURE_FAILED, reason },
        extra: fields,
      });
    },
  };
}
