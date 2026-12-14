import {
  InventoryPeerRefusedError,
  PRINT_CATALOGUE_MASTER_IS_LAX,
  moveRefusalSchema,
} from "@auction/artwork-register-contracts";
import { describe, expect, it, vi } from "vitest";
import { createShopApiApp } from "../../app.js";
import { createMinimalShopApiTestDeps } from "../../test-app-deps.js";

const CLIENT_ID = "inventory-move";
const CLIENT_SECRET = "inventory-machine-secret-at-least-32-chars"; // gitleaks:allow
const URL = "/internal/inventory/zoho-print-catalogue";
const machine = { "x-inventory-client-id": CLIENT_ID, "x-inventory-client-secret": CLIENT_SECRET };
const BODY = {
  zohoRecordId: "7000001",
  role: "main",
  listingArtworkId: null,
  originalZohoId: "5000001",
  mainListingArtworkId: null,
  reason: "zoho_master",
  createIfMissing: true,
  fields: {
    title: "Harbour at dusk, prints",
    edition: { type: "numbered", size: 24, allocation: { buyer: 10, artist: 10, lax: 4 } },
    printSize: "A2",
    printPaper: "COT",
    framesOffered: ["UNF"],
    printPricePence: 45000,
    proofsKept: { ap: 0, pp: 0, hc: 0, bat: 0 },
  },
};
const ANSWER = {
  outcome: "created" as const,
  listingArtworkId: "7f1c3a52-9d1e-4b7a-8c55-2f0d6b1e9a10",
  changed: [],
  refusal: null,
};

function app(configured = true, printCatalogueMaster: "lax" | "zoho" = "zoho") {
  const apply = vi.fn(async () => ANSWER);
  const base = createMinimalShopApiTestDeps();
  const instance = createShopApiApp({
    deps: createMinimalShopApiTestDeps({
      inventory: {
        ...base.inventory,
        printCatalogue: { apply },
        printCatalogueMaster,
        machine: configured
          ? { clientId: CLIENT_ID, clientSecret: CLIENT_SECRET }
          : { clientId: undefined, clientSecret: undefined },
      },
    }),
    logger: false,
  });
  const ask = (payload: unknown, headers: Record<string, string> = machine) =>
    instance.inject({ method: "POST", url: URL, headers, payload: payload as object });
  const master = (headers: Record<string, string> = machine) =>
    instance.inject({ method: "GET", url: `${URL}/master`, headers });
  return { ask, apply, master };
}

describe("internal inventory route: Zoho's print catalogue on a lax shop listing", () => {
  it("is closed until the credential is configured, and refuses a wrong one, changing nothing", async () => {
    const closed = app(false);
    expect((await closed.ask(BODY)).statusCode).toBe(503);
    const open = app();
    const wrong = await open.ask(BODY, { ...machine, "x-inventory-client-secret": "x".repeat(40) });
    expect(wrong.statusCode).toBe(401);
    expect(closed.apply).not.toHaveBeenCalled();
    expect(open.apply).not.toHaveBeenCalled();
  });

  it("refuses values outside LAX's codes", async () => {
    const { ask, apply } = app();
    const response = await ask({ ...BODY, fields: { ...BODY.fields, printSize: "A0" } });
    expect(response.statusCode).toBe(400);
    expect(apply).not.toHaveBeenCalled();
  });

  it("answers what lax shop did, uncached", async () => {
    const { ask, apply } = app();
    const response = await ask(BODY);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(ANSWER);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(apply).toHaveBeenCalledWith(BODY);
  });

  describe("while lax shop still masters the print catalogue (PRINT_CATALOGUE_MASTER=lax)", () => {
    it("refuses a live zoho_master apply with 409 and changes nothing (R1)", async () => {
      const { ask, apply } = app(true, "lax");
      const response = await ask(BODY);
      expect(response.statusCode).toBe(409);
      expect(response.json()).toMatchObject({ error: PRINT_CATALOGUE_MASTER_IS_LAX });
      expect(apply).not.toHaveBeenCalled();
    });

    it("sends the shared refusal code, which the worker's client parses as a refusal", async () => {
      const { ask } = app(true, "lax");
      const body = (await ask(BODY)).json();
      // The worker turns this body into InventoryPeerRefusedError and matches the same constant.
      const refusal = moveRefusalSchema.parse(body);
      expect(new InventoryPeerRefusedError(refusal, 409).refusal.error).toBe(
        PRINT_CATALOGUE_MASTER_IS_LAX,
      );
    });

    it("still answers a dry run, which writes nothing", async () => {
      const { ask, apply } = app(true, "lax");
      const response = await ask({ ...BODY, dryRun: true });
      expect(response.statusCode).toBe(200);
      expect(apply).toHaveBeenCalledTimes(1);
    });

    it("still takes the revert's copy-back (reverted_from_zoho_master)", async () => {
      const { ask, apply } = app(true, "lax");
      const copyBack = { ...BODY, reason: "reverted_from_zoho_master", createIfMissing: false };
      const response = await ask(copyBack);
      expect(response.statusCode).toBe(200);
      expect(apply).toHaveBeenCalledWith(copyBack);
    });
  });

  describe("which side masters the print catalogue (read by the cut-over preflight)", () => {
    it("answers the running flag, uncached, and changes nothing", async () => {
      for (const flag of ["lax", "zoho"] as const) {
        const { master, apply } = app(true, flag);
        const response = await master();
        expect(response.statusCode).toBe(200);
        expect(response.json()).toEqual({ printCatalogueMaster: flag });
        expect(response.headers["cache-control"]).toBe("no-store");
        expect(apply).not.toHaveBeenCalled();
      }
    });

    it("is closed until the credential is configured, and refuses a wrong one", async () => {
      expect((await app(false).master()).statusCode).toBe(503);
      const wrong = await app().master({ ...machine, "x-inventory-client-secret": "x".repeat(40) });
      expect(wrong.statusCode).toBe(401);
    });
  });
});
