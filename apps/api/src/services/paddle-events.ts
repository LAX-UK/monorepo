import type { IDomainEventSink } from "./domain-event-sink.js";

/** What made the number change hands. */
export type PaddleAssignmentTrigger =
  | "approval"
  | "check_in"
  | "automatic"
  | "staff_change"
  | "backfill";

type RegistrationIds = {
  saleId: string;
  registrationId: string;
  userId: string;
  buyerLegalEntityId: string;
};

const BASE = {
  aggregateType: "sale_registration",
  actingLegalEntityId: null,
  schemaVersion: 1,
  producer: "apps/api",
} as const;

/**
 * Records that a bidder's paddle was given or changed. Publish it through a sink bound to the
 * transaction that wrote the number, so the number and its record commit or roll back together.
 */
export async function publishPaddleAssigned(
  events: IDomainEventSink,
  input: RegistrationIds & {
    paddleNumber: number;
    /** The number given up; null unless this replaced one. */
    previousPaddleNumber: number | null;
    trigger: PaddleAssignmentTrigger;
    actorUserId: string | null;
  },
): Promise<void> {
  await events.publish({
    ...BASE,
    aggregateId: input.registrationId,
    eventType: "sale_registration.paddle_assigned",
    actorUserId: input.actorUserId,
    payload: {
      saleId: input.saleId,
      registrationId: input.registrationId,
      userId: input.userId,
      buyerLegalEntityId: input.buyerLegalEntityId,
      paddleNumber: input.paddleNumber,
      previousPaddleNumber: input.previousPaddleNumber,
      trigger: input.trigger,
    },
  });
}

/** Records that the desk marked a checked-in bidder as not arrived. The paddle stays with them. */
export async function publishCheckInUndone(
  events: IDomainEventSink,
  input: RegistrationIds & { paddleNumber: number | null; actorUserId: string },
): Promise<void> {
  await events.publish({
    ...BASE,
    aggregateId: input.registrationId,
    eventType: "sale_registration.check_in_undone",
    actorUserId: input.actorUserId,
    payload: {
      saleId: input.saleId,
      registrationId: input.registrationId,
      userId: input.userId,
      buyerLegalEntityId: input.buyerLegalEntityId,
      paddleNumber: input.paddleNumber,
    },
  });
}
