import type { ChargeFunds, TransferCheckPort, TransferView } from "./port.js";
import type { StepRecorder } from "./recorder.js";

/** Amounts are pence (GBP). */
const CHARGE = 10_000;
const REFUND = 3_000;
const REMAINING = CHARGE - REFUND;

export interface ScenarioContext {
  readonly port: TransferCheckPort;
  readonly recorder: StepRecorder;
  /** Every transfer a scenario creates, so cleanup can take the money back. */
  readonly transfers: string[];
}

export interface Scenario {
  readonly name: string;
  run(context: ScenarioContext): Promise<void>;
}

async function charge(
  { port, recorder }: ScenarioContext,
  scenario: string,
  label: string,
  amount: number,
  funds: ChargeFunds = "available",
): Promise<string | undefined> {
  const id = `${scenario}.${label}.charge`;
  const result = await recorder.run(
    { id, scenario, kind: "setup", description: `Charge ${label}`, request: { amount, funds } },
    () => port.createCharge({ amount, funds, idempotencyKey: recorder.idempotencyKey(id) }),
    (r) => ({
      chargeId: r.chargeId,
      currency: r.currency,
      fundsStatus: r.fundsStatus,
      fee: r.fee,
      net: r.net,
    }),
  );
  return result?.chargeId;
}

async function refund(
  { port, recorder }: ScenarioContext,
  scenario: string,
  label: string,
  chargeId: string,
  amount: number,
): Promise<void> {
  const id = `${scenario}.${label}.refund`;
  await recorder.run(
    { id, scenario, kind: "setup", description: `Refund part of ${label}`, request: { amount } },
    () => port.refundCharge(chargeId, amount, recorder.idempotencyKey(id)),
    (r) => ({ status: r.status }),
  );
}

function describeTransfer(t: TransferView) {
  return {
    transferId: t.id,
    amount: t.amount,
    amountReversed: t.amountReversed,
    transferGroup: t.transferGroup,
    sourceTransaction: t.sourceTransaction,
    destinationPayment: t.destinationPayment,
  };
}

async function transfer(
  context: ScenarioContext,
  scenario: string,
  label: string,
  sourceCharge: string | undefined,
  amount: number,
  control = false,
  idempotencyLabel?: string,
): Promise<TransferView | undefined> {
  const { port, recorder, transfers } = context;
  const id = `${scenario}.${label}.transfer`;
  const result = await recorder.run(
    {
      id,
      scenario,
      kind: "probe",
      control,
      description: sourceCharge
        ? `Transfer for ${label} with the charge as its source`
        : `Transfer for ${label} with no source charge`,
      request: { amount, sourceCharge: sourceCharge ? label : "none" },
    },
    () =>
      port.createTransfer({
        amount,
        destination: recorder.accountId,
        sourceCharge,
        transferGroup: `${recorder.runId}:${scenario}`,
        // A replay of an earlier request names that request's label, so Stripe answers it as one.
        idempotencyKey: recorder.idempotencyKey(
          idempotencyLabel ? `${scenario}.${idempotencyLabel}.transfer` : id,
        ),
      }),
    describeTransfer,
  );
  if (result) transfers.push(result.id);
  return result;
}

async function reverse(
  { port, recorder }: ScenarioContext,
  scenario: string,
  label: string,
  transferId: string,
  amount: number,
): Promise<void> {
  const id = `${scenario}.${label}.reversal`;
  await recorder.run(
    {
      id,
      scenario,
      kind: "probe",
      description: `Reverse part of the transfer (${label})`,
      request: { amount },
    },
    () => port.reverseTransfer(transferId, amount, recorder.idempotencyKey(id)),
    (r) => ({ amount: r.amount }),
  );
}

async function readTransfer(
  { port, recorder }: ScenarioContext,
  scenario: string,
  label: string,
  transferId: string,
): Promise<void> {
  const id = `${scenario}.${label}.read`;
  await recorder.run(
    {
      id,
      scenario,
      kind: "probe",
      description: `Read the transfer back (${label})`,
      request: {},
    },
    () => port.getTransfer(transferId),
    (t) => ({ ...describeTransfer(t), reversed: t.reversed }),
  );
}

const exactCharge: Scenario = {
  name: "exact-charge",
  async run(context) {
    const chargeId = await charge(context, this.name, "sale", CHARGE);
    if (chargeId) await transfer(context, this.name, "sale", chargeId, CHARGE, true);
  },
};

const moreThanCharge: Scenario = {
  name: "more-than-charge",
  async run(context) {
    const chargeId = await charge(context, this.name, "sale", CHARGE);
    if (chargeId) await transfer(context, this.name, "sale", chargeId, CHARGE + 1);
  },
};

const twoTransfersOneCharge: Scenario = {
  name: "two-transfers-one-charge",
  async run(context) {
    const chargeId = await charge(context, this.name, "sale", CHARGE);
    if (!chargeId) return;
    await transfer(context, this.name, "first-part", chargeId, 6_000);
    await transfer(context, this.name, "second-part-over-total", chargeId, 6_000);
  },
};

const partlyRefundedCharge: Scenario = {
  name: "partly-refunded-charge",
  async run(context) {
    const cases = [
      { label: "over-remaining", amount: REMAINING + 1 },
      { label: "between-remaining-and-original", amount: CHARGE - 1_000 },
      { label: "exactly-remaining", amount: REMAINING },
    ];
    for (const { label, amount } of cases) {
      const chargeId = await charge(context, this.name, label, CHARGE);
      if (!chargeId) continue;
      await refund(context, this.name, label, chargeId, REFUND);
      await transfer(context, this.name, label, chargeId, amount);
    }
  },
};

const transferThenRefund: Scenario = {
  name: "transfer-then-refund",
  async run(context) {
    const chargeId = await charge(context, this.name, "sale", 5_000);
    if (!chargeId) return;
    await transfer(context, this.name, "whole-charge", chargeId, 5_000);
    await refund(context, this.name, "sale", chargeId, REFUND);
    await transfer(context, this.name, "part-3000", chargeId, 3_000);
    await transfer(context, this.name, "part-2000", chargeId, 2_000);
  },
};

const pendingFunds: Scenario = {
  name: "pending-funds",
  async run(context) {
    const chargeId = await charge(context, this.name, "sale", CHARGE, "pending");
    if (chargeId) await transfer(context, this.name, "sale", chargeId, CHARGE);
  },
};

const multiSalePayout: Scenario = {
  name: "multi-sale-payout",
  async run(context) {
    const sales = [
      { label: "sale-1", amount: 5_000 },
      { label: "sale-2", amount: 7_500 },
      { label: "sale-3", amount: 12_000 },
    ];
    const charges: { label: string; chargeId: string; amount: number }[] = [];
    for (const sale of sales) {
      const chargeId = await charge(context, this.name, sale.label, sale.amount);
      if (chargeId) charges.push({ ...sale, chargeId });
    }
    for (const sale of charges) {
      await transfer(context, this.name, sale.label, sale.chargeId, sale.amount);
    }
    const first = charges[0];
    if (first) {
      const total = sales.reduce((sum, s) => sum + s.amount, 0);
      await transfer(context, this.name, "whole-payout-on-first-charge", first.chargeId, total);
    }
  },
};

const partialThenSecondReversal: Scenario = {
  name: "partial-then-second-reversal",
  async run(context) {
    const chargeId = await charge(context, this.name, "sale", CHARGE);
    if (!chargeId) return;
    const sent = await transfer(context, this.name, "sale", chargeId, CHARGE);
    if (!sent) return;
    await reverse(context, this.name, "first-3000", sent.id, 3_000);
    await readTransfer(context, this.name, "after-first", sent.id);
    await reverse(context, this.name, "over-remaining", sent.id, CHARGE - 3_000 + 1);
    await reverse(context, this.name, "second-remaining", sent.id, CHARGE - 3_000);
    await readTransfer(context, this.name, "after-second", sent.id);
    await reverse(context, this.name, "after-fully-reversed", sent.id, 1);
  },
};

/**
 * A seller payout sends one transfer per sale. One line refused leaves the others sent, and the
 * refused line goes again under a new key once what was wrong is put right.
 */
const refusedLineThenRetry: Scenario = {
  name: "refused-line-then-retry",
  async run(context) {
    const sales = [
      { label: "sale-1", amount: 5_000 },
      { label: "sale-2", amount: 7_500 },
      { label: "sale-3", amount: 12_000 },
    ];
    const charges: { label: string; chargeId: string; amount: number }[] = [];
    for (const sale of sales) {
      const chargeId = await charge(context, this.name, sale.label, sale.amount);
      if (chargeId) charges.push({ ...sale, chargeId });
    }
    for (const sale of charges) {
      // The second sale is asked for more than its charge can fund, and is refused.
      const amount = sale.label === "sale-2" ? sale.amount + 1 : sale.amount;
      await transfer(context, this.name, sale.label, sale.chargeId, amount);
    }
    const second = charges.find((sale) => sale.label === "sale-2");
    if (second) {
      await transfer(context, this.name, "sale-2-retry", second.chargeId, second.amount);
    }
  },
};

/**
 * A lost answer: the same request repeated under the same key is answered as the first one, so one
 * transfer exists. A lookup by transfer group then finds that one transfer.
 */
const lostResponseThenLookup: Scenario = {
  name: "lost-response-then-lookup",
  async run(context) {
    const chargeId = await charge(context, this.name, "sale", CHARGE);
    if (!chargeId) return;
    await transfer(context, this.name, "first-ask", chargeId, CHARGE);
    await transfer(context, this.name, "same-ask-again", chargeId, CHARGE, false, "first-ask");
    const { port, recorder } = context;
    await recorder.run(
      {
        id: `${this.name}.lookup.list`,
        scenario: this.name,
        kind: "probe",
        description: "List the transfers sent to the account, as a lookup by group does",
        request: {},
      },
      () => port.listTransfers(recorder.accountId),
      (all) => ({
        count: all.length,
        inGroup: all.filter((t) => t.transferGroup === `${recorder.runId}:${this.name}`).length,
      }),
    );
  },
};

/**
 * The extra payment to a seller has no source charge, so it is paid from the platform's own balance.
 * Asked for more than that balance holds, Stripe refuses it, and the refusal carries the code the
 * send matches on.
 */
const extraTransferBalanceInsufficient: Scenario = {
  name: "extra-transfer-balance-insufficient",
  async run(context) {
    await transfer(context, this.name, "extra-payment", undefined, 90_000_000_000);
  },
};

/** Run in this order. Add a scenario by appending it here. */
export const SCENARIOS: readonly Scenario[] = [
  exactCharge,
  moreThanCharge,
  twoTransfersOneCharge,
  partlyRefundedCharge,
  transferThenRefund,
  pendingFunds,
  multiSalePayout,
  partialThenSecondReversal,
  refusedLineThenRetry,
  lostResponseThenLookup,
  extraTransferBalanceInsufficient,
];

export async function runScenarios(
  context: ScenarioContext,
  scenarios: readonly Scenario[] = SCENARIOS,
): Promise<void> {
  for (const scenario of scenarios) {
    await scenario.run(context);
  }
}
