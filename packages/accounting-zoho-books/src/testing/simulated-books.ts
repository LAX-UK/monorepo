import type { DocumentKind, LegalEntity } from "@auction/accounting-domain";
import { KIND_SPECS } from "../adapter/kinds.js";
import type { ZohoOrgConfig, ZohoOrgConfigs } from "../adapter/org-config.js";
import type { TransportRequest, TransportResponse, ZohoTransport } from "../ports.js";
import { FaultQueue } from "./faults.js";
import { DUPLICATE_ZOHO_CODE, TEST_TAX_RATES_BPS } from "./org-fixtures.js";

type Json = Record<string, unknown>;

interface Stored {
  readonly id: string;
  readonly kind: DocumentKind;
  readonly reference: string;
  readonly record: Json;
}

const PATH_KINDS = new Map<string, DocumentKind>(
  (Object.keys(KIND_SPECS) as DocumentKind[]).map((k) => [KIND_SPECS[k].path, k]),
);
const NUMBER_PREFIX: Record<DocumentKind, string> = {
  invoice: "INV",
  credit_note: "CN",
  payment: "PMT",
  bill: "BILL",
  contact: "CON",
  expense: "EXP",
  transfer: "TRF",
  bill_payment: "VPMT",
};

const reply = (status: number, body: unknown): TransportResponse => ({
  status,
  headers: {},
  body: JSON.stringify(body),
});
const failure = (status: number, code: number, message = "failed") =>
  reply(status, { code, message });

const pence = (pounds: number) => Math.round(pounds * 100);
const pounds = (p: number) => p / 100;
const halfUp = (numerator: number, denominator: number) =>
  Math.floor((2 * numerator + denominator) / (2 * denominator));

/**
 * A stand-in for the Books API at the HTTP edge, driven through the real client and adapter. It
 * keeps documents per organisation, refuses a second document with the same LAX reference, works
 * tax out per line as Books does, and can be told to misbehave (`faults`). It is what the adapter
 * contract runs against instead of the live service: no network, synthetic ids.
 *
 * It is at least as strict as Books is expected to be (to confirm in the test organisation): a
 * tax id must be one of the receiving organisation's own (an organisation that is not VAT
 * registered has none), every priced document and payment names its currency, an invoice, credit
 * note or payment goes to a customer contact, and a bill or vendor payment to a vendor contact.
 */
export class SimulatedBooks implements ZohoTransport {
  readonly faults = new FaultQueue();
  /** Every API request that reached it, for assertions on what the adapter sent. */
  readonly requests: TransportRequest[] = [];
  private readonly docs = new Map<string, Stored[]>();
  private counter = 5_000_000_000_000;
  /** Payments Books shows against each invoice: LAX's, and any recorded by hand (`recordPaymentByHand`). */
  private readonly invoicePayments = new Map<string, Json[]>();
  /** States staff set by hand in Books (`setStateByHand`), by Books id. */
  private readonly handStates = new Map<string, string>();
  private readonly numbers = new Map<string, number>();

  constructor(private readonly orgs: ZohoOrgConfigs) {}

  async send(request: TransportRequest): Promise<TransportResponse> {
    const response = await this.dispatch(request);
    // The real transport reads every reply to a binary request as bytes, error replies included,
    // and leaves `body` empty: so an error here keeps its code through `classifyPdfResponse`.
    if (request.binary && response.bytes === undefined) {
      return {
        ...response,
        body: "",
        bytes: new TextEncoder().encode(String(response.body ?? "")),
      };
    }
    return response;
  }

  private async dispatch(request: TransportRequest): Promise<TransportResponse> {
    const url = new URL(request.url);
    if (url.pathname.endsWith("/oauth/v2/token")) {
      return reply(200, {
        access_token: "simulated-access-token",
        expires_in: 3600,
        api_domain: "https://www.zohoapis.eu",
        token_type: "Bearer",
      });
    }
    this.requests.push(request);
    const org = this.orgByOrganizationId(url.searchParams.get("organization_id"));
    if (!org) return failure(400, 1002, "bad organisation");
    const path = url.pathname.replace(/^\/api\/v3/, "");
    const [, collection, id, action] = path.split("/");
    const kind = PATH_KINDS.get(`/${collection}`);
    if (!kind) return failure(404, 1002);
    const body: Json | null = request.body ? (JSON.parse(request.body) as Json) : null;
    switch (request.method) {
      case "GET":
        if (kind === "credit_note" && id && action === "refunds") {
          return this.creditNoteRefunds(org, id);
        }
        if (id && url.searchParams.get("accept") === "pdf") return this.pdf(org, kind, id);
        return id ? this.detail(org, kind, id) : this.list(org, kind, url.searchParams);
      case "POST":
        if (kind === "invoice" && id && action === "credits") {
          return this.applyCredits(org, id, body ?? {});
        }
        if (kind === "credit_note" && id && action === "refunds") {
          return this.refundCreditNote(org, id, body ?? {});
        }
        return id ? failure(404, 1002) : this.create(org, kind, body ?? {}, url.searchParams);
      case "PUT":
        return id ? this.update(org, kind, id, body ?? {}) : failure(400, 1);
      default:
        return failure(405, 1);
    }
  }

  /** Documents held for an entity's organisation, for assertions. */
  stored(entity: LegalEntity, kind: DocumentKind): readonly Json[] {
    const org = this.orgs[entity];
    return (this.docs.get(org?.organizationId ?? "") ?? [])
      .filter((d) => d.kind === kind)
      .map((d) => d.record);
  }

  /** Staff void (or otherwise change) a document in Books by hand. */
  setStateByHand(id: string, state: string): void {
    this.handStates.set(id, state);
  }

  /** Staff delete a document in Books by hand: it no longer exists. */
  deleteByHand(entity: LegalEntity, id: string): void {
    const org = this.orgs[entity];
    const all = this.docs.get(org?.organizationId ?? "") ?? [];
    const at = all.findIndex((d) => d.id === id);
    if (at >= 0) all.splice(at, 1);
  }

  /**
   * Staff record a payment against an invoice in Books by hand (a gallery sale, a cheque): it has
   * no LAX reference (unless staff type one in) and LAX never sent it. Returns its Books id.
   */
  recordPaymentByHand(
    invoiceId: string,
    payment: { amountPence: number; date: string; mode: string; reference?: string },
  ): string {
    const id = String(++this.counter);
    const rows = this.invoicePayments.get(invoiceId) ?? [];
    rows.push({
      payment_id: id,
      amount: pounds(payment.amountPence),
      date: payment.date,
      payment_mode: payment.mode,
      ...(payment.reference ? { reference_number: payment.reference } : {}),
    });
    this.invoicePayments.set(invoiceId, rows);
    return id;
  }

  private orgByOrganizationId(id: string | null): ZohoOrgConfig | undefined {
    return Object.values(this.orgs).find((o) => o?.organizationId === id);
  }

  private held(org: ZohoOrgConfig, kind: DocumentKind): Stored[] {
    return (this.docs.get(org.organizationId) ?? []).filter((d) => d.kind === kind);
  }

  private list(org: ZohoOrgConfig, kind: DocumentKind, query: URLSearchParams): TransportResponse {
    const fault = this.faults.takeLookup();
    if (fault === "lookup_unavailable") return reply(200, { code: 0, message: "success" });
    if (fault === "lookup_ambiguous") {
      const idField = KIND_SPECS[kind].idField;
      return reply(200, {
        code: 0,
        message: "success",
        [KIND_SPECS[kind].listKey]: [{ [idField]: "1" }, { [idField]: "2" }],
      });
    }
    const wanted = query.get(org.laxReferenceField.apiName);
    const perPage = Number(query.get("per_page") ?? 200);
    const rows = this.held(org, kind)
      .filter((d) => wanted === null || d.reference === wanted)
      .slice(0, perPage)
      .map((d) => ({ [KIND_SPECS[kind].idField]: d.id }));
    return reply(200, { code: 0, message: "success", [KIND_SPECS[kind].listKey]: rows });
  }

  /** The page Books renders for an invoice or credit note it holds: a stand-in with its number and reference. */
  private pdf(org: ZohoOrgConfig, kind: DocumentKind, id: string): TransportResponse {
    const found = KIND_SPECS[kind].hasPdf ? this.held(org, kind).find((d) => d.id === id) : null;
    if (!found) return failure(404, 1002, "does not exist");
    const page = `%PDF-1.4\n% simulated Books ${String(found.record[KIND_SPECS[kind].numberField ?? ""])} ${found.reference}\n%%EOF\n`;
    return {
      status: 200,
      headers: { "content-type": "application/pdf" },
      body: "",
      bytes: new TextEncoder().encode(page),
    };
  }

  private detail(org: ZohoOrgConfig, kind: DocumentKind, id: string): TransportResponse {
    const found = this.held(org, kind).find((d) => d.id === id);
    if (!found) return failure(404, 1002, "does not exist");
    return reply(200, {
      code: 0,
      message: "success",
      [KIND_SPECS[kind].itemKey]: this.withState(kind, found),
    });
  }

  /** An invoice or credit note as Books shows it: its state, and an invoice's payments and balance. */
  private withState(kind: DocumentKind, found: Stored): Json {
    const hand = this.handStates.get(found.id);
    if (kind === "credit_note") return { ...found.record, status: hand ?? "open" };
    if (kind !== "invoice") return found.record;
    const payments = this.invoicePayments.get(found.id) ?? [];
    const paid = payments.reduce((sum, p) => sum + pence(p.amount as number), 0);
    const total = pence(found.record.total as number);
    const balance = Math.max(0, total - paid);
    const state = hand ?? (balance === 0 ? "paid" : paid > 0 ? "partially_paid" : "sent");
    return { ...found.record, status: state, balance: pounds(balance), payments };
  }

  private update(
    org: ZohoOrgConfig,
    kind: DocumentKind,
    id: string,
    body: Json,
  ): TransportResponse {
    const found = this.held(org, kind).find((d) => d.id === id);
    if (!found || kind !== "contact") return failure(404, 1002);
    Object.assign(found.record, { contact_name: body.contact_name });
    return reply(200, { code: 0, message: "updated", [KIND_SPECS[kind].itemKey]: found.record });
  }

  private create(
    org: ZohoOrgConfig,
    kind: DocumentKind,
    body: Json,
    query: URLSearchParams,
  ): TransportResponse {
    const fault = this.faults.take();
    if (fault === "rate_limited") return reply(429, { code: 45 });
    if (fault === "locked_period") return failure(400, 4151, "transaction date is locked");

    const reference = this.referenceOf(org, body);
    if (!reference) return failure(400, 1, "LAX reference missing");
    if (this.held(org, kind).some((d) => d.reference === reference)) {
      return failure(400, DUPLICATE_ZOHO_CODE, "duplicate value");
    }
    // With automatic numbering off for this create, Books keeps the number sent, and refuses
    // one it already holds (it never renumbers).
    const own =
      kind === "invoice" && query.get("ignore_auto_number_generation") === "true"
        ? body.invoice_number
        : undefined;
    if (own !== undefined && typeof own !== "string") {
      return failure(400, 1, "invoice number missing");
    }
    const spec = KIND_SPECS[kind];
    if (
      own &&
      this.held(org, kind).some((d) => spec.numberField && d.record[spec.numberField] === own)
    ) {
      return failure(400, 1001, "invoice number already exists");
    }
    const priced = this.price(org, kind, body, query);
    if ("error" in priced) return priced.error;
    const id = String(++this.counter);
    // An organisation setting can make Books number it itself whatever we sent (`renumbered`).
    let number = fault === "renumbered" ? undefined : own;
    if (!number) {
      const seq = (this.numbers.get(`${org.organizationId}:${kind}`) ?? 0) + 1;
      this.numbers.set(`${org.organizationId}:${kind}`, seq);
      number = `${NUMBER_PREFIX[kind]}-${String(seq).padStart(6, "0")}`;
    }
    const drift = fault === "totals_drift" ? 1 : 0;
    const record: Json = {
      ...priced.fields,
      [spec.idField]: id,
      ...(spec.numberField ? { [spec.numberField]: number } : {}),
      custom_field_hash: { [org.laxReferenceField.apiName]: reference },
    };
    // Books holds the payment without a field we sent: every read-back of it differs from ours.
    if (fault === "read_back_differs" && kind === "payment") record.currency_code = undefined;
    if (drift && typeof record.total === "number") {
      record.tax_total = pounds(pence(record.tax_total as number) + drift);
      record.total = pounds(pence(record.total as number) + drift);
    }
    const all = this.docs.get(org.organizationId) ?? [];
    all.push({ id, kind, reference, record });
    this.docs.set(org.organizationId, all);
    if (kind === "payment") {
      for (const row of (record.invoices ?? []) as Json[]) {
        const rows = this.invoicePayments.get(row.invoice_id as string) ?? [];
        rows.push({
          payment_id: id,
          amount: row.amount_applied,
          date: record.date,
          payment_mode: "Stripe",
          reference_number: reference,
        });
        this.invoicePayments.set(row.invoice_id as string, rows);
      }
    }
    if (fault === "timeout_after_commit") throw new Error("ECONNRESET");
    return reply(201, { code: 0, message: "created", [spec.itemKey]: record });
  }

  /**
   * Books' "apply credits" on an invoice, from a payment's unapplied amount: the payment's
   * `invoices` gain the row and its `unused_amount` falls. More than is unused is refused.
   */
  private applyCredits(org: ZohoOrgConfig, invoiceId: string, body: Json): TransportResponse {
    const fault = this.faults.take();
    if (fault === "rate_limited") return reply(429, { code: 45 });
    if (!this.exists(org, "invoice", invoiceId)) return failure(404, 1002, "does not exist");
    const rows = body.invoice_payments;
    if (!Array.isArray(rows) || rows.length === 0) return failure(400, 1, "nothing to apply");
    for (const raw of rows as Json[]) {
      const payment = this.held(org, "payment").find((d) => d.id === raw.payment_id);
      if (!payment) return failure(400, 1004, "no such payment");
      const amount = pence(raw.amount_applied as number);
      const unused = pence(payment.record.unused_amount as number);
      if (!(amount > 0) || amount > unused) return failure(400, 1005, "more than is unused");
      payment.record.unused_amount = pounds(unused - amount);
      (payment.record.invoices as Json[]).push({
        invoice_id: invoiceId,
        amount_applied: raw.amount_applied,
      });
    }
    if (fault === "timeout_after_commit") throw new Error("ECONNRESET");
    return reply(201, { code: 0, message: "credits applied" });
  }

  /** The refunds recorded on a credit note (Books' `creditnote_refunds`). */
  private creditNoteRefunds(org: ZohoOrgConfig, creditNoteId: string): TransportResponse {
    const note = this.held(org, "credit_note").find((d) => d.id === creditNoteId);
    if (!note) return failure(404, 1002, "does not exist");
    return reply(200, {
      code: 0,
      message: "success",
      creditnote_refunds: (note.record.refunds as Json[] | undefined) ?? [],
    });
  }

  /**
   * Books' refund of a credit note from an account: the credit note's balance falls by the amount;
   * more than its balance is refused, and so is an account that is not a bank account.
   */
  private refundCreditNote(
    org: ZohoOrgConfig,
    creditNoteId: string,
    body: Json,
  ): TransportResponse {
    const fault = this.faults.take();
    if (fault === "rate_limited") return reply(429, { code: 45 });
    const note = this.held(org, "credit_note").find((d) => d.id === creditNoteId);
    if (!note) return failure(404, 1002, "does not exist");
    if (
      body.from_account_id !== org.payments.depositAccountId &&
      body.from_account_id !== org.stripe?.bankAccountId
    ) {
      return failure(400, 1009, "account cannot be used for a refund");
    }
    const amount = pence(body.amount as number);
    const refunds = (note.record.refunds as Json[] | undefined) ?? [];
    const used = refunds.reduce((sum, r) => sum + pence(r.amount as number), 0);
    if (!(amount > 0) || amount + used > pence(note.record.total as number)) {
      return failure(400, 1005, "more than the credit note's balance");
    }
    refunds.push({
      creditnote_refund_id: String(++this.counter),
      amount: body.amount,
      date: body.date,
      reference_number: body.reference_number,
      from_account_id: body.from_account_id,
    });
    note.record.refunds = refunds;
    if (fault === "timeout_after_commit") throw new Error("ECONNRESET");
    return reply(201, { code: 0, message: "refund recorded" });
  }

  private referenceOf(org: ZohoOrgConfig, body: Json): string | null {
    const fields = body.custom_fields;
    if (!Array.isArray(fields)) return null;
    const field = fields.find((f) => (f as Json).customfield_id === org.laxReferenceField.fieldId);
    const value = (field as Json | undefined)?.value;
    return typeof value === "string" ? value : null;
  }

  private exists(org: ZohoOrgConfig, kind: DocumentKind, id: unknown): boolean {
    return this.held(org, kind).some((d) => d.id === id);
  }

  private contactOfType(org: ZohoOrgConfig, id: unknown, type: "customer" | "vendor"): boolean {
    return this.held(org, "contact").some((d) => d.id === id && d.record.contact_type === type);
  }

  /** The tax ids this organisation holds: none for one that is not VAT registered. */
  private orgTaxIds(org: ZohoOrgConfig): ReadonlySet<string> {
    return new Set(Object.values(org.taxIds).filter((t): t is string => t !== null));
  }

  /** What Books works out for a document: totals per line for priced ones, the amount for a payment. */
  private price(
    org: ZohoOrgConfig,
    kind: DocumentKind,
    body: Json,
    query: URLSearchParams,
  ): { fields: Json } | { error: TransportResponse } {
    if (kind === "contact") {
      const type = body.contact_type;
      if (type !== "customer" && type !== "vendor") return { error: failure(400, 1, "bad type") };
      return { fields: { contact_name: body.contact_name, contact_type: type } };
    }
    if (kind === "expense" || kind === "transfer") return this.priceMovement(kind, body);
    const toVendor = kind === "bill" || kind === "bill_payment";
    const party = toVendor ? body.vendor_id : body.customer_id;
    if (!this.exists(org, "contact", party))
      return { error: failure(400, 1003, "no such contact") };
    if (!this.contactOfType(org, party, toVendor ? "vendor" : "customer")) {
      return { error: failure(400, 1006, "contact is not of the right type") };
    }
    if (body.currency_code !== "GBP") return { error: failure(400, 1007, "currency required") };
    if (kind === "payment") return this.pricePayment(org, body);
    if (kind === "bill_payment") return this.priceBillPayment(org, body);
    if (kind === "credit_note" && !this.exists(org, "invoice", query.get("invoice_id"))) {
      return { error: failure(400, 1004, "no such invoice") };
    }
    const inclusive = body.is_inclusive_tax === true;
    const taxIds = this.orgTaxIds(org);
    let net = 0;
    let vat = 0;
    let gross = 0;
    for (const raw of (body.line_items ?? []) as Json[]) {
      if (raw.tax_id !== undefined && !taxIds.has(raw.tax_id as string)) {
        return { error: failure(400, 1008, "tax does not exist in this organisation") };
      }
      const amount = pence((raw.rate as number) * (raw.quantity as number));
      const bps = raw.tax_id === undefined ? 0 : (TEST_TAX_RATES_BPS[raw.tax_id as string] ?? 0);
      const lineVat = inclusive ? halfUp(amount * bps, 10_000 + bps) : halfUp(amount * bps, 10_000);
      vat += lineVat;
      if (inclusive) gross += amount;
      else {
        net += amount;
        gross += amount + lineVat;
      }
    }
    return {
      fields: {
        sub_total: pounds(inclusive ? gross : net),
        tax_total: pounds(vat),
        total: pounds(gross),
      },
    };
  }

  /**
   * An expense (Stripe's fee, paid through the clearing account) or a bank transfer (a payout,
   * clearing to the bank): one amount, no contact, no tax. Books keeps the accounts, day and
   * currency it was sent, and reads an expense's amount back as its `total`.
   */
  private priceMovement(
    kind: "expense" | "transfer",
    body: Json,
  ): { fields: Json } | { error: TransportResponse } {
    if (body.currency_code !== "GBP") return { error: failure(400, 1007, "currency required") };
    const amount = pence(body.amount as number);
    if (!(amount > 0)) return { error: failure(400, 1, "amount must be positive") };
    const accounts =
      kind === "expense"
        ? ["account_id", "paid_through_account_id"]
        : ["from_account_id", "to_account_id"];
    if (!accounts.every((a) => typeof body[a] === "string")) {
      return { error: failure(400, 1, "account missing") };
    }
    if (kind === "transfer" && body.transaction_type !== "transfer_fund") {
      return { error: failure(400, 1, "not a transfer") };
    }
    const kept = Object.fromEntries(accounts.map((a) => [a, body[a]]));
    return {
      fields: {
        ...kept,
        ...(kind === "expense" ? { total: pounds(amount) } : { amount: pounds(amount) }),
        date: body.date,
        currency_code: body.currency_code,
      },
    };
  }

  /** A vendor payment: every bill it names must exist, and it applies no more than it pays. */
  private priceBillPayment(
    org: ZohoOrgConfig,
    body: Json,
  ): { fields: Json } | { error: TransportResponse } {
    const amount = pence(body.amount as number);
    if (!(amount > 0) || typeof body.paid_through_account_id !== "string") {
      return { error: failure(400, 1, "amount and paid-through account required") };
    }
    let applied = 0;
    const bills: Json[] = [];
    for (const raw of (body.bills ?? []) as Json[]) {
      if (!this.exists(org, "bill", raw.bill_id))
        return { error: failure(400, 1004, "no such bill") };
      applied += pence(raw.amount_applied as number);
      bills.push({ bill_id: raw.bill_id, amount_applied: raw.amount_applied });
    }
    if (applied > amount) return { error: failure(400, 1005, "applied more than the amount") };
    return {
      fields: {
        amount: pounds(amount),
        vendor_id: body.vendor_id,
        date: body.date,
        currency_code: body.currency_code,
        paid_through_account_id: body.paid_through_account_id,
        bills,
      },
    };
  }

  private pricePayment(
    org: ZohoOrgConfig,
    body: Json,
  ): { fields: Json } | { error: TransportResponse } {
    const amount = pence(body.amount as number);
    let applied = 0;
    const invoices: Json[] = [];
    for (const raw of (body.invoices ?? []) as Json[]) {
      if (!this.exists(org, "invoice", raw.invoice_id)) {
        return { error: failure(400, 1004, "no such invoice") };
      }
      applied += pence(raw.amount_applied as number);
      invoices.push({ invoice_id: raw.invoice_id, amount_applied: raw.amount_applied });
    }
    if (applied > amount) return { error: failure(400, 1005, "applied more than the amount") };
    return {
      fields: {
        amount: pounds(amount),
        customer_id: body.customer_id,
        date: body.date,
        currency_code: body.currency_code,
        invoices,
        unused_amount: pounds(amount - applied),
      },
    };
  }
}
