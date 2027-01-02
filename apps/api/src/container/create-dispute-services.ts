import type { Database } from "@auction/db";
import type { ITransactionRunner } from "@auction/persistence/interfaces";
import {
  DrizzleAdminDisputeDeskReader,
  DrizzleDisputeCaseRepository,
  DrizzleDisputePayerReader,
  DrizzleDisputePaymentReader,
} from "@auction/persistence/repositories";
import type { IStripeClientFactory } from "../lib/stripe-client.js";
import { tryClaimProcessedStripeEvent } from "../lib/stripe-processed-event.js";
import {
  AdminDisputeDeskService,
  type IDisputeAllocator,
} from "../services/admin/admin-dispute-desk.service.js";
import { DisputeAllocationService } from "../services/disputes/dispute-allocation.service.js";
import { DisputeCaseRecorder } from "../services/disputes/dispute-case-recorder.js";
import { DisputeLineEffects } from "../services/disputes/dispute-line-effects.js";
import { DisputedChargePayerResolver } from "../services/disputes/disputed-charge-payer.js";
import { StripeShopChargeCheck } from "../services/disputes/shop-charge-check.js";
import type { IDomainEventSink } from "../services/domain-event-sink.js";
import type { IAdminDisputeDeskService } from "../services/interfaces/admin-routes/admin-compliance-routes.js";
import type { IPayoutAdjustmentService } from "../services/interfaces/payout-adjustment.js";
import { PAYMENT_WEBHOOK_EVENT_SOURCE } from "../services/stripe-webhook/payment-webhook-types.js";
import type { IChargeRefundsReader } from "../services/stripe/stripe-charge-refunds.js";

export type CreateDisputeServicesInput = {
  db: Database;
  transactionRunner: ITransactionRunner;
  payoutAdjustments: IPayoutAdjustmentService;
  events: IDomainEventSink;
};

export type CreateDisputeAllocationInput = CreateDisputeServicesInput & {
  /** Reads the disputed charge from Stripe, to learn who paid it. */
  charges: Pick<IChargeRefundsReader, "retrieveCharge">;
};

function createDisputeLineEffects(input: CreateDisputeServicesInput) {
  return new DisputeLineEffects({
    cases: new DrizzleDisputeCaseRepository(input.db),
    payoutAdjustments: input.payoutAdjustments,
    events: input.events,
  });
}

/** Dispute cases: the recorder behind Stripe's dispute webhooks. */
export function createDisputeCaseRecorder(
  input: CreateDisputeServicesInput & { stripeClientFactory: IStripeClientFactory },
): DisputeCaseRecorder {
  const cases = new DrizzleDisputeCaseRepository(input.db);
  return new DisputeCaseRecorder({
    transactionRunner: input.transactionRunner,
    claims: {
      claim: async (tx, eventId) =>
        (await tryClaimProcessedStripeEvent(tx, eventId, PAYMENT_WEBHOOK_EVENT_SOURCE)).claimed,
    },
    cases,
    payments: new DrizzleDisputePaymentReader(),
    effects: createDisputeLineEffects(input),
    shopCharges: new StripeShopChargeCheck((paymentIntentId) =>
      input.stripeClientFactory.require().paymentIntents.retrieve(paymentIntentId),
    ),
    events: input.events,
  });
}

/** The finance team's allocation of a dispute across the invoices it falls on. */
export function createDisputeAllocationService(
  input: CreateDisputeAllocationInput,
): DisputeAllocationService {
  return new DisputeAllocationService({
    transactionRunner: input.transactionRunner,
    cases: new DrizzleDisputeCaseRepository(input.db),
    payments: new DrizzleDisputePaymentReader(),
    chargePayers: new DisputedChargePayerResolver(new DrizzleDisputePayerReader(), input.charges),
    effects: createDisputeLineEffects(input),
    events: input.events,
  });
}

/** The Disputes screen of Bid admin: its list and case reads, and the allocation. */
export function createAdminDisputeDesk(input: {
  db: Database;
  allocator: IDisputeAllocator;
}): IAdminDisputeDeskService {
  return new AdminDisputeDeskService(new DrizzleAdminDisputeDeskReader(input.db), input.allocator);
}
