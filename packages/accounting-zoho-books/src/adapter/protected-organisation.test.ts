import { describe, expect, it } from "vitest";
import { ZohoBooksConfigError } from "../config.js";
import { BID_ORG_ID, SHOP_ORG_ID, rawOrgSettings } from "../testing/org-fixtures.js";
import { parseBooksDestinationBinding } from "./destination-binding.js";
import { type ZohoOrgConfigs, parseOrgConfigs } from "./org-config.js";
import {
  ART_LIVE_ORGANISATION_ID,
  type ZohoProcessEnvironment,
  artOrganisationAllowed,
  assertNoArtOrganisationOutsideProduction,
} from "./protected-organisation.js";
import { WriteGate } from "./write-gate.js";

const NOT_PRODUCTION = ["test", "development", undefined] as const;
const DECLARED = ["test", "live", undefined] as const;

type Raw = Record<string, Record<string, unknown>>;

/** The fixture settings with the Shop organisation moved onto the Art organisation id. */
function artRaw(environment: "test" | "live" | undefined): Raw {
  const raw = structuredClone(rawOrgSettings()) as Raw;
  const shop = raw.london_art_exchange as Record<string, unknown>;
  shop.organizationId = ART_LIVE_ORGANISATION_ID;
  if (environment === undefined) {
    // biome-ignore lint/performance/noDelete: modelling settings that omit the environment
    delete shop.environment;
  } else {
    shop.environment = environment;
  }
  return raw;
}

function codeOf(run: () => unknown): { code: string; message: string } | "accepted" {
  try {
    run();
  } catch (error) {
    if (error instanceof ZohoBooksConfigError) return { code: error.code, message: error.message };
    throw error;
  }
  return "accepted";
}

function artOrgs(): ZohoOrgConfigs {
  return parseOrgConfigs(artRaw("live"), { appEnv: "production" });
}

describe("the Art organisation id", () => {
  it("is the live Art organisation", () => {
    expect(ART_LIVE_ORGANISATION_ID).toBe("20111816759");
  });

  it("is usable only in production, by the live mode, for a live organisation", () => {
    const production = { appEnv: "production", mode: "live", environment: "live" } as const;
    expect(artOrganisationAllowed(production)).toBe(true);
    expect(artOrganisationAllowed({ ...production, appEnv: "test" })).toBe(false);
    expect(artOrganisationAllowed({ ...production, appEnv: "development" })).toBe(false);
    expect(artOrganisationAllowed({ ...production, appEnv: undefined })).toBe(false);
    expect(artOrganisationAllowed({ ...production, mode: "test_org" })).toBe(false);
    expect(artOrganisationAllowed({ ...production, mode: "dry_run" })).toBe(false);
    expect(artOrganisationAllowed({ ...production, environment: "test" })).toBe(false);
    expect(artOrganisationAllowed({ ...production, environment: undefined })).toBe(false);
  });
});

describe("parseOrgConfigs and the Art organisation", () => {
  for (const appEnv of NOT_PRODUCTION) {
    for (const environment of DECLARED) {
      it(`refuses it on APP_ENV=${appEnv ?? "unset"} declared ${environment ?? "with no environment"}`, () => {
        const result = codeOf(() => parseOrgConfigs(artRaw(environment), { appEnv }));
        expect(result).not.toBe("accepted");
        if (result === "accepted") return;
        expect(result.code).toBe("protected_organization");
        expect(result.message).toContain(ART_LIVE_ORGANISATION_ID);
      });
    }
  }

  it("refuses it when no process environment is given at all", () => {
    expect(codeOf(() => parseOrgConfigs(artRaw("live")))).toMatchObject({
      code: "protected_organization",
    });
  });

  it("refuses it under either entity", () => {
    const raw = structuredClone(rawOrgSettings()) as Raw;
    (raw.london_auction_xchange as Record<string, unknown>).organizationId =
      ART_LIVE_ORGANISATION_ID;
    expect(codeOf(() => parseOrgConfigs(raw, { appEnv: "test" }))).toMatchObject({
      code: "protected_organization",
    });
  });

  it("accepts it in production when declared live", () => {
    const orgs = parseOrgConfigs(artRaw("live"), { appEnv: "production" });
    expect(orgs.london_art_exchange?.organizationId).toBe(ART_LIVE_ORGANISATION_ID);
  });

  it("refuses it in production when declared test", () => {
    expect(codeOf(() => parseOrgConfigs(artRaw("test"), { appEnv: "production" }))).toMatchObject({
      code: "protected_organization",
    });
  });

  it("leaves other organisations alone on every environment", () => {
    for (const appEnv of [...NOT_PRODUCTION, "production" as const]) {
      expect(codeOf(() => parseOrgConfigs(rawOrgSettings(), { appEnv }))).toBe("accepted");
    }
  });
});

describe("WriteGate and the Art organisation", () => {
  it("refuses it on test and development for either writing mode", () => {
    const orgs = artOrgs();
    for (const appEnv of NOT_PRODUCTION) {
      for (const mode of ["test_org", "live"] as const) {
        const result = codeOf(
          () =>
            new WriteGate({ mode, organizationIds: [ART_LIVE_ORGANISATION_ID] }, orgs, { appEnv }),
        );
        expect(result).toMatchObject({ code: "write_allow_list_protected_org" });
        if (result !== "accepted") expect(result.message).toContain(ART_LIVE_ORGANISATION_ID);
      }
    }
  });

  it("refuses it when no process environment is given", () => {
    expect(
      codeOf(
        () =>
          new WriteGate({ mode: "live", organizationIds: [ART_LIVE_ORGANISATION_ID] }, artOrgs()),
      ),
    ).toMatchObject({ code: "write_allow_list_protected_org" });
  });

  it("refuses it in production for the test_org mode", () => {
    expect(
      codeOf(
        () =>
          new WriteGate(
            { mode: "test_org", organizationIds: [ART_LIVE_ORGANISATION_ID] },
            artOrgs(),
            {
              appEnv: "production",
            },
          ),
      ),
    ).toMatchObject({ code: "write_allow_list_protected_org" });
  });

  it("refuses it in production when listed with an organisation that is allowed", () => {
    const orgs = parseOrgConfigs(
      {
        ...artRaw("live"),
        london_auction_xchange: { ...artRaw("live").london_auction_xchange, environment: "live" },
      },
      { appEnv: "production" },
    );
    expect(
      codeOf(
        () =>
          new WriteGate(
            { mode: "test_org", organizationIds: [ART_LIVE_ORGANISATION_ID, BID_ORG_ID] },
            orgs,
            {
              appEnv: "production",
            },
          ),
      ),
    ).toMatchObject({ code: "write_allow_list_protected_org" });
  });

  it("accepts it in production under live, and permits writes to it only there", () => {
    const gate = new WriteGate(
      { mode: "live", organizationIds: [ART_LIVE_ORGANISATION_ID] },
      artOrgs(),
      { appEnv: "production" },
    );
    expect(gate.permits(ART_LIVE_ORGANISATION_ID)).toBe(true);
    expect(gate.permits(SHOP_ORG_ID)).toBe(false);
  });

  it("permits nothing for it in dry run, on any environment", () => {
    for (const appEnv of [...NOT_PRODUCTION, "production" as const]) {
      const gate = new WriteGate({ mode: "dry_run" }, artOrgs(), { appEnv });
      expect(gate.permits(ART_LIVE_ORGANISATION_ID)).toBe(false);
    }
  });

  it("still permits ordinary test organisations on test", () => {
    const gate = new WriteGate(
      { mode: "test_org", organizationIds: [SHOP_ORG_ID] },
      parseOrgConfigs(rawOrgSettings(), { appEnv: "test" }),
      { appEnv: "test" },
    );
    expect(gate.permits(SHOP_ORG_ID)).toBe(true);
    expect(gate.permits(ART_LIVE_ORGANISATION_ID)).toBe(false);
  });

  it("does not let a path that bypassed the constructor write to it", () => {
    const gate = new WriteGate(
      { mode: "test_org", organizationIds: [SHOP_ORG_ID] },
      parseOrgConfigs(rawOrgSettings(), { appEnv: "test" }),
      { appEnv: "test" },
    );
    // A forged allow-list, as if the constructor's check had been skipped.
    (gate as unknown as { allowed: Set<string> }).allowed.add(ART_LIVE_ORGANISATION_ID);
    expect(gate.permits(ART_LIVE_ORGANISATION_ID)).toBe(false);
  });
});

describe("parseBooksDestinationBinding and the Art organisation", () => {
  const unconfigured = parseOrgConfigs(rawOrgSettings(), { appEnv: "test" });

  it("refuses it under test_org on every environment, production included", () => {
    for (const appEnv of [...NOT_PRODUCTION, "production" as const]) {
      const result = codeOf(() =>
        parseBooksDestinationBinding(
          { test_org: { shop: ART_LIVE_ORGANISATION_ID } },
          unconfigured,
          {
            appEnv,
          },
        ),
      );
      expect(result).toMatchObject({ code: "destination_binding_protected_org" });
      if (result !== "accepted") expect(result.message).toContain(ART_LIVE_ORGANISATION_ID);
    }
  });

  it("refuses it under live outside production, whatever the settings declare", () => {
    for (const appEnv of NOT_PRODUCTION) {
      for (const orgs of [unconfigured, artOrgs()]) {
        expect(
          codeOf(() =>
            parseBooksDestinationBinding({ live: { shop: ART_LIVE_ORGANISATION_ID } }, orgs, {
              appEnv,
            }),
          ),
        ).toMatchObject({ code: "destination_binding_protected_org" });
      }
    }
  });

  it("refuses it when no process environment is given", () => {
    expect(
      codeOf(() =>
        parseBooksDestinationBinding({ live: { shop: ART_LIVE_ORGANISATION_ID } }, artOrgs()),
      ),
    ).toMatchObject({ code: "destination_binding_protected_org" });
  });

  it("accepts it under live in production", () => {
    const binding = { live: { shop: ART_LIVE_ORGANISATION_ID, lax_art: ART_LIVE_ORGANISATION_ID } };
    expect(parseBooksDestinationBinding(binding, artOrgs(), { appEnv: "production" })).toEqual(
      binding,
    );
  });

  it("accepts the same binding for ordinary organisations on test", () => {
    const binding = { test_org: { shop: SHOP_ORG_ID } };
    expect(parseBooksDestinationBinding(binding, unconfigured, { appEnv: "test" })).toEqual(
      binding,
    );
  });
});

describe("assertNoArtOrganisationOutsideProduction", () => {
  const withArt = JSON.stringify(artRaw("live"));
  const without = JSON.stringify(rawOrgSettings());

  it("fails fast outside production with a clear message that names the id", () => {
    for (const appEnv of NOT_PRODUCTION) {
      const result = codeOf(() =>
        assertNoArtOrganisationOutsideProduction(appEnv, "ZOHO_BOOKS_ORG_CONFIG", withArt),
      );
      expect(result).toMatchObject({ code: "protected_organization" });
      if (result === "accepted") continue;
      expect(result.message).toContain(ART_LIVE_ORGANISATION_ID);
      expect(result.message).toContain("ZOHO_BOOKS_ORG_CONFIG");
      expect(result.message).toContain("APP_ENV=production");
    }
  });

  it("finds the id wherever it appears, not only in a recognised field", () => {
    const stray = JSON.stringify({
      ...JSON.parse(without),
      note: { anything: ART_LIVE_ORGANISATION_ID },
    });
    expect(
      codeOf(() =>
        assertNoArtOrganisationOutsideProduction("test", "ZOHO_BOOKS_ORG_CONFIG", stray),
      ),
    ).toMatchObject({ code: "protected_organization" });
  });

  it("never prints the settings it searched", () => {
    const secretLooking = JSON.stringify({ token: "s3cr3t-value", id: ART_LIVE_ORGANISATION_ID });
    const result = codeOf(() =>
      assertNoArtOrganisationOutsideProduction("test", "ZOHO_BOOKS_ORG_CONFIG", secretLooking),
    );
    if (result === "accepted") throw new Error("expected a refusal");
    expect(result.message).not.toContain("s3cr3t-value");
  });

  it("accepts settings without the id, an unset value, and production", () => {
    for (const appEnv of [...NOT_PRODUCTION, "production" as const]) {
      expect(
        codeOf(() =>
          assertNoArtOrganisationOutsideProduction(appEnv, "ZOHO_BOOKS_ORG_CONFIG", without),
        ),
      ).toBe("accepted");
    }
    expect(
      codeOf(() =>
        assertNoArtOrganisationOutsideProduction("test", "ZOHO_BOOKS_ORG_CONFIG", undefined),
      ),
    ).toBe("accepted");
    expect(
      codeOf(() =>
        assertNoArtOrganisationOutsideProduction(
          "production" as ZohoProcessEnvironment,
          "ZOHO_BOOKS_ORG_CONFIG",
          withArt,
        ),
      ),
    ).toBe("accepted");
  });

  it("does not match a longer or shorter number that merely contains the id", () => {
    const longer = JSON.stringify({ id: `1${ART_LIVE_ORGANISATION_ID}2` });
    expect(
      codeOf(() =>
        assertNoArtOrganisationOutsideProduction("test", "ZOHO_BOOKS_ORG_CONFIG", longer),
      ),
    ).toBe("accepted");
  });
});
