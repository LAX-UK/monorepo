import {
  type Invoice,
  type IssueOutcome,
  type LineInput,
  type Product,
  type Result,
  buildBill,
  buildBillPayment,
  buildContact,
  buildCreditNoteFor,
  buildExpense,
  buildInclusiveInvoice,
  buildInvoice,
  buildPayment,
  buildTransfer,
  legalEntityFor,
  planCreditNoteRefund,
  vendorContactSourceId,
} from "@auction/accounting-domain";
import { describe, expect, it } from "vitest";
import { ZohoBooksConfigError } from "../config.js";
import { ZohoValidationError, zohoOk } from "../errors.js";
import { toIssueFailure } from "../outcome.js";
import {
  type AdapterHarness,
  SHOP_ORG_ID,
  TEST_DATA_TAG,
  createAdapterHarness,
  rawOrgSettings,
  testOrgConfigs,
} from "../testing/index.js";
import type { ZohoApi } from "./api.js";
import { ZOHO_BOOKS_REJECTIONS as R, createZohoBooksAdapter } from "./index.js";
import { parseOrgConfigs } from "./org-config.js";
import {
  NO_STAMP,
  StampPolicy,
  TEST_NAME_PREFIX,
  TEST_REFERENCE_PREFIX,
  TestDataStamp,
} from "./test-stamp.js";
import { WriteGate } from "./write-gate.js";

type Json = Record<string, unknown>;

function must<T>(r: Result<T, string>): T {
  if (!r.ok) throw new Error(`fixture refused: ${r.refusal.code}`);
  return r.value;
}

function issued(outcome: IssueOutcome) {
  if (outcome.status !== "issued") throw new Error(`expected issued, got ${outcome.status}`);
  return outcome;
}

const GOODS: LineInput = {
  description: "Print, edition 1/50",
  quantity: 1,
  unitNetPence: 10_000,
  treatment: "outside_scope",
  role: "goods",
};
const SHOP: Product = "shop";

const person = (id: string) =>
  must(buildContact({ product: SHOP, sourceId: id, name: "Test Buyer", email: "b@example.test" }));
const buyer = person("buyer-1");
const seller = must(
  buildContact({
    product: SHOP,
    sourceId: vendorContactSourceId("seller-1"),
    name: "Test Seller",
    email: "s@example.test",
  }),
);

const shopInvoice = (sourceId: string, number?: string): Invoice =>
  number
    ? must(
        buildInclusiveInvoice({
          product: SHOP,
          sourceId,
          contactReference: buyer.reference,
          issuedOn: "2026-11-12",
          dueOn: "2026-11-12",
          number,
          lines: [{ ...GOODS, grossPence: 10_000, vatPence: 0 } as never],
        }),
      )
    : must(
        buildInvoice({
          product: SHOP,
          sourceId,
          contactReference: buyer.reference,
          issuedOn: "2026-11-12",
          dueOn: "2026-11-26",
          lines: [GOODS],
        }),
      );

/** Every create or update sent to Books, in order. */
function writesOf(h: AdapterHarness): { method: string; path: string; body: Json }[] {
  return h.books.requests
    .filter((r) => r.method === "POST" || r.method === "PUT")
    .map((r) => ({
      method: r.method,
      path: new URL(r.url).pathname,
      body: JSON.parse(r.body ?? "{}") as Json,
    }));
}

/** One of every kind of write the adapter makes, through the public ports. */
async function writeEveryKind(h: AdapterHarness) {
  const { ports, settle } = h;
  issued(await settle(ports.contacts.upsertContact(buyer)));
  // A second upsert finds the contact and updates it: a PUT.
  issued(await settle(ports.contacts.upsertContact({ ...buyer, name: "Test Buyer Renamed" })));
  issued(await settle(ports.vendors.upsertVendor(seller)));
  const a = shopInvoice("inv-a");
  const b = shopInvoice("inv-b", "LAX-INV-000124");
  issued(await settle(ports.invoices.issueInvoice(a)));
  issued(await settle(ports.invoices.issueInvoice(b)));
  const payment = must(
    buildPayment({
      product: SHOP,
      sourceId: "pay-1",
      contactReference: buyer.reference,
      receivedOn: "2026-11-12",
      amountPence: a.totals.grossPence + b.totals.grossPence,
      allocations: [{ invoiceReference: a.reference, amountPence: a.totals.grossPence }],
    }),
  );
  issued(await settle(ports.payments.recordPayment(payment)));
  const note = must(
    buildCreditNoteFor(a, {
      sourceId: "cn-1",
      issuedOn: "2026-11-13",
      buckets: {
        paidGoodsPence: 10_000,
        paidDeliveryPence: 0,
        refundedGoodsPence: 0,
        refundedDeliveryPence: 0,
      },
      request: { goodsPence: 4_000, deliveryPence: 0 },
      priorCredits: [],
      refund: { account: "stripe_clearing", refundedOn: "2026-11-13" },
    }),
  );
  issued(await settle(ports.creditNotes.issueCreditNote(note)));
  const refund = must(planCreditNoteRefund(note));
  const refunded = await settle(ports.creditNoteRefunds.refundCreditNote(refund));
  expect(refunded.status, "credit note refund").toBe("refunded");
  const remainder = await settle(
    ports.remainders.applyRemainder({
      product: SHOP,
      entity: legalEntityFor(SHOP),
      paymentReference: payment.reference,
      invoiceReference: b.reference,
      contactReference: buyer.reference,
      amountPence: b.totals.grossPence,
    }),
  );
  expect(remainder.status, "remainder").toBe("applied");
  const bill = must(
    buildBill({
      product: SHOP,
      sourceId: "bill-1",
      contactReference: seller.reference,
      issuedOn: "2026-11-12",
      dueOn: "2026-11-19",
      lines: [{ ...GOODS, description: "Payout" }],
    }),
  );
  issued(await settle(ports.bills.issueBill(bill)));
  issued(
    await settle(
      ports.billPayments.recordBillPayment(must(buildBillPayment({ bill, paidOn: "2026-11-20" }))),
    ),
  );
  issued(
    await settle(
      ports.expenses.recordExpense(
        must(
          buildExpense({
            product: SHOP,
            sourceId: "txn-1",
            category: "stripe_fees",
            spentOn: "2026-11-13",
            amountPence: 165,
            description: "Stripe fees",
          }),
        ),
      ),
    ),
  );
  issued(
    await settle(
      ports.transfers.recordTransfer(
        must(
          buildTransfer({
            product: SHOP,
            sourceId: "po-1",
            transferredOn: "2026-11-13",
            amountPence: 5_000,
            description: "Stripe payout",
          }),
        ),
      ),
    ),
  );
}

/** The id of the LAX reference custom field in the fixture organisations. */
const LAX_FIELD_ID = testOrgConfigs().london_art_exchange?.laxReferenceField.fieldId as string;
const OTHER_FIELD_ID = "9500000000099";

/** Every create or update `writeEveryKind` sends, in order, with ids as `{id}`. */
const EVERY_WRITE: string[] = [
  "POST /api/v3/contacts",
  "PUT /api/v3/contacts/{id}",
  "POST /api/v3/contacts",
  "POST /api/v3/invoices",
  "POST /api/v3/invoices",
  "POST /api/v3/customerpayments",
  "POST /api/v3/creditnotes",
  "POST /api/v3/creditnotes/{id}/refunds",
  "POST /api/v3/invoices/{id}/credits",
  "POST /api/v3/bills",
  "POST /api/v3/vendorpayments",
  "POST /api/v3/expenses",
  "POST /api/v3/banktransactions",
];

const hasTag = (tags: unknown) =>
  Array.isArray(tags) &&
  tags.some(
    (t) =>
      (t as Json).tag_id === TEST_DATA_TAG.tagId &&
      (t as Json).tag_option_id === TEST_DATA_TAG.tagOptionId,
  );

describe("test data stamp", () => {
  const stamp = new TestDataStamp(TEST_DATA_TAG, LAX_FIELD_ID);

  it("puts TEST- before a stored reference and TEST before a name, and attaches the tag", () => {
    expect(stamp.value("LAX-SHOP-INV-1")).toBe("TEST-LAX-SHOP-INV-1");
    const body = stamp.body({
      contact_name: "Ada",
      reference_number: "LAX-SHOP-INV-1",
      invoice_number: "LAX-INV-000124",
      bill_number: "LAX-SHOP-BILL-1",
      custom_fields: [{ customfield_id: LAX_FIELD_ID, value: "LAX-SHOP-INV-1" }],
      line_items: [{ rate: 1 }, { rate: 2 }],
    }) as Json;
    expect(body).toMatchObject({
      contact_name: `${TEST_NAME_PREFIX}Ada`,
      reference_number: `${TEST_REFERENCE_PREFIX}LAX-SHOP-INV-1`,
      invoice_number: "TEST-LAX-INV-000124",
      bill_number: "TEST-LAX-SHOP-BILL-1",
      custom_fields: [{ customfield_id: LAX_FIELD_ID, value: "TEST-LAX-SHOP-INV-1" }],
    });
    expect(hasTag(body.tags)).toBe(true);
    for (const line of body.line_items as Json[]) expect(hasTag(line.tags)).toBe(true);
    expect(stamp.isMarked(body)).toBe(true);
  });

  it("stamps only the LAX reference custom field and leaves any other untouched", () => {
    const other = [
      { customfield_id: OTHER_FIELD_ID, value: "free text" },
      { customfield_id: "9500000000098", value: 42 },
    ];
    const body = stamp.body({
      reference_number: "R",
      custom_fields: [{ customfield_id: LAX_FIELD_ID, value: "R" }, ...other],
    }) as Json;
    expect(body.custom_fields).toEqual([
      { customfield_id: LAX_FIELD_ID, value: "TEST-R" },
      ...other,
    ]);
    expect(stamp.isMarked(body)).toBe(true);
    // Other fields are not required to be marked: neither a string nor a non-string one.
    expect(stamp.isMarked({ ...body, custom_fields: [...(body.custom_fields as Json[])] })).toBe(
      true,
    );
    // A body with only other fields (no LAX field at all) is not refused for them.
    expect(stamp.isMarked({ ...body, custom_fields: other })).toBe(true);
    // The LAX field itself must still be marked, wherever it sits.
    expect(
      stamp.isMarked({
        ...body,
        custom_fields: [...other, { customfield_id: LAX_FIELD_ID, value: "R" }],
      }),
    ).toBe(false);
  });

  it("does not change what it was given", () => {
    const original = { reference_number: "LAX-SHOP-INV-1" };
    stamp.body(original);
    expect(original).toEqual({ reference_number: "LAX-SHOP-INV-1" });
  });

  it("calls a body unmarked when any one mark is missing", () => {
    const marked = stamp.body({
      contact_name: "Ada",
      reference_number: "R",
      custom_fields: [{ customfield_id: LAX_FIELD_ID, value: "R" }],
      line_items: [{ rate: 1 }],
    }) as Json;
    expect(stamp.isMarked(marked)).toBe(true);
    expect(stamp.isMarked({ ...marked, tags: undefined })).toBe(false);
    expect(stamp.isMarked({ ...marked, tags: [{ tag_id: "1", tag_option_id: "2" }] })).toBe(false);
    expect(stamp.isMarked({ ...marked, reference_number: "R" })).toBe(false);
    expect(stamp.isMarked({ ...marked, contact_name: "Ada" })).toBe(false);
    expect(
      stamp.isMarked({ ...marked, custom_fields: [{ customfield_id: LAX_FIELD_ID, value: "R" }] }),
    ).toBe(false);
    expect(stamp.isMarked({ ...marked, line_items: [{ rate: 1 }] })).toBe(false);
    expect(stamp.isMarked(null)).toBe(false);
    expect(stamp.isMarked("TEST-")).toBe(false);
  });

  it("marks nothing in live", () => {
    expect(NO_STAMP.value("LAX-SHOP-INV-1")).toBe("LAX-SHOP-INV-1");
    const body = { reference_number: "R" };
    expect(NO_STAMP.body(body)).toBe(body);
  });
});

describe("stamp policy", () => {
  const withTag = {
    organizationId: "9000000000001",
    testData: TEST_DATA_TAG,
    laxReferenceField: { fieldId: LAX_FIELD_ID, apiName: "cf_lax_reference" },
  };

  it("stamps test_org with the organisation's own tag, and only there", () => {
    const choice = new StampPolicy("test_org").for(withTag);
    expect(choice.ok && choice.stamp.value("R")).toBe("TEST-R");
    for (const mode of ["live", "dry_run"] as const) {
      const other = new StampPolicy(mode).for(withTag);
      expect(other.ok && other.stamp.value("R")).toBe("R");
    }
  });

  it("refuses a test organisation with no testData block, but never asks live for one", () => {
    const bare = { ...withTag, testData: undefined };
    expect(new StampPolicy("test_org").for(bare)).toEqual({
      ok: false,
      reason: "zoho_books_test_stamp_missing",
    });
    expect(new StampPolicy("live").for(bare).ok).toBe(true);
  });
});

describe("org settings: testData", () => {
  const raw = () => structuredClone(rawOrgSettings()) as Record<string, Json>;
  const codeOf = (input: unknown) => {
    try {
      parseOrgConfigs(input);
      return "accepted";
    } catch (error) {
      if (error instanceof ZohoBooksConfigError) return error.code;
      throw error;
    }
  };

  it("reads the tag and option of a test organisation", () => {
    expect(parseOrgConfigs(raw()).london_art_exchange?.testData).toEqual(TEST_DATA_TAG);
  });

  it("accepts a test organisation with no block (it is then refused at write time)", () => {
    const input = raw();
    // biome-ignore lint/performance/noDelete: building a partial fixture
    delete (input.london_art_exchange as Json).testData;
    expect(parseOrgConfigs(input).london_art_exchange?.testData).toBeUndefined();
  });

  it("refuses a block with a missing or malformed id", () => {
    for (const bad of [
      {},
      { tagId: "x", tagOptionId: "9400000000002" },
      { tagId: "9400000000001" },
    ]) {
      const input = raw();
      (input.london_art_exchange as Json).testData = bad;
      expect(codeOf(input)).toMatch(/^org_london_art_exchange_test_data_/);
    }
    const input = raw();
    (input.london_art_exchange as Json).testData = "tag";
    expect(codeOf(input)).toBe("org_london_art_exchange_test_data_missing");
  });

  it("does not read a block on a live organisation, which is never marked", () => {
    const input = raw();
    (input.london_art_exchange as Json).environment = "live";
    expect(parseOrgConfigs(input).london_art_exchange?.testData).toBeUndefined();
  });
});

describe("test_org: every write is marked", () => {
  it("carries the TEST prefix and the Test data tag on every POST and PUT body", async () => {
    const h = await createAdapterHarness();
    await writeEveryKind(h);
    const writes = writesOf(h);
    expect(writes.map((w) => `${w.method} ${w.path.replace(/\/\d+(?=\/|$)/g, "/{id}")}`)).toEqual(
      EVERY_WRITE,
    );
    for (const write of writes) {
      const at = `${write.method} ${write.path}`;
      expect(hasTag(write.body.tags), at).toBe(true);
      for (const line of (write.body.line_items as Json[] | undefined) ?? []) {
        expect(hasTag(line.tags), `${at} line`).toBe(true);
      }
      for (const field of ["reference_number", "bill_number", "invoice_number"]) {
        const held = write.body[field];
        if (held !== undefined) expect(held, `${at} ${field}`).toMatch(/^TEST-/);
      }
      if (write.body.contact_name !== undefined) {
        expect(write.body.contact_name, `${at} contact_name`).toMatch(/^TEST /);
      }
      for (const field of (write.body.custom_fields as Json[] | undefined) ?? []) {
        if (field.customfield_id === LAX_FIELD_ID) {
          expect(field.value, `${at} LAX reference field`).toMatch(/^TEST-/);
        }
      }
    }
  });

  it("marks the names and numbers Books stores", async () => {
    const h = await createAdapterHarness();
    const { ports, settle } = h;
    issued(await settle(ports.contacts.upsertContact(buyer)));
    issued(await settle(ports.invoices.issueInvoice(shopInvoice("inv-n", "LAX-INV-000124"))));
    const [contactBody] = writesOf(h)
      .filter((w) => w.path.endsWith("/contacts"))
      .map((w) => w.body);
    const [invoiceBody] = writesOf(h)
      .filter((w) => w.path.endsWith("/invoices"))
      .map((w) => w.body);
    expect(contactBody).toMatchObject({
      contact_name: "TEST Test Buyer",
      custom_fields: [{ value: `TEST-${buyer.reference}` }],
    });
    expect(invoiceBody).toMatchObject({
      invoice_number: "TEST-LAX-INV-000124",
      reference_number: `TEST-${shopInvoice("inv-n", "LAX-INV-000124").reference}`,
    });
    for (const line of invoiceBody?.line_items as Json[]) expect(hasTag(line.tags)).toBe(true);
  });

  it("finds by the stamped reference, so a resend adopts the document the first send made", async () => {
    const h = await createAdapterHarness();
    const { ports, settle } = h;
    issued(await settle(ports.contacts.upsertContact(buyer)));
    const inv = shopInvoice("inv-dup");
    const first = issued(await settle(ports.invoices.issueInvoice(inv)));
    const again = issued(await settle(ports.invoices.issueInvoice(inv)));
    expect(again.providerId).toBe(first.providerId);
    expect(h.books.stored("london_art_exchange", "invoice")).toHaveLength(1);
    const found = await settle(ports.lookup.findDocument(inv));
    expect(found).toMatchObject({ status: "found", providerId: first.providerId });
    // The search was for the stamped value, never the bare reference.
    const searches = h.books.requests
      .filter((r) => r.method === "GET" && new URL(r.url).pathname.endsWith("/invoices"))
      .map((r) => new URL(r.url).searchParams.get("cf_lax_reference"));
    expect(searches.length).toBeGreaterThan(0);
    for (const value of searches) expect(value).toBe(`TEST-${inv.reference}`);
  });

  it("adopts the document when the answer to the first send was lost", async () => {
    const h = await createAdapterHarness();
    const { ports, settle } = h;
    issued(await settle(ports.contacts.upsertContact(buyer)));
    const inv = shopInvoice("inv-lost");
    h.faults.inject("timeout_after_commit");
    expect((await settle(ports.invoices.issueInvoice(inv))).status).toBe("unknown");
    const found = await settle(ports.lookup.findDocument(inv));
    expect(found.status).toBe("found");
    const resent = issued(await settle(ports.invoices.issueInvoice(inv)));
    expect("providerId" in found && found.providerId).toBe(resent.providerId);
    expect(h.books.stored("london_art_exchange", "invoice")).toHaveLength(1);
  });

  it("holds for a person a LAX-numbered invoice Books renumbered", async () => {
    const h = await createAdapterHarness();
    const { ports, settle } = h;
    issued(await settle(ports.contacts.upsertContact(buyer)));
    h.faults.inject("renumbered");
    const out = await settle(ports.invoices.issueInvoice(shopInvoice("inv-r", "LAX-INV-000125")));
    expect(out).toMatchObject({ status: "differs", reason: R.numberDiffers });
  });

  it("refuses a test organisation without its testData block and sends nothing", async () => {
    const raw = structuredClone(rawOrgSettings()) as Record<string, Json>;
    // biome-ignore lint/performance/noDelete: building a partial fixture
    delete (raw.london_art_exchange as Json).testData;
    const orgs = parseOrgConfigs({ london_art_exchange: raw.london_art_exchange });
    const calls: string[] = [];
    const reply = (verb: string) => async (_o: string, path: string) => {
      calls.push(`${verb} ${path}`);
      return zohoOk({ status: 200, body: {} });
    };
    const api = { get: reply("GET"), post: reply("POST"), put: reply("PUT") } as unknown as ZohoApi;
    const ports = createZohoBooksAdapter({
      api,
      orgs,
      budget: { consume: async () => ({ allowed: true, used: 1, limit: 1_000 }) },
      writes: { mode: "test_org", organizationIds: [SHOP_ORG_ID] },
    });
    const refused = { status: "rejected", reason: R.testStampMissing };
    expect(R.testStampMissing).toBe("zoho_books_test_stamp_missing");
    expect(await ports.contacts.upsertContact(buyer)).toEqual(refused);
    expect(await ports.invoices.issueInvoice(shopInvoice("inv-x"))).toEqual(refused);
    expect(await ports.lookup.findDocument(buyer)).toEqual({
      status: "unavailable",
      reason: R.testStampMissing,
    });
    expect(calls).toEqual([]);
  });
});

describe("write guard", () => {
  const orgs = testOrgConfigs();
  const spy = () => {
    const sent: { method: string; body: unknown }[] = [];
    const api = {
      get: async () => zohoOk({ status: 200, body: {} }),
      post: async (_o: string, _p: string, body: unknown) => {
        sent.push({ method: "POST", body });
        return zohoOk({ status: 200, body: {} });
      },
      put: async (_o: string, _p: string, body: unknown) => {
        sent.push({ method: "PUT", body });
        return zohoOk({ status: 200, body: {} });
      },
    } as unknown as ZohoApi;
    return { api, sent };
  };
  const unmarked = {
    reference_number: "LAX-SHOP-INV-1",
    custom_fields: [{ customfield_id: LAX_FIELD_ID, value: "LAX-SHOP-INV-1" }],
  };

  it("refuses a test_org POST or PUT whose body lacks the marks, before it is sent", async () => {
    const { api, sent } = spy();
    const guarded = new WriteGate({ mode: "test_org", organizationIds: [SHOP_ORG_ID] }, orgs).guard(
      api,
    );
    for (const call of [
      guarded.post(SHOP_ORG_ID, "/invoices", unmarked),
      guarded.put(SHOP_ORG_ID, "/contacts/1", { contact_name: "Ada" }),
      guarded.post(SHOP_ORG_ID, "/invoices", { ...unmarked, tags: [TEST_DATA_TAG] }),
    ]) {
      const reply = await call;
      expect(reply.ok).toBe(false);
      expect(!reply.ok && reply.error).toBeInstanceOf(ZohoValidationError);
      expect(!reply.ok && reply.error.code).toBe("test_stamp_missing");
    }
    expect(sent).toEqual([]);
  });

  it("reports a gate refusal under the same reason as a missing testData block", async () => {
    const { api, sent } = spy();
    const gate = new WriteGate({ mode: "test_org", organizationIds: [SHOP_ORG_ID] }, orgs);
    const reply = await gate.guard(api).post(SHOP_ORG_ID, "/invoices", {});
    if (reply.ok) throw new Error("expected a refusal");
    expect(toIssueFailure(reply.error)).toEqual({ status: "rejected", reason: R.testStampMissing });
    expect(R.testStampMissing).toBe("zoho_books_test_stamp_missing");
    expect(sent).toEqual([]);
  });

  it("lets a fully marked test_org body through", async () => {
    const { api, sent } = spy();
    const gate = new WriteGate({ mode: "test_org", organizationIds: [SHOP_ORG_ID] }, orgs);
    const stamp = gate.stamps.for(orgs.london_art_exchange as never);
    if (!stamp.ok) throw new Error("fixture has testData");
    const body = stamp.stamp.body(unmarked);
    expect((await gate.guard(api).post(SHOP_ORG_ID, "/invoices", body)).ok).toBe(true);
    expect(sent).toEqual([{ method: "POST", body }]);
  });

  it("refuses every write when the organisation has no testData, even a marked-looking body", async () => {
    const raw = structuredClone(rawOrgSettings()) as Record<string, Json>;
    // biome-ignore lint/performance/noDelete: building a partial fixture
    delete (raw.london_art_exchange as Json).testData;
    const bare = parseOrgConfigs({ london_art_exchange: raw.london_art_exchange });
    const { api, sent } = spy();
    const guarded = new WriteGate({ mode: "test_org", organizationIds: [SHOP_ORG_ID] }, bare).guard(
      api,
    );
    const reply = await guarded.post(SHOP_ORG_ID, "/invoices", {
      ...unmarked,
      tags: [TEST_DATA_TAG],
    });
    expect(reply.ok).toBe(false);
    expect(sent).toEqual([]);
  });
});

describe("live: nothing is marked", () => {
  it("sends bodies with no TEST prefix and no tag, and finds by the bare reference", async () => {
    const h = await createAdapterHarness({ environment: "live" });
    await writeEveryKind(h);
    const writes = writesOf(h);
    expect(writes.map((w) => `${w.method} ${w.path.replace(/\/\d+(?=\/|$)/g, "/{id}")}`)).toEqual(
      EVERY_WRITE,
    );
    for (const write of writes) {
      const text = JSON.stringify(write.body);
      expect(text, `${write.method} ${write.path}`).not.toMatch(/TEST/);
      expect(text, `${write.method} ${write.path}`).not.toMatch(/"tags"/);
      expect(text, `${write.method} ${write.path}`).not.toContain(TEST_DATA_TAG.tagId);
    }
    const inv = shopInvoice("inv-live");
    issued(await h.settle(h.ports.invoices.issueInvoice(inv)));
    const searched = h.books.requests
      .filter((r) => r.method === "GET")
      .map((r) => new URL(r.url).searchParams.get("cf_lax_reference"))
      .filter((v): v is string => v !== null);
    expect(searched.length).toBeGreaterThan(0);
    for (const value of searched) expect(value.startsWith("TEST-")).toBe(false);
  });
});
