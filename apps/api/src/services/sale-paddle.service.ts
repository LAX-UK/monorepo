import type {
  EnsureSalePaddleInput,
  ISalePaddleAssigner,
  ISalePaddleFailureReporter,
  SalePaddleHeld,
} from "@auction/bidding-runtime";
import type {
  IAutomaticSalePaddleWriter,
  ISaleChannelReader,
  ISalePaddleStandingReader,
  SalePaddleStanding,
} from "@auction/persistence/interfaces";
import { saleModeAllowsBidding } from "@auction/validators";
import { memberMayRegisterForSale } from "../lib/sale-registration-policy.js";
import type { IDomainEventSink } from "./domain-event-sink.js";
import { type PaddleAssignmentTrigger, publishPaddleAssigned } from "./paddle-events.js";
import { paddleAssignmentTotal, recordPaddleAllocation } from "./paddle-metrics.js";

/** A row lock (the bidder's profile, say) may be waited for this long; the sale's paddle lock never is. */
export const AUTOMATIC_PADDLE_LOCK_TIMEOUT_MS = 300;
/** The longest any statement of the automatic assignment may run. */
export const AUTOMATIC_PADDLE_STATEMENT_TIMEOUT_MS = 1_500;

/** Tells open lot pages the lot's bid history changed: a paddle now labels bids it did not before. */
export interface ILotHistoryRefresh {
  historyChanged(lotId: string): Promise<void>;
}

export type SalePaddleSkipReason =
  | "sale_not_found"
  | "sale_not_open"
  | "no_web_bidding"
  | "atg_sale"
  | "not_a_member"
  | "registration_required"
  | "registration_decided"
  | "already_assigned"
  | "sale_busy";

export type EnsureSalePaddleResult =
  | { status: "assigned"; paddleNumber: number; saleId: string }
  | {
      status: "skipped";
      /** The sale, when the read found it. */
      saleId?: string;
      reason: SalePaddleSkipReason;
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

const DEFAULT_LIMITS = {
  lockTimeoutMs: AUTOMATIC_PADDLE_LOCK_TIMEOUT_MS,
  statementTimeoutMs: AUTOMATIC_PADDLE_STATEMENT_TIMEOUT_MS,
};

/**
 * Gives a bidder who needs no registration their paddle for a sale, through an automatic
 * registration row, once they have committed to bidding in it. It runs after the bid is saved,
 * never inside it, and never waits for the sale's paddle lock.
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
    private readonly limits = DEFAULT_LIMITS,
    /** Where a sale's selling platform is read, so a sale run on ATG is never given paddles here. */
    private readonly channels: Pick<ISaleChannelReader, "getSaleOwnership"> | null = null,
    /** Told, once a paddle is given on a lot, to have open lot pages re-read the lot's bid history. */
    private readonly refresh: ILotHistoryRefresh | null = null,
    /** What the event and the metrics say made the number: a bid, or the backfill. */
    private readonly trigger: PaddleAssignmentTrigger = "automatic",
  ) {}

  async assign(input: EnsureSalePaddleInput): Promise<SalePaddleHeld | undefined> {
    const result = await this.ensureSalePaddle(input);
    const holds =
      result.status === "assigned" ||
      (result.status === "skipped" && result.reason === "already_assigned");
    return holds && result.saleId ? { saleId: result.saleId } : undefined;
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
    if (!standing) return { status: "skipped", reason: "sale_not_found" };
    const skipped = automaticPaddleSkipReason(standing);
    if (skipped) return { status: "skipped", reason: skipped, saleId: standing.saleId };
    if (await this.runsOnAtg(standing.saleId)) {
      return { status: "skipped", reason: "atg_sale", saleId: standing.saleId };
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
            trigger: this.trigger,
            actorUserId: null,
          }),
      );
      const elapsed = Date.now() - started;
      if (written.outcome === "skipped") {
        recordPaddleAllocation(
          this.trigger,
          written.reason === "sale_busy" ? "skipped_busy" : "kept",
          elapsed,
        );
        return { status: "skipped", reason: written.reason, saleId: standing.saleId };
      }
      recordPaddleAllocation(this.trigger, "assigned", elapsed);
      await this.announce(input.lotId);
      return { status: "assigned", paddleNumber: written.paddleNumber, saleId: standing.saleId };
    } catch (cause) {
      throw new SalePaddleEnsureError(standing.saleId, { cause });
    }
  }

  /** Open pages read paddles at read time, so they are told to read the history again. */
  private async announce(lotId: string | null | undefined): Promise<void> {
    if (!lotId || !this.refresh) return;
    try {
      await this.refresh.historyChanged(lotId);
    } catch {
      // The paddle is given; the next bid or page load shows it. Telling pages is a courtesy.
    }
  }

  private async runsOnAtg(saleId: string): Promise<boolean> {
    if (!this.channels) return false;
    return (await this.channels.getSaleOwnership(saleId))?.sellingPlatform === "atg";
  }
}

/**
 * Why this bidder gets no automatic paddle, or null when they should. The one rule for every path
 * that gives a paddle to a bidder who needs no registration: a bid, and the backfill.
 */
export function automaticPaddleSkipReason(
  standing: SalePaddleStanding,
): Exclude<SalePaddleSkipReason, "sale_not_found" | "atg_sale" | "sale_busy"> | null {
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

/** Records a failed assignment (a metric, a log line, one Sentry issue per sale) or a dropped one (a metric). */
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
    failed({ input, error }) {
      paddleAssignmentTotal.inc({ outcome: "failed", trigger: "automatic" });
      const saleKey =
        error instanceof SalePaddleEnsureError
          ? error.saleId
          : (input.saleId ?? (input.lotId ? `lot:${input.lotId}` : "unknown"));
      const fields = {
        event: SALE_PADDLE_ENSURE_FAILED,
        saleKey,
        lotId: input.lotId ?? null,
        error: String(error instanceof Error && error.cause !== undefined ? error.cause : error),
      };
      deps.log.error(fields, SALE_PADDLE_ENSURE_FAILED);
      deps.captureMessage(SALE_PADDLE_ENSURE_FAILED, {
        level: "error",
        fingerprint: [SALE_PADDLE_ENSURE_FAILED, saleKey],
        tags: { alert: SALE_PADDLE_ENSURE_FAILED },
        extra: fields,
      });
    },
    dropped() {
      paddleAssignmentTotal.inc({ outcome: "dropped_busy", trigger: "automatic" });
    },
  };
}
