import { afterEach, describe, expect, it, vi } from "vitest";
import { catalogueSyncModeFor } from "../../../container/create-zoho-catalogue-sync.js";
import { loadWorkerEnv } from "../../../env.js";

const CREDENTIALS = {
  ZOHO_CLIENT_ID: "client",
  ZOHO_CLIENT_SECRET: "secret", // gitleaks:allow
  ZOHO_REFRESH_TOKEN: "refresh", // gitleaks:allow
};

/** What live needs besides Zoho: LAX Shop's route and the stock-code write-back live. */
const LIVE_SETTINGS = {
  SHOP_API_INVENTORY_BASE_URL: "http://shop-api.internal",
  INVENTORY_MACHINE_CLIENT_ID: "worker",
  INVENTORY_MACHINE_CLIENT_SECRET: "x".repeat(40), // gitleaks:allow
  ZOHO_ARTWORK_WRITEBACK_MODE: "live",
  ZOHO_PRINT_GROUP_MIRROR_MODE: "dry_run",
};

function stubEnv(values: Record<string, string>) {
  vi.stubEnv("DATABASE_URL", "postgres://localhost/test");
  vi.stubEnv("APP_ENV", "development");
  vi.stubEnv("ZOHO_CRM_EXPECTED_ORG_TYPE", "sandbox");
  for (const [key, value] of Object.entries(values)) vi.stubEnv(key, value);
}

describe("ZOHO_PRINT_CATALOGUE_MODE and its settings", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("is off with an empty allow-list, a 50,000 allowance and a 20% floor unless set", () => {
    stubEnv({});
    const env = loadWorkerEnv();
    expect(env.ZOHO_PRINT_CATALOGUE_MODE).toBe("off");
    expect(env.ZOHO_PRINT_CATALOGUE_ALLOWLIST).toEqual([]);
    expect(env.ZOHO_CRM_DAILY_CREDIT_ALLOWANCE).toBe(50_000);
    expect(env.ZOHO_CATALOGUE_CREDIT_FLOOR_PERCENT).toBe(20);
  });

  it("accepts dry_run and live with credentials and notice processing, and reads the allow-list", () => {
    for (const mode of ["dry_run", "live"]) {
      stubEnv({
        ...CREDENTIALS,
        ...LIVE_SETTINGS,
        WEBHOOK_EVENTS_PROCESS: "true",
        ZOHO_PRINT_CATALOGUE_MODE: mode,
        ZOHO_PRINT_CATALOGUE_ALLOWLIST: " 4600000000000000201, 4600000000000000202 ,",
      });
      const env = loadWorkerEnv();
      expect(env.ZOHO_PRINT_CATALOGUE_MODE).toBe(mode);
      expect(env.ZOHO_PRINT_CATALOGUE_ALLOWLIST).toEqual([
        "4600000000000000201",
        "4600000000000000202",
      ]);
    }
  });

  it("runs each mode as set: live is reachable since the flip", () => {
    expect(catalogueSyncModeFor("off")).toBe("off");
    expect(catalogueSyncModeFor("dry_run")).toBe("dry_run");
    expect(catalogueSyncModeFor("live")).toBe("live");
  });

  it.each([
    ["an unknown mode", { ZOHO_PRINT_CATALOGUE_MODE: "canary" }],
    [
      "no Zoho credentials",
      { WEBHOOK_EVENTS_PROCESS: "true", ZOHO_PRINT_CATALOGUE_MODE: "dry_run" },
    ],
    [
      "notices that would never be processed",
      { ...CREDENTIALS, WEBHOOK_EVENTS_PROCESS: "false", ZOHO_PRINT_CATALOGUE_MODE: "dry_run" },
    ],
    ["an allow-list entry that is not a Zoho id", { ZOHO_PRINT_CATALOGUE_ALLOWLIST: "4600, abc" }],
    ["a floor above 100%", { ZOHO_CATALOGUE_CREDIT_FLOOR_PERCENT: "120" }],
    [
      "live without the LAX Shop route",
      {
        ...CREDENTIALS,
        WEBHOOK_EVENTS_PROCESS: "true",
        ZOHO_PRINT_CATALOGUE_MODE: "live",
        ZOHO_ARTWORK_WRITEBACK_MODE: "live",
      },
    ],
    [
      "live while the stock-code write-back is not live",
      {
        ...CREDENTIALS,
        ...LIVE_SETTINGS,
        WEBHOOK_EVENTS_PROCESS: "true",
        ZOHO_PRINT_CATALOGUE_MODE: "live",
        ZOHO_ARTWORK_WRITEBACK_MODE: "dry_run",
      },
    ],
    [
      // R1: the group mirror in follow writes the Zoho-owned plan fields from LAX.
      "live while the print group mirror still follows (R1)",
      {
        ...CREDENTIALS,
        ...LIVE_SETTINGS,
        WEBHOOK_EVENTS_PROCESS: "true",
        ZOHO_PRINT_CATALOGUE_MODE: "live",
        ZOHO_PRINT_GROUP_MIRROR_MODE: "follow",
      },
    ],
    [
      "live with the print group mirror left at its default (R1)",
      {
        ...CREDENTIALS,
        SHOP_API_INVENTORY_BASE_URL: "http://shop-api.internal",
        INVENTORY_MACHINE_CLIENT_ID: "worker",
        INVENTORY_MACHINE_CLIENT_SECRET: "x".repeat(40), // gitleaks:allow
        ZOHO_ARTWORK_WRITEBACK_MODE: "live",
        WEBHOOK_EVENTS_PROCESS: "true",
        ZOHO_PRINT_CATALOGUE_MODE: "live",
      },
    ],
  ])("refuses %s", (_label, values) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    stubEnv(values as Record<string, string>);
    expect(() => loadWorkerEnv()).toThrow("Invalid worker environment variables");
  });
});

describe("ZOHO_ORDER_MIRROR_CATALOGUE_MODE (PR 3c)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  /** Step 10 of the cut-over: everything the order mirror's catalogue step needs to go live. */
  const STEP_10 = {
    ...CREDENTIALS,
    ...LIVE_SETTINGS,
    WEBHOOK_EVENTS_PROCESS: "true",
    ZOHO_PRINT_CATALOGUE_MODE: "live",
    ZOHO_FULFILMENT_MIRROR_MODE: "live",
    ZOHO_FULFILMENT_COLLECTOR_SHARE_FIELDS: "on",
  };

  it("is off unless set", () => {
    stubEnv({});
    expect(loadWorkerEnv().ZOHO_ORDER_MIRROR_CATALOGUE_MODE).toBe("off");
  });

  it("accepts dry_run beside any order mirror that runs, and live at step 10", () => {
    stubEnv({
      ...CREDENTIALS,
      ZOHO_FULFILMENT_MIRROR_MODE: "live",
      ZOHO_ORDER_MIRROR_CATALOGUE_MODE: "dry_run",
    });
    expect(loadWorkerEnv().ZOHO_ORDER_MIRROR_CATALOGUE_MODE).toBe("dry_run");
    vi.unstubAllEnvs();
    stubEnv({ ...STEP_10, ZOHO_ORDER_MIRROR_CATALOGUE_MODE: "live" });
    expect(loadWorkerEnv().ZOHO_ORDER_MIRROR_CATALOGUE_MODE).toBe("live");
  });

  /** Fails to load, naming this setting among the problems. */
  function refusedNaming(setting: string, values: Record<string, string>) {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    stubEnv({ ZOHO_ORDER_MIRROR_CATALOGUE_MODE: "live", ...values });
    expect(() => loadWorkerEnv()).toThrow("Invalid worker environment variables");
    const flattened = error.mock.calls[0]?.[0] as { fieldErrors: Record<string, string[]> };
    expect(flattened.fieldErrors[setting]?.join(" ")).toMatch(/ZOHO_ORDER_MIRROR_CATALOGUE_MODE/);
  }

  it.each([
    [
      "any mode while the order mirror is off",
      "ZOHO_ORDER_MIRROR_CATALOGUE_MODE",
      { ZOHO_ORDER_MIRROR_CATALOGUE_MODE: "dry_run" },
    ],
    [
      "live while the order mirror is a dry run",
      "ZOHO_FULFILMENT_MIRROR_MODE",
      { ...STEP_10, ZOHO_FULFILMENT_MIRROR_MODE: "dry_run" },
    ],
    [
      "live before the catalogue sync is live",
      "ZOHO_PRINT_CATALOGUE_MODE",
      { ...STEP_10, ZOHO_PRINT_CATALOGUE_MODE: "dry_run" },
    ],
    [
      "live during the canary (allow-list set)",
      "ZOHO_PRINT_CATALOGUE_ALLOWLIST",
      { ...STEP_10, ZOHO_PRINT_CATALOGUE_ALLOWLIST: "1234567890" },
    ],
    [
      "live while the collector-share fields are off",
      "ZOHO_FULFILMENT_COLLECTOR_SHARE_FIELDS",
      { ...STEP_10, ZOHO_FULFILMENT_COLLECTOR_SHARE_FIELDS: "off" },
    ],
    [
      "live after a revert sets the group mirror back to follow",
      "ZOHO_PRINT_GROUP_MIRROR_MODE",
      { ...STEP_10, ZOHO_PRINT_GROUP_MIRROR_MODE: "follow" },
    ],
  ])("refuses %s", (_case, setting, values) => {
    refusedNaming(setting, values);
  });
});
