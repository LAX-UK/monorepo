import type Stripe from "stripe";
import type {
  ChargeRequest,
  ChargeResult,
  MoneyPosition,
  TransferCheckPort,
  TransferRequest,
  TransferView,
} from "./port.js";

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
const FUNDS_POLL_ATTEMPTS = 15;
const FUNDS_POLL_MS = 2_000;

function sumGbp(entries: readonly { currency: string; amount: number }[] | undefined): number {
  return (entries ?? [])
    .filter((e) => e.currency === CURRENCY)
    .reduce((sum, e) => sum + e.amount, 0);
}

function idOf(value: string | { id: string } | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return typeof value === "string" ? value : value.id;
}

function toTransferView(t: Stripe.Transfer): TransferView {
  return {
    id: t.id,
    amount: t.amount,
    amountReversed: t.amount_reversed,
    reversed: t.reversed,
    transferGroup: t.transfer_group ?? null,
    sourceTransaction: idOf(t.source_transaction),
    destinationPayment: idOf(t.destination_payment),
  };
}

export class StripeSdkTransferCheckPort implements TransferCheckPort {
  constructor(
    private readonly stripe: Stripe,
    private readonly runId: string,
    private readonly now: () => Date = () => new Date(),
    private readonly sleep: (ms: number) => Promise<void> = (ms) =>
      new Promise((resolve) => setTimeout(resolve, ms)),
  ) {}

  /** Tags everything the run creates so it can be found and told apart from real data. */
  private get metadata() {
    return { purpose: "transfer-check", runId: this.runId };
  }

  async assertTestMode(): Promise<"test"> {
    const balance = await this.stripe.balance.retrieve();
    // Fails closed: only an explicit `false` counts as test mode.
    if (balance.livemode !== false) {
      throw new Error("stripe_transfer_check_refused: Stripe did not confirm test mode.");
    }
    return "test";
  }

  async createConnectedAccount(idempotencyKey: string): Promise<{ id: string }> {
    const account = await this.stripe.accounts.create(
      {
        ...TEST_ACCOUNT_PARAMS,
        metadata: this.metadata,
        tos_acceptance: {
          date: Math.floor(this.now().getTime() / 1000),
          ip: "127.0.0.1",
        },
      },
      { idempotencyKey },
    );
    return { id: account.id };
  }

  async transfersCapability(accountId: string): Promise<string> {
    const account = await this.stripe.accounts.retrieve(accountId);
    return account.capabilities?.transfers ?? "inactive";
  }

  async createCharge({ amount, funds, idempotencyKey }: ChargeRequest): Promise<ChargeResult> {
    const intent = await this.stripe.paymentIntents.create(
      {
        amount,
        currency: CURRENCY,
        metadata: this.metadata,
        payment_method: funds === "available" ? "pm_card_bypassPending" : "pm_card_visa",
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
    const settled = await this.settledCharge(chargeId, funds === "available");
    return { chargeId, ...settled };
  }

  /**
   * Reads the charge and its balance transaction. When the funds must be available, waits for
   * Stripe to say so: the test card that skips the pending period still lands a moment after the
   * payment succeeds.
   */
  private async settledCharge(
    chargeId: string,
    mustBeAvailable: boolean,
  ): Promise<Omit<ChargeResult, "chargeId">> {
    for (let attempt = 0; ; attempt += 1) {
      const charge = await this.stripe.charges.retrieve(chargeId, {
        expand: ["balance_transaction"],
      });
      if (charge.status !== "succeeded") {
        throw new Error(`The test charge is ${charge.status}, not succeeded.`);
      }
      const bt = charge.balance_transaction;
      const settled = {
        currency: charge.currency,
        fundsStatus: typeof bt === "object" && bt !== null ? bt.status : "unknown",
        fee: typeof bt === "object" && bt !== null ? bt.fee : 0,
        net: typeof bt === "object" && bt !== null ? bt.net : 0,
      };
      if (!mustBeAvailable || settled.fundsStatus === "available") return settled;
      if (attempt + 1 >= FUNDS_POLL_ATTEMPTS) {
        throw new Error(
          `The test charge's funds are "${settled.fundsStatus}" after ${FUNDS_POLL_ATTEMPTS} checks.`,
        );
      }
      await this.sleep(FUNDS_POLL_MS);
    }
  }

  async refundCharge(
    chargeId: string,
    amount: number,
    idempotencyKey: string,
  ): Promise<{ status: string }> {
    const refund = await this.stripe.refunds.create(
      { charge: chargeId, amount, metadata: this.metadata },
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
        ...(request.sourceCharge ? { source_transaction: request.sourceCharge } : {}),
        transfer_group: request.transferGroup,
        metadata: this.metadata,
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
      { amount, metadata: this.metadata },
      { idempotencyKey },
    );
    return { amount: reversal.amount };
  }

  async getTransfer(transferId: string): Promise<TransferView> {
    return toTransferView(await this.stripe.transfers.retrieve(transferId));
  }

  async listTransfers(destinationAccountId: string): Promise<TransferView[]> {
    const transfers = await this.stripe.transfers
      .list({ destination: destinationAccountId, limit: 100 })
      .autoPagingToArray({ limit: 1000 });
    return transfers.map(toTransferView);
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
