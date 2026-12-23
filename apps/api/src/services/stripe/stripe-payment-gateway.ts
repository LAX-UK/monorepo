import type { IPaymentCheckoutSessionStore } from "@auction/persistence/interfaces";
import Stripe from "stripe";
import type { Env } from "../../env.js";
import type { IStripeClientFactory } from "../../lib/stripe-client.js";
import { executeWithStripeRetries } from "../../lib/stripe-retries.js";
import { buildStripeCheckoutCustomText } from "../payment/stripe-checkout-product-display.js";
import type { IRefundSourceGuard } from "./refund-source-guard.js";
import type {
  CreateBankTransferCheckoutSessionInput,
  CreateCheckoutSessionInput,
  CreateCheckoutSessionResult,
} from "./stripe-checkout-session.types.js";

/**
 * What a refund is made against: the charge, or, for money that arrived without a recorded charge
 * (held money), the PaymentIntent that took it.
 */
export type StripeRefundSource =
  | { chargeId: string; paymentIntentId?: undefined }
  | { paymentIntentId: string; chargeId?: undefined };

/** The Stripe parameter that names what is refunded: the charge, else the PaymentIntent. */
function refundTarget(source: StripeRefundSource): { charge: string } | { payment_intent: string } {
  return source.chargeId !== undefined
    ? { charge: source.chargeId }
    : { payment_intent: source.paymentIntentId };
}

export type StripeRefundInput = StripeRefundSource & {
  /** Amount in smallest currency unit (e.g. pence). Omit for full refund. */
  amount?: number;
  reason?: Stripe.RefundCreateParams["reason"];
  /**
   * The invoice's payment, for a charge that settled several invoices: it goes on the refund so
   * the refund webhook knows which invoice it belongs to, and into the idempotency key so equal
   * refunds on two invoices of one charge stay distinct.
   */
  paymentId?: string;
  /**
   * The courier quote, for a refund of the delivery charged in the payment: the refund webhook
   * attributes it to the delivery and never to an invoice, so no seller payout is clawed back.
   * Takes the place of `paymentId` in the refund's metadata.
   */
  deliveryQuoteId?: string;
  /**
   * Which of several part refunds of one payment this is (the amount already returned), so two
   * part refunds of the same amount are two refunds, not one repeated.
   */
  sequence?: number;
  /**
   * The staff courier refund request this refund carries out (`payment_group_delivery_refund`),
   * with `deliveryQuoteId`. It goes on the refund's metadata, and it alone makes the idempotency
   * key: a retry of the same request is the same refund, and every new request (one after a
   * failed or cancelled refund too) is a new one.
   */
  deliveryRefundId?: string;
};

export type StripeRefundGatewayResult =
  | {
      kind: "created";
      refundId: string;
      /** Stripe's status for the refund: only `succeeded` has returned the money yet. */
      status: string;
      amountPence: number;
      /** The charge the refund went against; known when the refund was made by PaymentIntent. */
      chargeId?: string | null;
    }
  | { kind: "already_refunded" };

export type {
  CreateBankTransferCheckoutSessionInput,
  CreateCheckoutSessionInput,
  CreateCheckoutSessionResult,
  StripeCheckoutLineItem,
} from "./stripe-checkout-session.types.js";

export interface IStripeCheckoutGateway {
  isConfigured(): boolean;
  createCardCheckoutSession(
    input: CreateCheckoutSessionInput,
  ): Promise<CreateCheckoutSessionResult>;
  createBankTransferCheckoutSession(
    input: CreateBankTransferCheckoutSessionInput,
  ): Promise<CreateCheckoutSessionResult>;
  retrievePaymentIntent(paymentIntentId: string): Promise<Stripe.PaymentIntent>;
  retrieveCheckoutSession(sessionId: string): Promise<Stripe.Checkout.Session>;
  /**
   * Closes one Checkout session; one already closed or completed is left as it is. Returns the
   * session's status once done ("expired" only when it is closed; "complete" when the buyer
   * finished it first), or null when Stripe is not configured.
   */
  expireCheckoutSession(sessionId: string): Promise<Stripe.Checkout.Session["status"]>;
  /** Cancels a PaymentIntent; one already cancelled, or gone, is left as it is. */
  cancelPaymentIntent(paymentIntentId: string): Promise<void>;
  findChargeIdForPayment(paymentId: string): Promise<string | null>;
  /** Expire open Checkout sessions and cancel a cancellable PaymentIntent for this payment. */
  revokeOpenCheckoutForPayment(
    paymentId: string,
    paymentIntentId: string | null | undefined,
  ): Promise<void>;
}

export interface IStripeCaptureRefundGateway {
  isConfigured(): boolean;
  capturePaymentIntent(paymentIntentId: string): Promise<Stripe.PaymentIntent>;
  createRefund(input: StripeRefundInput): Promise<StripeRefundGatewayResult>;
}

export interface IStripePaymentGateway
  extends IStripeCheckoutGateway,
    IStripeCaptureRefundGateway {}

export class StripePaymentGateway implements IStripePaymentGateway {
  private readonly stripeFactory: IStripeClientFactory;

  constructor(
    _env: Pick<Env, "STRIPE_SECRET_KEY">,
    stripeFactory: IStripeClientFactory,
    /**
     * Every Checkout session opened for an invoice. A card session has no payment intent until
     * the buyer confirms it, so this ledger is the only way to find the ones still open.
     */
    private readonly checkoutSessions: Pick<
      IPaymentCheckoutSessionStore,
      "listSessions" | "markClosed"
    > | null = null,
    /**
     * Refuses a refund of a bank transfer whose sending account Stripe did not report. Every
     * caller refunds through `createRefund`, so the check is made here once, never per caller.
     */
    private readonly refundSources: IRefundSourceGuard | null = null,
  ) {
    this.stripeFactory = stripeFactory;
  }

  private get stripe() {
    return this.stripeFactory.get();
  }

  isConfigured(): boolean {
    return this.stripe !== null;
  }

  async capturePaymentIntent(paymentIntentId: string): Promise<Stripe.PaymentIntent> {
    const stripe = this.stripe;
    if (!stripe) {
      throw new Error("StripePaymentGateway: capture called while not configured");
    }
    return executeWithStripeRetries(async () => {
      try {
        return await stripe.paymentIntents.capture(
          paymentIntentId,
          {},
          { idempotencyKey: `capture:${paymentIntentId}` },
        );
      } catch (err) {
        if (
          err instanceof Stripe.errors.StripeError &&
          err.code === "payment_intent_unexpected_state"
        ) {
          const pi = await stripe.paymentIntents.retrieve(paymentIntentId);
          if (pi.status === "succeeded") {
            return pi;
          }
        }
        throw err;
      }
    });
  }

  async createRefund(input: StripeRefundInput): Promise<StripeRefundGatewayResult> {
    const stripe = this.stripe;
    if (!stripe) {
      throw new Error("StripePaymentGateway: refund called while not configured");
    }
    // Before anything is made: a bank transfer from an unknown account is never refunded here.
    await this.refundSources?.assertKnown(input);
    const step = input.sequence === undefined ? "" : `:${input.sequence}`;
    // The charge when there is one; a PaymentIntent keeps its own prefix so the two never collide.
    const source = input.chargeId ?? `pi:${input.paymentIntentId}`;
    const idempotencyKey = input.deliveryRefundId
      ? `refund:${source}:delivery-refund:${input.deliveryRefundId}`
      : input.deliveryQuoteId
        ? `refund:${source}:delivery:${input.deliveryQuoteId}:${input.amount ?? "full"}${step}`
        : input.paymentId
          ? `refund:${source}:${input.paymentId}:${input.amount ?? "full"}${step}`
          : `refund:${source}:${input.amount ?? "full"}${step}`;
    return executeWithStripeRetries(async () => {
      try {
        const params: Stripe.RefundCreateParams = {
          ...refundTarget(input),
          reason: input.reason ?? "requested_by_customer",
        };
        if (input.amount !== undefined) {
          params.amount = input.amount;
        }
        if (input.deliveryQuoteId) {
          params.metadata = input.deliveryRefundId
            ? { deliveryQuoteId: input.deliveryQuoteId, deliveryRefundId: input.deliveryRefundId }
            : { deliveryQuoteId: input.deliveryQuoteId };
        } else if (input.paymentId) {
          params.metadata = { paymentId: input.paymentId };
        }
        const refund = await stripe.refunds.create(params, { idempotencyKey });
        return {
          kind: "created",
          refundId: refund.id,
          status: refund.status ?? "",
          amountPence: refund.amount,
          chargeId: typeof refund.charge === "string" ? refund.charge : (refund.charge?.id ?? null),
        };
      } catch (err) {
        if (err instanceof Stripe.errors.StripeError && err.code === "charge_already_refunded") {
          return { kind: "already_refunded" };
        }
        throw err;
      }
    });
  }

  async createCardCheckoutSession(
    input: CreateCheckoutSessionInput,
  ): Promise<CreateCheckoutSessionResult> {
    const stripe = this.stripe;
    if (!stripe) {
      throw new Error("StripePaymentGateway: card checkout called while not configured");
    }
    return executeWithStripeRetries(async () => {
      const session = await stripe.checkout.sessions.create(
        this.buildCheckoutSessionParams(input, "card", {
          customer_email: input.buyerEmail,
        }),
        {
          idempotencyKey: input.idempotencyKey ?? `checkout:card:payment:${input.paymentId}`,
        },
      );
      return this.toCheckoutResult(session);
    });
  }

  async createBankTransferCheckoutSession(
    input: CreateBankTransferCheckoutSessionInput,
  ): Promise<CreateCheckoutSessionResult> {
    const stripe = this.stripe;
    if (!stripe) {
      throw new Error("StripePaymentGateway: bank checkout called while not configured");
    }
    return executeWithStripeRetries(async () => {
      const session = await stripe.checkout.sessions.create(
        this.buildCheckoutSessionParams(input, "gb_bank_transfer", {
          customer: input.stripeCustomerId,
          payment_method_types: ["customer_balance"],
          payment_method_options: {
            customer_balance: {
              funding_type: "bank_transfer",
              bank_transfer: {
                type: "gb_bank_transfer",
              },
            },
          },
        }),
        {
          idempotencyKey: input.idempotencyKey ?? `checkout:bank:payment:${input.paymentId}`,
        },
      );
      return this.toCheckoutResult(session);
    });
  }

  private buildCheckoutSessionParams(
    input: CreateCheckoutSessionInput,
    checkoutRail: "card" | "gb_bank_transfer",
    extra: Stripe.Checkout.SessionCreateParams,
  ): Stripe.Checkout.SessionCreateParams {
    return {
      mode: "payment",
      locale: "en-GB",
      line_items: input.lineItems.map((item) => ({
        quantity: 1,
        price_data: {
          currency: input.currency.toLowerCase(),
          unit_amount: item.unitAmountCents,
          product_data: {
            name: item.name,
            ...(item.description ? { description: item.description } : {}),
            ...(item.images?.length ? { images: item.images } : {}),
            metadata: {
              lotId: input.lotId,
              paymentId: input.paymentId,
              ...item.metadata,
            },
          },
        },
      })),
      custom_text: buildStripeCheckoutCustomText(),
      metadata: {
        paymentId: input.paymentId,
        lotId: input.lotId,
        checkoutRail,
      },
      payment_intent_data: {
        description: input.paymentIntentDescription,
        statement_descriptor_suffix: input.statementDescriptorSuffix,
        receipt_email: input.buyerEmail,
        metadata: {
          paymentId: input.paymentId,
          lotId: input.lotId,
          checkoutRail,
        },
      },
      success_url: input.successUrl,
      cancel_url: input.cancelUrl,
      ...extra,
    };
  }

  private toCheckoutResult(session: Stripe.Checkout.Session): CreateCheckoutSessionResult {
    if (!session.url) {
      throw new Error("Stripe Checkout session missing url");
    }
    const paymentIntentId =
      typeof session.payment_intent === "string"
        ? session.payment_intent
        : (session.payment_intent?.id ?? null);
    return { sessionId: session.id, url: session.url, paymentIntentId };
  }

  async retrievePaymentIntent(paymentIntentId: string): Promise<Stripe.PaymentIntent> {
    const stripe = this.stripe;
    if (!stripe) {
      throw new Error("StripePaymentGateway: retrieve PI called while not configured");
    }
    return executeWithStripeRetries(() => stripe.paymentIntents.retrieve(paymentIntentId));
  }

  async retrieveCheckoutSession(sessionId: string): Promise<Stripe.Checkout.Session> {
    const stripe = this.stripe;
    if (!stripe) {
      throw new Error(
        "StripePaymentGateway: retrieve checkout session called while not configured",
      );
    }
    return executeWithStripeRetries(() => stripe.checkout.sessions.retrieve(sessionId));
  }

  async expireCheckoutSession(sessionId: string): Promise<Stripe.Checkout.Session["status"]> {
    const stripe = this.stripe;
    if (!stripe) return null;
    const session = await executeWithStripeRetries(() =>
      stripe.checkout.sessions.retrieve(sessionId),
    );
    if (session.status !== "open") return session.status;
    const expired = await executeWithStripeRetries(() =>
      stripe.checkout.sessions.expire(sessionId),
    );
    return expired.status;
  }

  /**
   * An intent that is already cancelled, or gone, needs nothing. One in any other state (for
   * example processing or succeeded) may still take money, so that failure is raised, not hidden.
   */
  async cancelPaymentIntent(piId: string): Promise<void> {
    const stripe = this.stripe;
    if (!stripe) return;
    try {
      await executeWithStripeRetries(() =>
        stripe.paymentIntents.cancel(piId, {}, { idempotencyKey: `cancel:${piId}` }),
      );
    } catch (err) {
      if (!(err instanceof Stripe.errors.StripeError)) throw err;
      if (err.code === "resource_missing") return;
      if (err.code === "payment_intent_unexpected_state") {
        const current = await executeWithStripeRetries(() => stripe.paymentIntents.retrieve(piId));
        if (current.status === "canceled") return;
      }
      throw err;
    }
  }

  async revokeOpenCheckoutForPayment(
    paymentId: string,
    paymentIntentId: string | null | undefined,
  ): Promise<void> {
    const stripe = this.stripe;
    if (!stripe) return;

    const expireOpenSessionsForIntent = async (piId: string) => {
      const sessions = await executeWithStripeRetries(() =>
        stripe.checkout.sessions.list({ payment_intent: piId, limit: 10 }),
      );
      for (const session of sessions.data) {
        if (session.status !== "open") continue;
        await executeWithStripeRetries(() => stripe.checkout.sessions.expire(session.id));
      }
    };

    const cancelIntentIfOpen = (piId: string) => this.cancelPaymentIntent(piId);

    // Every step is tried, so one that fails never leaves the intent fundable or the other
    // sessions open. The first failure is raised once all have been tried.
    let failure: unknown;
    const attempt = async (step: () => Promise<void>) => {
      try {
        await step();
      } catch (err) {
        failure ??= err;
      }
    };

    // First, so a buyer holding the page of a session that has no intent yet cannot pay it.
    await attempt(() => this.expireRecordedSessions(paymentId));

    if (paymentIntentId) {
      await attempt(() => expireOpenSessionsForIntent(paymentIntentId));
      await attempt(() => cancelIntentIfOpen(paymentIntentId));
    } else {
      await attempt(async () => {
        const intents = await executeWithStripeRetries(() =>
          stripe.paymentIntents.search({
            query: `metadata['paymentId']:'${paymentId}'`,
            limit: 5,
          }),
        );
        for (const pi of intents.data) {
          if (
            pi.status !== "requires_payment_method" &&
            pi.status !== "requires_confirmation" &&
            pi.status !== "requires_action"
          ) {
            continue;
          }
          await attempt(() => expireOpenSessionsForIntent(pi.id));
          await attempt(() => cancelIntentIfOpen(pi.id));
        }
      });
    }
    if (failure) throw failure;
  }

  /**
   * Closes every session of the invoice's ledger that is not yet known closed. One that was
   * completed first is left as it is (it carries money). Every session is tried before the first
   * failure is raised, so one that cannot be closed never leaves the others open.
   */
  private async expireRecordedSessions(paymentId: string): Promise<void> {
    if (!this.checkoutSessions) return;
    const sessions = await this.checkoutSessions.listSessions(paymentId);
    let failure: unknown;
    for (const { stripeSessionId, closedAt } of sessions) {
      if (closedAt) continue;
      try {
        const status = await this.expireCheckoutSession(stripeSessionId);
        if (status === "expired") await this.checkoutSessions.markClosed(stripeSessionId);
      } catch (err) {
        failure ??= err;
      }
    }
    if (failure) throw failure;
  }

  async findChargeIdForPayment(paymentId: string): Promise<string | null> {
    const stripe = this.stripe;
    if (!stripe) return null;
    try {
      const result = await stripe.charges.search({
        query: `metadata['paymentId']:'${paymentId}'`,
        limit: 1,
      });
      const hit = result.data[0];
      if (hit?.id) return hit.id;
    } catch {
      // Search API may be unavailable; fall through.
    }
    try {
      const intents = await stripe.paymentIntents.search({
        query: `metadata['paymentId']:'${paymentId}'`,
        limit: 1,
      });
      const pi = intents.data[0];
      if (!pi?.latest_charge) return null;
      return typeof pi.latest_charge === "string" ? pi.latest_charge : pi.latest_charge.id;
    } catch {
      return null;
    }
  }
}
