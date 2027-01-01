import {
  type AccountingDocument,
  type DateMove,
  type DocumentRecord,
  type LifecycleCode,
  type Result,
  type Totals,
  applyLookup,
  asBooked,
  bookTodayMove,
  cancel,
  completeSending,
  escalate,
  expireLease,
  hold,
  ok,
  park,
  parkReasonOf,
  refuse,
  release,
  requeue,
  withhold,
} from "@auction/accounting-domain";
import type { Database } from "@auction/db";
import { accountingDocument, accountingDocumentEvent } from "@auction/db/schema";
import { eq } from "drizzle-orm";
import type {
  AccountingProvider,
  DocumentTransition,
  StoredAccountingDocument,
  TransitionCode,
} from "../interfaces/accounting.js";
import { documentTotals, readDocumentPayload } from "./accounting-document-payload.js";
import {
  type AccountingDocumentRow,
  lifecycleColumns,
  rowToRecord,
  rowToStored,
  rowTotals,
} from "./accounting-document-row.js";

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

/**
 * Every history action: a `DocumentTransition` plus the two the queue and the registry make. A
 * withheld send is an escalation in the history (`historyAction`), with `unsent` in its detail.
 */
export type MoveAction =
  | Exclude<DocumentTransition["action"], "withhold" | "book_today">
  | "start_sending"
  | "created";

export function historyAction(transition: DocumentTransition): MoveAction {
  if (transition.action === "withhold") return "escalate";
  // Sent again with a later date: a requeue in the history, with both days in its detail.
  return transition.action === "book_today" ? "requeue" : transition.action;
}

/** Ask the domain what the transition does; it alone decides what is legal. */
export function decide(
  record: DocumentRecord,
  transition: DocumentTransition,
  nowMs: number,
  expected: Totals,
): Result<DocumentRecord, LifecycleCode> {
  switch (transition.action) {
    case "expire_lease":
      return expireLease(record, nowMs);
    case "complete_sending":
      return completeSending(record, transition.leaseToken, transition.outcome, nowMs, expected);
    case "apply_lookup":
      return applyLookup(record, transition.outcome, nowMs, expected);
    case "escalate":
      return escalate(record, transition.reason);
    case "withhold":
      return withhold(record, transition.leaseToken, transition.reason);
    case "requeue":
    // Whether the date may move is decided with the document (`dateMove`); the record requeues.
    case "book_today":
      return requeue(record);
    case "release":
      return release(record);
    case "park":
      return park(record, transition.reason);
    case "cancel":
      return cancel(record);
    case "hold":
      return hold(record, transition.reason);
  }
}

/**
 * What is worth keeping about a transition's input in its history row (never the lease token).
 * When the provider reports totals (an issued, found or differing document), both its totals and
 * ours are kept, so a difference found on read-back is on record with both sides, to the penny.
 */
export function transitionDetail(
  transition: DocumentTransition,
  expected: Totals,
): Record<string, unknown> {
  switch (transition.action) {
    case "complete_sending":
    case "apply_lookup": {
      const outcome = transition.outcome;
      if (!("totals" in outcome)) return { outcome: outcome.status };
      return {
        outcome: outcome.status,
        ...(outcome.status === "differs" ? { reason: outcome.reason } : {}),
        providerTotals: outcome.totals,
        expectedTotals: expected,
      };
    }
    case "escalate":
      return { reason: transition.reason };
    case "book_today":
      return { requestedBy: transition.requestedBy };
    case "requeue":
      return transition.requestedBy === undefined ? {} : { requestedBy: transition.requestedBy };
    case "release":
      return { requestedBy: transition.requestedBy, rebuilt: transition.document !== undefined };
    case "park":
      return { parked: transition.reason };
    case "hold":
      return { reason: transition.reason, held: true };
    case "withhold":
      return { reason: transition.reason, unsent: true };
    default:
      return {};
  }
}

export interface Move {
  readonly action: MoveAction;
  readonly next: DocumentRecord;
  readonly detail: Record<string, unknown>;
  readonly provider?: AccountingProvider;
  /** A release that replaces the parked draft: the rebuilt document's payload and totals. */
  readonly replace?: { readonly payload: Record<string, unknown>; readonly totals: Totals };
  /** The day the document is booked on from now; absent leaves it as it was. */
  readonly bookedOn?: string;
  readonly at: Date;
}

/**
 * Write the new state and its history row inside the caller's transaction, on a row the caller has
 * locked. A move that changes nothing (a lookup that was unavailable) writes nothing.
 */
export async function persistMove(
  tx: Tx,
  row: AccountingDocumentRow,
  before: DocumentRecord,
  move: Move,
): Promise<Result<StoredAccountingDocument, TransitionCode>> {
  if (move.next === before) return rowToStored(row, move.at.getTime());
  const [updated] = await tx
    .update(accountingDocument)
    .set({
      ...lifecycleColumns(move.next),
      // A requeue keeps the last failure; only a failure sets it.
      ...(move.next.status === "failed" ? {} : { lastErrorClass: row.lastErrorClass }),
      ...(move.provider ? { provider: move.provider } : {}),
      ...(move.bookedOn ? { bookedOn: move.bookedOn } : {}),
      ...(move.replace ? { payload: move.replace.payload, ...move.replace.totals } : {}),
      updatedAt: move.at,
    })
    .where(eq(accountingDocument.id, row.id))
    .returning();
  if (!updated) return refuse("not_found", "document vanished while locked");
  await tx.insert(accountingDocumentEvent).values({
    documentId: row.id,
    action: move.action,
    fromState: before.status,
    toState: move.next.status,
    attempts: move.next.attempts,
    detail: move.detail,
    occurredAt: move.at,
  });
  return rowToStored(updated, move.at.getTime());
}

/** Lock one document, read it through the domain, apply a transition and persist it. */
export async function applyLockedTransition(
  tx: Tx,
  row: AccountingDocumentRow,
  transition: DocumentTransition,
  at: Date,
): Promise<Result<StoredAccountingDocument, TransitionCode>> {
  const record = rowToRecord(row, at.getTime());
  if (!record.ok) return refuse("bad_stored_document", record.refusal.message);
  const expected = rowTotals(row);
  const dated = transition.action === "book_today" ? dateMove(row, transition.today, at) : null;
  if (dated && !dated.ok) return dated;
  const next = decide(record.value, transition, at.getTime(), expected);
  if (!next.ok) return next;
  const replace = transition.action === "release" ? replacement(row, transition.document) : null;
  if (replace && !replace.ok) return replace;
  const detail = {
    ...transitionDetail(transition, expected),
    ...(dated ? { previousDate: dated.value.from, bookedOn: dated.value.to } : {}),
  };
  return persistMove(tx, row, record.value, {
    action: historyAction(transition),
    next: next.value,
    detail:
      transition.action === "release"
        ? { ...detail, parked: parkReasonOf(row.needsReviewReason) }
        : transition.action === "hold" && record.value.status === "needs_review"
          ? // Held again for a new reason: the reason it was held for until now stays on record.
            { ...detail, heldBefore: record.value.reason }
          : detail,
    ...(replace?.ok && replace.value ? { replace: replace.value } : {}),
    ...(dated ? { bookedOn: dated.value.to } : {}),
    at,
  });
}

/** The date move "Book on today's date" makes, from the locked row; refused when not offered. */
function dateMove(
  row: AccountingDocumentRow,
  today: string,
  at: Date,
): Result<DateMove, TransitionCode> {
  const stored = rowToStored(row, at.getTime());
  if (!stored.ok) return refuse("bad_stored_document", stored.refusal.message);
  const move = bookTodayMove(stored.value.record, asBooked(stored.value), today);
  return move ? ok(move) : refuse("bad_state", "booking it on today's date is not offered");
}

/**
 * The rebuilt document a release stores in place of the parked draft: read back through the
 * domain's rules, and only for the same product, kind and LAX reference. Null when nothing is
 * replaced.
 */
function replacement(
  row: AccountingDocumentRow,
  document: AccountingDocument | undefined,
): Result<Move["replace"] | null, TransitionCode> {
  if (document === undefined) return ok(null);
  const checked = readDocumentPayload(document, {
    product: row.product,
    kind: row.kind,
    reference: row.laxReference,
  });
  if (!checked.ok) return refuse("bad_stored_document", checked.refusal.message);
  return ok({
    payload: JSON.parse(JSON.stringify(checked.value)) as Record<string, unknown>,
    totals: documentTotals(checked.value),
  });
}
