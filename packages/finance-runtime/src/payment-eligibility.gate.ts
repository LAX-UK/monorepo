import {
  type PaymentEligibility,
  type SelfServiceActorKycStatus,
  paymentEligibility,
} from "@auction/domain";
import type {
  IAmlHoldStore,
  IBidActorEligibilityReader,
  ILegalEntityRepository,
} from "@auction/persistence/interfaces";

/** Asks the domain rule whether the buyer account may pay now (single invoice or several). */
export interface IPaymentEligibilityGate {
  check(input: { payerUserId: string; buyerLegalEntityId: string }): Promise<PaymentEligibility>;
}

/**
 * Why money for this payer must not be captured now. It is the account rule plus the compliance
 * holds, which stay out of {@link PaymentEligibility}: a buyer is never told they are on an AML hold.
 */
export type PaymentCaptureBlock =
  | Exclude<PaymentEligibility, { kind: "payable" }>
  | { kind: "held"; reason: "aml_hold" };

/**
 * The check made when money arrives (and when open checkouts are swept), so a hold placed after a
 * checkout opened still stops the capture. Null means the money may be captured.
 */
export interface IPaymentCaptureGate {
  captureBlock(input: {
    payerUserId: string;
    buyerLegalEntityId: string;
    /** Others the payment settles for (the lot's winner); a hold on any of them blocks it. */
    alsoUserIds?: readonly (string | null | undefined)[];
  }): Promise<PaymentCaptureBlock | null>;
}

export type PaymentEligibilityGateOptions = {
  /**
   * Personal payers must be verified even when no identity provider is configured (wherever
   * payments are live, see {@link paymentsAreLive}):
   * without one nobody can be verified, so their invoices are held rather than paid unchecked.
   */
  identityRequired?: boolean;
  /** Where an AML hold or sanctions block is read; `captureBlock` throws without it (fails closed). */
  amlHolds?: Pick<IAmlHoldStore, "getHold">;
};

/**
 * Reads the facts for {@link paymentEligibility}. A read that fails throws, so the payment fails
 * rather than going ahead unchecked. The API and the worker use this one gate.
 */
export class PaymentEligibilityGate implements IPaymentEligibilityGate, IPaymentCaptureGate {
  constructor(
    private readonly accounts: Pick<ILegalEntityRepository, "findById">,
    /** The payer's identity check; null where no identity provider is configured to verify it. */
    private readonly identity: Pick<IBidActorEligibilityReader, "findBidActorEligibility"> | null,
    private readonly options: PaymentEligibilityGateOptions = {},
  ) {}

  async check(input: {
    payerUserId: string;
    buyerLegalEntityId: string;
  }): Promise<PaymentEligibility> {
    const account = await this.accounts.findById(input.buyerLegalEntityId);
    if (!account) throw new Error("payment_buyer_account_not_found");
    return paymentEligibility({
      accountKind: account.kind,
      accountStatus: account.status,
      payerKycStatus:
        account.kind === "individual" ? await this.payerKycStatus(input.payerUserId) : null,
    });
  }

  async captureBlock(input: {
    payerUserId: string;
    buyerLegalEntityId: string;
    alsoUserIds?: readonly (string | null | undefined)[];
  }): Promise<PaymentCaptureBlock | null> {
    // Fail closed: a gate built without the hold store must not decide a capture, or compliance
    // holds would be skipped silently.
    if (!this.options.amlHolds) throw new Error("payment_capture_gate_aml_holds_missing");
    const eligibility = await this.check(input);
    if (eligibility.kind !== "payable") return eligibility;
    const subjects = new Set([input.payerUserId, ...(input.alsoUserIds ?? [])]);
    for (const userId of subjects) {
      if (userId && (await this.hasAmlHold(userId))) return { kind: "held", reason: "aml_hold" };
    }
    return null;
  }

  private async hasAmlHold(userId: string): Promise<boolean> {
    const hold = await this.options.amlHolds?.getHold(userId);
    return Boolean(hold && hold.status !== "none");
  }

  private async payerKycStatus(payerUserId: string): Promise<SelfServiceActorKycStatus | null> {
    if (!this.identity) return this.options.identityRequired ? "unverified" : null;
    return (await this.identity.findBidActorEligibility(payerUserId))?.kycStatus ?? "unverified";
  }
}

/** What decides whether a deployment takes real payments. */
export type PaymentsLiveEnv = {
  NODE_ENV?: string | undefined;
  /** The deployment environment flag, decoupled from NODE_ENV. */
  APP_ENV?: string | undefined;
  STRIPE_SECRET_KEY?: string | undefined;
};

/**
 * True when this deployment takes real money: a production build, a production deployment
 * (whatever NODE_ENV says), or a live Stripe key. Any one of them is enough.
 */
export function paymentsAreLive(env: PaymentsLiveEnv): boolean {
  return (
    env.NODE_ENV === "production" ||
    env.APP_ENV === "production" ||
    (env.STRIPE_SECRET_KEY?.trim().startsWith("sk_live_") ?? false)
  );
}

/**
 * The one gate the API and the worker build. Wherever payments are live, a personal payer is
 * held when no identity provider can verify them, never paid unchecked.
 */
export function createPaymentEligibilityGate(input: {
  accounts: Pick<ILegalEntityRepository, "findById">;
  identity: Pick<IBidActorEligibilityReader, "findBidActorEligibility"> | null;
  env: PaymentsLiveEnv;
  amlHolds: Pick<IAmlHoldStore, "getHold">;
}): PaymentEligibilityGate {
  return new PaymentEligibilityGate(input.accounts, input.identity, {
    identityRequired: paymentsAreLive(input.env),
    amlHolds: input.amlHolds,
  });
}
