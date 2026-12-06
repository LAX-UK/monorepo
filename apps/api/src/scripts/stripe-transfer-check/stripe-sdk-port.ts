import type Stripe from "stripe";
import type { MoneyPosition, TransferCheckPort, TransferRequest, TransferView } from "./port.js";

/** Stripe's documented test values for a connected account; nothing here is real data. */
const TEST_ACCOUNT_PARAMS: Stripe.AccountCreateParams = {
  type: "custom",
  country: "GB",
  email: "transfer-check@example.com",
  business_type: "individual",
  capabilities: { transfers: { requested: true } },
  business_profile: {
    mcc: "5734",
    url: "https://accessible.stripe.com",
    product_description: "Test-mode transfer check",
  },
  individual: {
    first_name: "Jenny",
    last_name: "Rosen",
    email: "transfer-check@example.com",
    phone: "000 000 0000",
    dob: { day: 1, month: 1, year: 1901 },
    address: {
      line1: "address_full_match",
      city: "London",
      postal_code: "EC1A 1BB",
      country: "GB",
    },
  },
  external_account: {
    object: "bank_account",
    country: "GB",
    currency: "gbp",
    routing_number: "108800",
    account_number: "00012345",
  },
};

const CURRENCY = "gbp";

function sumGbp(entries: readonly { currency: string; amount: number }[] | undefined): number {
  return (entries ?? [])
    .filter((e) => e.currency === CURRENCY)
    .reduce((sum, e) => sum + e.amount, 0);
}

function toTransferView(t: Stripe.Transfer): TransferView {
  return { id: t.id, amount: t.amount, amountReversed: t.amount_reversed, reversed: t.reversed };
}

export class StripeSdkTransferCheckPort implements TransferCheckPort {
  constructor(
    private readonly stripe: Stripe,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async assertTestMode(): Promise<void> {
    const balance = await this.stripe.balance.retrieve();
    if (balance.livemode) {
      throw new Error("stripe_transfer_check_refused: the key belongs to live mode.");
    }
  }

  async createConnectedAccount(idempotencyKey: string): Promise<{ id: string }> {
    const account = await this.stripe.accounts.create(
      {
        ...TEST_ACCOUNT_PARAMS,
        tos_acceptance: {
          date: Math.floor(this.now().getTime() / 1000),
          ip: "127.0.0.1",
        },
      },
      { idempotencyKey },
    );
    return { id: account.id };
  }

  async createCharge(amount: number, idempotencyKey: string): Promise<{ chargeId: string }> {
    const intent = await this.stripe.paymentIntents.create(
      {
        amount,
        currency: CURRENCY,
        payment_method: "pm_card_bypassPending",
        confirm: true,
        automatic_payment_methods: { enabled: true, allow_redirects: "never" },
        description: "Test-mode transfer check",
      },
      { idempotencyKey },
    );
    const charge = intent.latest_charge;
    const chargeId = typeof charge === "string" ? charge : charge?.id;
    if (!chargeId) {
      throw new Error(`The test payment ended as ${intent.status} with no charge.`);
    }
    return { chargeId };
  }

  async refundCharge(
    chargeId: string,
    amount: number,
    idempotencyKey: string,
  ): Promise<{ status: string }> {
    const refund = await this.stripe.refunds.create(
      { charge: chargeId, amount },
      { idempotencyKey },
    );
    return { status: refund.status ?? "unknown" };
  }

  async createTransfer(request: TransferRequest): Promise<TransferView> {
    const transfer = await this.stripe.transfers.create(
      {
        amount: request.amount,
        currency: CURRENCY,
        destination: request.destination,
        source_transaction: request.sourceCharge,
        transfer_group: request.transferGroup,
      },
      { idempotencyKey: request.idempotencyKey },
    );
    return toTransferView(transfer);
  }

  async reverseTransfer(
    transferId: string,
    amount: number,
    idempotencyKey: string,
  ): Promise<{ amount: number }> {
    const reversal = await this.stripe.transfers.createReversal(
      transferId,
      { amount },
      { idempotencyKey },
    );
    return { amount: reversal.amount };
  }

  async getTransfer(transferId: string): Promise<TransferView> {
    return toTransferView(await this.stripe.transfers.retrieve(transferId));
  }

  async balance(connectedAccountId?: string): Promise<MoneyPosition> {
    const balance = await this.stripe.balance.retrieve(
      {},
      connectedAccountId ? { stripeAccount: connectedAccountId } : undefined,
    );
    return { available: sumGbp(balance.available), pending: sumGbp(balance.pending) };
  }

  async deleteConnectedAccount(accountId: string): Promise<void> {
    await this.stripe.accounts.del(accountId);
  }
}
