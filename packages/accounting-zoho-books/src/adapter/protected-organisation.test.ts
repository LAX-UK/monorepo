import { describe, expect, it } from "vitest";
import { ZohoBooksConfigError } from "../config.js";
import { BID_ORG_ID, SHOP_ORG_ID, rawOrgSettings } from "../testing/org-fixtures.js";
import { parseBooksDestinationBinding } from "./destination-binding.js";
import { type ZohoOrgConfigs, parseOrgConfigs } from "./org-config.js";
import { TEST_SHARED_ORGANISATION_ID } from "./organisations.js";
import {
  ART_LIVE_ORGANISATION_ID,
  type ZohoProcessEnvironment,
  artOrganisationAllowed,
  assertArtOrganisationConnectable,
  assertNoArtOrganisationOutsideProduction,
  isArtOrganisation,
} from "./protected-organisation.js";
import { WriteGate } from "./write-gate.js";

const NOT_PRODUCTION = ["test", "development", undefined] as const;
const PADDED = `00${ART_LIVE_ORGANISATION_ID}`;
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

  it("refuses it under the other entity on every environment, production included", () => {
    for (const appEnv of [...NOT_PRODUCTION, "production" as const]) {
      const raw = structuredClone(rawOrgSettings()) as Raw;
      const bid = raw.london_auction_xchange as Record<string, unknown>;
      bid.organizationId = ART_LIVE_ORGANISATION_ID;
      bid.environment = "live";
      expect(codeOf(() => parseOrgConfigs(raw, { appEnv }))).toMatchObject({
        code: "protected_organization",
      });
    }
  });

  it("refuses a zero-padded id, and an id with a leading zero is not a valid id at all", () => {
    for (const appEnv of [...NOT_PRODUCTION, "production" as const]) {
      for (const environment of DECLARED) {
        const raw = artRaw(environment);
        (raw.london_art_exchange as Record<string, unknown>).organizationId = PADDED;
        expect(codeOf(() => parseOrgConfigs(raw, { appEnv }))).not.toBe("accepted");
      }
    }
    for (const appEnv of NOT_PRODUCTION) {
      const raw = artRaw("test");
      (raw.london_art_exchange as Record<string, unknown>).organizationId = PADDED;
      expect(codeOf(() => parseOrgConfigs(raw, { appEnv }))).toMatchObject({
        code: "protected_organization",
      });
    }
    const other = structuredClone(rawOrgSettings()) as Raw;
    (other.london_art_exchange as Record<string, unknown>).organizationId = `0${SHOP_ORG_ID}`;
    expect(codeOf(() => parseOrgConfigs(other, { appEnv: "test" }))).not.toBe("accepted");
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

  it("refuses it in a live allow-list that also holds a live Bid organisation, when Art is declared test", () => {
    const live = parseOrgConfigs(artRaw("live"), { appEnv: "production" });
    const orgs: ZohoOrgConfigs = {
      london_art_exchange: { ...live.london_art_exchange, environment: "test" },
      london_auction_xchange: { ...live.london_auction_xchange, environment: "live" },
    } as ZohoOrgConfigs;
    expect(
      codeOf(
        () =>
          new WriteGate(
            { mode: "live", organizationIds: [BID_ORG_ID, ART_LIVE_ORGANISATION_ID] },
            orgs,
            { appEnv: "production" },
          ),
      ),
    ).toMatchObject({ code: "write_allow_list_protected_org" });
  });

  it("keeps the unknown-organisation code in production for an id that is not configured", () => {
    expect(
      codeOf(
        () =>
          new WriteGate(
            { mode: "live", organizationIds: [ART_LIVE_ORGANISATION_ID] },
            parseOrgConfigs(rawOrgSettings(), { appEnv: "test" }),
            { appEnv: "production" },
          ),
      ),
    ).toMatchObject({ code: "write_allow_list_unknown_org" });
  });

  it("refuses a zero-padded id on every environment", () => {
    for (const appEnv of [...NOT_PRODUCTION, "production" as const]) {
      expect(
        codeOf(
          () => new WriteGate({ mode: "live", organizationIds: [PADDED] }, artOrgs(), { appEnv }),
        ),
      ).not.toBe("accepted");
    }
    for (const appEnv of NOT_PRODUCTION) {
      expect(
        codeOf(
          () => new WriteGate({ mode: "live", organizationIds: [PADDED] }, artOrgs(), { appEnv }),
        ),
      ).toMatchObject({ code: "write_allow_list_protected_org" });
    }
  });

  it("does not permit a zero-padded id", () => {
    const gate = new WriteGate(
      { mode: "live", organizationIds: [ART_LIVE_ORGANISATION_ID] },
      artOrgs(),
      { appEnv: "production" },
    );
    expect(gate.permits(PADDED)).toBe(false);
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

  it("refuses a zero-padded id under either mode on every environment", () => {
    for (const appEnv of [...NOT_PRODUCTION, "production" as const]) {
      for (const mode of ["test_org", "live"] as const) {
        expect(
          codeOf(() =>
            parseBooksDestinationBinding({ [mode]: { shop: PADDED } }, artOrgs(), { appEnv }),
          ),
        ).not.toBe("accepted");
      }
    }
    // The binding parser itself rejects an id with a leading zero.
    expect(
      codeOf(() =>
        parseBooksDestinationBinding({ live: { shop: PADDED } }, artOrgs(), { appEnv: "test" }),
      ),
    ).toMatchObject({ code: "destination_binding_invalid" });
  });

  it("refuses it for the Bid product even in production under live", () => {
    expect(
      codeOf(() =>
        parseBooksDestinationBinding({ live: { bid: ART_LIVE_ORGANISATION_ID } }, artOrgs(), {
          appEnv: "production",
        }),
      ),
    ).toMatchObject({ code: "destination_binding_protected_org" });
  });

  it("accepts it under live in production", () => {
    const binding = { live: { shop: ART_LIVE_ORGANISATION_ID, lax_art: ART_LIVE_ORGANISATION_ID } };
    expect(parseBooksDestinationBinding(binding, artOrgs(), { appEnv: "production" })).toEqual(
      binding,
    );
  });

  it("accepts the same binding for the test deployment's own organisation on test", () => {
    const binding = { test_org: { shop: TEST_SHARED_ORGANISATION_ID } };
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

describe("isArtOrganisation", () => {
  it("compares in canonical form", () => {
    expect(isArtOrganisation(ART_LIVE_ORGANISATION_ID)).toBe(true);
    expect(isArtOrganisation(PADDED)).toBe(true);
    expect(isArtOrganisation(`0${ART_LIVE_ORGANISATION_ID}`)).toBe(true);
    expect(isArtOrganisation(SHOP_ORG_ID)).toBe(false);
    expect(isArtOrganisation(`${ART_LIVE_ORGANISATION_ID}0`)).toBe(false);
    expect(isArtOrganisation(undefined)).toBe(false);
  });
});

describe("assertNoArtOrganisationOutsideProduction and zero-padded ids", () => {
  it("finds a zero-padded id outside production", () => {
    for (const appEnv of NOT_PRODUCTION) {
      expect(
        codeOf(() =>
          assertNoArtOrganisationOutsideProduction(appEnv, "SETTING", `{"id":"${PADDED}"}`),
        ),
      ).toMatchObject({ code: "protected_organization" });
    }
  });
});

describe("assertArtOrganisationConnectable", () => {
  it("throws outside production for the Art organisation, padded or not, under either entity", () => {
    for (const appEnv of NOT_PRODUCTION) {
      for (const id of [ART_LIVE_ORGANISATION_ID, PADDED]) {
        for (const entity of ["london_art_exchange", "london_auction_xchange"] as const) {
          expect(codeOf(() => assertArtOrganisationConnectable(appEnv, id, entity))).toMatchObject({
            code: "protected_organization",
          });
        }
      }
    }
  });

  it("throws for the Art organisation under the Bid entity even in production", () => {
    for (const id of [ART_LIVE_ORGANISATION_ID, PADDED]) {
      expect(
        codeOf(() => assertArtOrganisationConnectable("production", id, "london_auction_xchange")),
      ).toMatchObject({ code: "protected_organization" });
    }
  });

  it("accepts the Art organisation only in production under London Art Exchange", () => {
    expect(
      codeOf(() => assertArtOrganisationConnectable("production", PADDED, "london_art_exchange")),
    ).toBe("accepted");
  });

  it("accepts other organisations anywhere, under either entity", () => {
    for (const appEnv of [...NOT_PRODUCTION, "production" as const]) {
      for (const entity of ["london_art_exchange", "london_auction_xchange"] as const) {
        expect(codeOf(() => assertArtOrganisationConnectable(appEnv, SHOP_ORG_ID, entity))).toBe(
          "accepted",
        );
      }
    }
  });
});
