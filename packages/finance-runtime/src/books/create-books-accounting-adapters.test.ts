import { buildContact } from "@auction/accounting-domain";
import {
  ART_LIVE_ORGANISATION_ID,
  BOOKS_ORGANISATIONS,
  BOOKS_TEST_DEPLOYMENT_ORGANISATIONS,
  TEST_SHARED_ORGANISATION_ID,
} from "@auction/accounting-zoho-books";
import { BID_ORG_ID, rawOrgSettings } from "@auction/accounting-zoho-books/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createBooksAccountingAdapters } from "./create-books-accounting-adapters.js";

const config = (environment: "test" | "live" = "test") => {
  const raw = rawOrgSettings() as Record<string, Record<string, unknown>>;
  return JSON.stringify(
    Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, { ...v, environment }])),
  );
};

describe("Books accounting adapters", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("builds nothing without organisation settings, so nothing runs", () => {
    expect(createBooksAccountingAdapters({})).toBeNull();
    expect(createBooksAccountingAdapters({ ZOHO_BOOKS_ORG_CONFIG: "  " })).toBeNull();
  });

  it("refuses broken settings when the worker starts", () => {
    expect(() => createBooksAccountingAdapters({ ZOHO_BOOKS_ORG_CONFIG: "{" })).toThrow(
      "ZOHO_BOOKS_ORG_CONFIG is not valid JSON",
    );
    expect(() => createBooksAccountingAdapters({ ZOHO_BOOKS_ORG_CONFIG: "{}" })).toThrow();
  });

  it("builds the rehearsal only, even for a live organisation: no setting enables a write", () => {
    for (const environment of ["test", "live"] as const) {
      const built = createBooksAccountingAdapters({ ZOHO_BOOKS_ORG_CONFIG: config(environment) });
      expect(Object.keys(built?.byMode ?? {})).toEqual(["dry_run"]);
      expect(built?.transientErrorPrefixes).toContain("zoho_books_rate_limited_");
    }
  });

  it("the rehearsal reaches no organisation, and nothing is bound for a writing mode by default", () => {
    const built = createBooksAccountingAdapters({ ZOHO_BOOKS_ORG_CONFIG: config("live") });
    expect(built?.byMode.dry_run?.destination.destinationFor("bid")).toEqual({ kind: "none" });
    expect(built?.destinations).toEqual({});
  });

  it("binds nothing by default: the organisations each mode may reach are named in code, and none yet", () => {
    expect(BOOKS_ORGANISATIONS).toEqual({});
    expect(
      createBooksAccountingAdapters({ ZOHO_BOOKS_ORG_CONFIG: config("test") })?.destinations,
    ).toEqual({});
  });

  it("reads the test table only on APP_ENV=test, with both entities on the one shared organisation", () => {
    const raw = rawOrgSettings() as Record<string, Record<string, unknown>>;
    // Entities on one organisation must agree on its organisation-level settings.
    const art = raw.london_art_exchange as Record<string, unknown>;
    const onShared = (block: Record<string, unknown>) => ({
      ...block,
      environment: "test",
      organizationId: TEST_SHARED_ORGANISATION_ID,
      laxReferenceField: art.laxReferenceField,
      duplicateValueZohoCodes: art.duplicateValueZohoCodes,
      payments: art.payments,
      stripe: art.stripe,
      testData: art.testData,
    });
    const shared = JSON.stringify(
      Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, onShared(v)])),
    );
    const test = createBooksAccountingAdapters({ ZOHO_BOOKS_ORG_CONFIG: shared, APP_ENV: "test" });
    expect(test?.destinations).toEqual(BOOKS_TEST_DEPLOYMENT_ORGANISATIONS);
    for (const APP_ENV of ["production", "development", undefined] as const) {
      expect(() =>
        createBooksAccountingAdapters({ ZOHO_BOOKS_ORG_CONFIG: shared, APP_ENV }),
      ).toThrow("zoho_books_config_org_configs_shared_organization");
      expect(
        createBooksAccountingAdapters({ ZOHO_BOOKS_ORG_CONFIG: config("test"), APP_ENV })
          ?.destinations,
      ).toEqual({});
    }
  });

  it("binds a test_org product to its test organisation, and refuses to start when the settings call it live", () => {
    const organisations = { test_org: { bid: BID_ORG_ID } };
    expect(
      createBooksAccountingAdapters({ ZOHO_BOOKS_ORG_CONFIG: config("test") }, organisations)
        ?.destinations,
    ).toEqual(organisations);
    expect(() =>
      createBooksAccountingAdapters({ ZOHO_BOOKS_ORG_CONFIG: config("live") }, organisations),
    ).toThrow("zoho_books_config_destination_binding_wrong_environment");
  });

  it("refuses to start when the settings declare the live organisation a test one", () => {
    // The live organisation is named once, under live: configuring it as `test` cannot make it a
    // rehearsal target, whatever else is typed.
    expect(() =>
      createBooksAccountingAdapters(
        { ZOHO_BOOKS_ORG_CONFIG: config("test") },
        { live: { bid: BID_ORG_ID } },
      ),
    ).toThrow("zoho_books_config_destination_binding_wrong_environment");
  });

  it("the rehearsal answers without any network call", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const built = createBooksAccountingAdapters({ ZOHO_BOOKS_ORG_CONFIG: config() });
    const contact = buildContact({ product: "bid", sourceId: "buyer-1", name: "A Buyer" });
    if (!contact.ok) throw new Error(contact.refusal.message);
    const outcome = await built?.byMode.dry_run?.contacts.upsertContact(contact.value);
    expect(outcome?.status).toBe("issued");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  describe("the Art organisation, which holds live sales", () => {
    const withArt = (environment: "test" | "live" | null) => {
      const raw = structuredClone(rawOrgSettings()) as Record<string, Record<string, unknown>>;
      const shop = raw.london_art_exchange as Record<string, unknown>;
      shop.organizationId = ART_LIVE_ORGANISATION_ID;
      shop.environment = environment ?? undefined;
      return JSON.stringify(raw);
    };

    it("fails the start-up on test and development whatever the settings declare", () => {
      for (const APP_ENV of ["test", "development", undefined] as const) {
        for (const environment of ["test", "live", null] as const) {
          expect(() =>
            createBooksAccountingAdapters({ APP_ENV, ZOHO_BOOKS_ORG_CONFIG: withArt(environment) }),
          ).toThrow("zoho_books_config_protected_organization");
        }
      }
    });

    it("says which setting holds the id and why, without printing the settings", () => {
      const settings = withArt("live");
      let message = "";
      try {
        createBooksAccountingAdapters({ APP_ENV: "test", ZOHO_BOOKS_ORG_CONFIG: settings });
      } catch (error) {
        message = error instanceof Error ? error.message : "";
      }
      expect(message).toContain(ART_LIVE_ORGANISATION_ID);
      expect(message).toContain("ZOHO_BOOKS_ORG_CONFIG");
      expect(message).toContain("APP_ENV=production");
      expect(message).not.toContain("cf_lax_reference");
    });

    it("refuses a binding that names it outside production", () => {
      expect(() =>
        createBooksAccountingAdapters(
          { APP_ENV: "test", ZOHO_BOOKS_ORG_CONFIG: config("test") },
          { test_org: { shop: ART_LIVE_ORGANISATION_ID } },
        ),
      ).toThrow("zoho_books_config_destination_binding_protected_org");
      expect(() =>
        createBooksAccountingAdapters(
          { APP_ENV: "development", ZOHO_BOOKS_ORG_CONFIG: config("test") },
          { live: { shop: ART_LIVE_ORGANISATION_ID } },
        ),
      ).toThrow("zoho_books_config_destination_binding_protected_org");
    });

    it("starts in production when the organisation is configured live", () => {
      const built = createBooksAccountingAdapters(
        { APP_ENV: "production", ZOHO_BOOKS_ORG_CONFIG: withArt("live") },
        { live: { shop: ART_LIVE_ORGANISATION_ID } },
      );
      expect(built?.organisationIds.london_art_exchange).toBe(ART_LIVE_ORGANISATION_ID);
    });

    it("refuses it in production when configured as a test organisation", () => {
      expect(() =>
        createBooksAccountingAdapters({
          APP_ENV: "production",
          ZOHO_BOOKS_ORG_CONFIG: withArt("test"),
        }),
      ).toThrow("zoho_books_config_protected_organization");
    });
  });
});
