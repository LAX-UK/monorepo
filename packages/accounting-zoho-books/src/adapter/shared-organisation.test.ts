import {
  DOCUMENT_KINDS,
  type Invoice,
  PRODUCTS,
  type Product,
  buildContact,
  laxReference,
  projectBidInvoiceRaised,
  projectShopOrderPaid,
} from "@auction/accounting-domain";
import { describe, expect, it } from "vitest";
import { rawOrgSettings } from "../testing/org-fixtures.js";
import { parseBooksDestinationBinding } from "./destination-binding.js";
import { contactReferenceValue } from "./mappers/contact.js";
import { invoiceBody, invoiceQuery } from "./mappers/invoice.js";
import { parseOrgConfigs } from "./org-config.js";
import {
  BOOKS_ORGANISATIONS,
  BOOKS_TEST_DEPLOYMENT_ORGANISATIONS,
  TEST_SHARED_ORGANISATION_ID,
  booksOrganisationsFor,
} from "./organisations.js";
import { StampPolicy } from "./test-stamp.js";

const SHARED = "20121345788";
const BID = "london_auction_xchange";
const SHOP = "london_art_exchange";
const OTHER = "20199999999";
const ENVS = ["production", "development", undefined] as const;

type Raw = Record<string, Record<string, unknown>>;

/** The settings that belong to the organisation, not the entity: one set per Books organisation. */
const ORGANISATION_LEVEL = [
  "laxReferenceField",
  "duplicateValueZohoCodes",
  "stripe",
  "testData",
] as const;

/**
 * The fixture settings with both entities on one organisation, as the test deployment sets them:
 * the Bid block's organisation-level settings are copied onto the Shop block, since an
 * organisation has one reference field, one clearing account, one Stripe setup and one tag.
 */
function sharedSettings(id = SHARED, environment: "test" | "live" = "test"): Raw {
  const raw = structuredClone(rawOrgSettings()) as Raw;
  const bid = raw[BID] as Record<string, unknown>;
  for (const entity of [SHOP, BID]) {
    const own = raw[entity] as Record<string, unknown>;
    const shared = Object.fromEntries(
      ORGANISATION_LEVEL.map((key) => [key, structuredClone(bid[key])]),
    );
    raw[entity] = {
      ...own,
      ...shared,
      payments: {
        ...(own.payments as object),
        depositAccountId: (bid.payments as Raw).depositAccountId,
      },
      organizationId: id,
      environment,
    };
  }
  return raw;
}

const code = (run: () => unknown) => {
  try {
    run();
    return "ok";
  } catch (error) {
    return (error as { code?: string }).code;
  }
};

describe("test deployment binding table", () => {
  it("names the shared Bid organisation for every product under test_org, and nothing else", () => {
    expect(TEST_SHARED_ORGANISATION_ID).toBe(SHARED);
    expect(BOOKS_TEST_DEPLOYMENT_ORGANISATIONS).toEqual({
      test_org: { bid: SHARED, shop: SHARED, lax_art: SHARED },
    });
  });

  it("is read only when APP_ENV is exactly test", () => {
    expect(booksOrganisationsFor("test")).toBe(BOOKS_TEST_DEPLOYMENT_ORGANISATIONS);
    for (const appEnv of [...ENVS, "TEST", "staging", ""]) {
      expect(booksOrganisationsFor(appEnv)).toBe(BOOKS_ORGANISATIONS);
    }
  });

  it("never holds an id that is also in the production table", () => {
    const ids = (binding: Record<string, Record<string, string> | undefined>) =>
      Object.values(binding).flatMap((perProduct) => Object.values(perProduct ?? {}));
    const inProduction = new Set(ids(BOOKS_ORGANISATIONS));
    expect(ids(BOOKS_TEST_DEPLOYMENT_ORGANISATIONS).filter((id) => inProduction.has(id))).toEqual(
      [],
    );
    // An id is test_org only in the test table and live only in the production table.
    expect(Object.keys(BOOKS_ORGANISATIONS).filter((mode) => mode === "test_org")).toEqual([]);
    expect(Object.keys(BOOKS_TEST_DEPLOYMENT_ORGANISATIONS)).toEqual(["test_org"]);
  });
});

describe("shared organisation in parseOrgConfigs", () => {
  it("is accepted on test for exactly the shared id, as a test organisation", () => {
    const configs = parseOrgConfigs(sharedSettings(), { appEnv: "test" });
    expect(configs.london_art_exchange?.organizationId).toBe(SHARED);
    expect(configs.london_auction_xchange?.organizationId).toBe(SHARED);
  });

  it("is refused on production, development and an unset environment", () => {
    for (const appEnv of ENVS) {
      expect(code(() => parseOrgConfigs(sharedSettings(), { appEnv }))).toBe(
        "org_configs_shared_organization",
      );
    }
    expect(code(() => parseOrgConfigs(sharedSettings()))).toBe("org_configs_shared_organization");
  });

  it("refuses a different shared id on test", () => {
    expect(code(() => parseOrgConfigs(sharedSettings(OTHER), { appEnv: "test" }))).toBe(
      "org_configs_shared_organization",
    );
  });

  it("refuses the shared id declared live on test", () => {
    expect(code(() => parseOrgConfigs(sharedSettings(SHARED, "live"), { appEnv: "test" }))).toBe(
      "org_configs_shared_organization",
    );
  });

  it("is accepted when the two blocks hold equal organisation-level settings", () => {
    const configs = parseOrgConfigs(sharedSettings(), { appEnv: "test" });
    const [shop, bid] = [configs[SHOP], configs[BID]];
    expect(shop?.laxReferenceField).toEqual(bid?.laxReferenceField);
    expect(shop?.payments.depositAccountId).toBe(bid?.payments.depositAccountId);
    expect(shop?.stripe).toEqual(bid?.stripe);
    expect(shop?.testData).toEqual(bid?.testData);
  });

  describe("refuses blocks whose organisation-level settings differ", () => {
    const differing: [string, (shop: Record<string, unknown>) => void][] = [
      [
        "laxReferenceField",
        (shop) => {
          shop.laxReferenceField = { fieldId: "9999999999991", apiName: "cf_other_reference" };
        },
      ],
      [
        "duplicateValueZohoCodes",
        (shop) => {
          shop.duplicateValueZohoCodes = [3062, 3063];
        },
      ],
      [
        "payments.depositAccountId",
        (shop) => {
          shop.payments = { ...(shop.payments as object), depositAccountId: "9999999999992" };
        },
      ],
      [
        "stripe",
        (shop) => {
          shop.stripe = { feesAccountId: "9999999999993", bankAccountId: "9999999999994" };
        },
      ],
      [
        "stripe (absent on one block)",
        (shop) => {
          shop.stripe = undefined;
        },
      ],
      [
        "testData",
        (shop) => {
          shop.testData = { tagId: "9999999999995", tagOptionId: "9999999999996" };
        },
      ],
    ];
    for (const [name, change] of differing) {
      it(name, () => {
        const raw = sharedSettings();
        change(raw[SHOP] as Record<string, unknown>);
        expect(code(() => parseOrgConfigs(raw, { appEnv: "test" }))).toBe(
          "org_configs_shared_organization_settings_differ",
        );
      });
    }
  });

  it("does not require entities on different organisations to agree", () => {
    const configs = parseOrgConfigs(rawOrgSettings(), { appEnv: "test" });
    expect(configs[SHOP]?.laxReferenceField.fieldId).not.toBe(
      configs[BID]?.laxReferenceField.fieldId,
    );
  });

  it("still refuses the Art organisation on test, shared or not", () => {
    expect(code(() => parseOrgConfigs(sharedSettings("20111816759"), { appEnv: "test" }))).toBe(
      "protected_organization",
    );
  });
});

describe("shared organisation in parseBooksDestinationBinding", () => {
  const table = BOOKS_TEST_DEPLOYMENT_ORGANISATIONS;
  const shared = () => parseOrgConfigs(sharedSettings(), { appEnv: "test" });

  it("accepts the Shop and Art bindings to the shared Bid organisation on test", () => {
    expect(parseBooksDestinationBinding(table, shared(), { appEnv: "test" })).toEqual(table);
  });

  it("refuses a Shop binding to the Bid organisation on production and development", () => {
    const bidOnly = { london_auction_xchange: shared().london_auction_xchange };
    expect(parseBooksDestinationBinding(table, bidOnly, { appEnv: "test" })).toEqual(table);
    for (const appEnv of ENVS) {
      expect(code(() => parseBooksDestinationBinding(table, bidOnly, { appEnv }))).toBe(
        "destination_binding_wrong_entity",
      );
    }
  });

  it("refuses any other organisation under test_org on test", () => {
    for (const product of PRODUCTS) {
      expect(
        code(() =>
          parseBooksDestinationBinding({ test_org: { [product]: OTHER } }, shared(), {
            appEnv: "test",
          }),
        ),
      ).toBe("destination_binding_not_test_org");
    }
  });

  it("refuses the Art organisation under test_org on test", () => {
    expect(
      code(() =>
        parseBooksDestinationBinding({ test_org: { shop: "20111816759" } }, shared(), {
          appEnv: "test",
        }),
      ),
    ).toBe("destination_binding_protected_org");
  });

  it("still requires the shared organisation to be configured as a test one", () => {
    const orgs = parseOrgConfigs(sharedSettings(), { appEnv: "test" });
    const live = {
      ...orgs,
      london_art_exchange: orgs.london_art_exchange && {
        ...orgs.london_art_exchange,
        environment: "live" as const,
      },
    };
    expect(code(() => parseBooksDestinationBinding(table, live, { appEnv: "test" }))).toBe(
      "destination_binding_wrong_environment",
    );
  });
});

describe("what sharing one organisation changes", () => {
  const SOURCE = "order-1";

  it("marks Bid then Shop writes to the shared organisation with the TEST- prefix on the one reference field", () => {
    const configs = parseOrgConfigs(sharedSettings(), { appEnv: "test" });
    const policy = new StampPolicy("test_org");
    const fieldId = configs[BID]?.laxReferenceField.fieldId ?? "";
    for (const entity of [BID, SHOP] as const) {
      const org = configs[entity];
      if (!org) throw new Error("both entities are configured");
      const choice = policy.for(org);
      if (!choice.ok) throw new Error("stamp");
      const body = choice.stamp.body({
        reference_number: "LAX-X-INV-1",
        custom_fields: [{ customfield_id: org.laxReferenceField.fieldId, value: "LAX-X-INV-1" }],
      });
      expect(body.reference_number).toBe("TEST-LAX-X-INV-1");
      expect(body.custom_fields).toEqual([{ customfield_id: fieldId, value: "TEST-LAX-X-INV-1" }]);
      expect(choice.stamp.isMarked(body)).toBe(true);
    }
  });

  it("gives no two products the same reference or contact reference for one source id", () => {
    const refs = PRODUCTS.flatMap((product) =>
      DOCUMENT_KINDS.map((kind) => {
        const ref = laxReference(product, kind, SOURCE);
        if (!ref.ok) throw new Error("reference");
        return ref.value;
      }),
    );
    expect(new Set(refs).size).toBe(refs.length);
    const contacts = PRODUCTS.map((product: Product) => {
      const contact = buildContact({ product, sourceId: SOURCE, name: "Test Buyer", email: null });
      if (!contact.ok) throw new Error("contact");
      return contactReferenceValue(contact.value.reference, "customer");
    });
    expect(new Set(contacts).size).toBe(PRODUCTS.length);
  });

  it("keeps the two number series apart: a Shop send never takes the Bid series, a Bid send never a LAX-INV- number", () => {
    const configs = parseOrgConfigs(sharedSettings(), { appEnv: "test" });
    const bidOrg = configs.london_auction_xchange;
    const shopOrg = configs.london_art_exchange;
    if (!bidOrg || !shopOrg) throw new Error("both entities are configured");

    const bid = projectBidInvoiceRaised({
      invoiceId: "0b6a4f8e-3c41-4c55-9d7e-1f0e2a3b4c5d",
      buyer: { legalEntityId: "5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f", name: "B", email: null },
      raisedOn: "2026-11-12",
      dueOn: "2026-11-26",
      lines: [{ kind: "hammer", label: "Hammer price", amountPence: 5_000 }],
    });
    const shop = projectShopOrderPaid({
      orderId: "5b6a7c1e-1111-4a5b-8c9d-000000000001",
      invoiceNumber: "LAX-INV-000124",
      buyer: { partyId: "5b6a7c1e-2222-4a5b-8c9d-000000000002", name: "B", email: null },
      paidOn: "2026-11-12",
      totalPence: 12_500,
      lines: [
        {
          id: "a",
          kind: "goods",
          label: "Print",
          grossPence: 12_500,
          vatTreatment: null,
          vatPence: null,
        },
      ],
      delivery: { scope: "uk", label: "UK insured delivery", grossPence: 0, vatPence: null },
    });
    if (!bid.ok || !shop.ok) throw new Error("projection");
    const bidInvoice = bid.value.documents[1] as Invoice;
    const shopInvoice = shop.value.documents[1] as Invoice;

    const bidBody = invoiceBody(bidInvoice, "c", bidOrg);
    const shopBody = invoiceBody(shopInvoice, "c", shopOrg);
    if (!bidBody.ok || !shopBody.ok) throw new Error("mapping");

    // Bid: the organisation's series, automatic numbering on, no LAX-INV- number.
    expect(bidBody.value.autonumbergenerationgroup_id).toBe(bidOrg.numberSeriesIds.invoice);
    expect(bidBody.value.invoice_number).toBeUndefined();
    expect(invoiceQuery(bidInvoice)).toBeUndefined();
    // Shop: its own LAX-INV- number, automatic numbering off, no series named.
    expect(shopBody.value.invoice_number).toBe("LAX-INV-000124");
    expect(shopBody.value.autonumbergenerationgroup_id).toBeUndefined();
    expect(invoiceQuery(shopInvoice)).toEqual({ ignore_auto_number_generation: "true" });
    // Even when the Shop's settings name a series, the Shop number wins and the series is unused.
    const withSeries = { ...shopOrg, numberSeriesIds: { invoice: "999999" } };
    const shopWithSeries = invoiceBody(shopInvoice, "c", withSeries);
    if (!shopWithSeries.ok) throw new Error("mapping");
    expect(shopWithSeries.value.autonumbergenerationgroup_id).toBeUndefined();
  });
});
