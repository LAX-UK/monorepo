import { afterEach, describe, expect, it, vi } from "vitest";
import { loadWorkerEnv } from "../../../env.js";

const SETTINGS = {
  ZOHO_CLIENT_ID: "client",
  ZOHO_CLIENT_SECRET: "secret", // gitleaks:allow
  ZOHO_REFRESH_TOKEN: "refresh", // gitleaks:allow
};

function stubEnv(values: Record<string, string>) {
  vi.stubEnv("DATABASE_URL", "postgres://localhost/test");
  vi.stubEnv("APP_ENV", "development");
  // Outside production a live Zoho mode must be pinned to a sandbox CRM org.
  vi.stubEnv("ZOHO_CRM_EXPECTED_ORG_TYPE", "sandbox");
  for (const [key, value] of Object.entries(values)) vi.stubEnv(key, value);
}

describe("ZOHO_FULFILMENT_MIRROR_MODE", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("is off unless it is set, and needs nothing then", () => {
    stubEnv({});
    expect(loadWorkerEnv().ZOHO_FULFILMENT_MIRROR_MODE).toBe("off");
  });

  it("runs the print group half in the same mode unless the cut-over shadows it", () => {
    stubEnv({});
    expect(loadWorkerEnv().ZOHO_PRINT_GROUP_MIRROR_MODE).toBe("follow");
    vi.unstubAllEnvs();
    stubEnv({
      ...SETTINGS,
      ZOHO_FULFILMENT_MIRROR_MODE: "live",
      ZOHO_PRINT_GROUP_MIRROR_MODE: "dry_run",
    });
    expect(loadWorkerEnv().ZOHO_PRINT_GROUP_MIRROR_MODE).toBe("dry_run");
    vi.unstubAllEnvs();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    stubEnv({ ZOHO_PRINT_GROUP_MIRROR_MODE: "live" });
    expect(() => loadWorkerEnv()).toThrow("Invalid worker environment variables");
  });

  it("accepts dry_run and live once the Zoho credentials are there", () => {
    for (const mode of ["dry_run", "live"]) {
      stubEnv({ ...SETTINGS, ZOHO_FULFILMENT_MIRROR_MODE: mode });
      expect(loadWorkerEnv().ZOHO_FULFILMENT_MIRROR_MODE).toBe(mode);
      vi.unstubAllEnvs();
    }
  });

  it("refuses dry_run without the Zoho credentials, since a dry run reads Zoho", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    stubEnv({ ZOHO_FULFILMENT_MIRROR_MODE: "dry_run" });
    expect(() => loadWorkerEnv()).toThrow("Invalid worker environment variables");
  });

  it("names the order mirror's own Zoho fields LAX_Order_Ref and LAX_Framing_Spec unless set", () => {
    stubEnv({ ...SETTINGS, ZOHO_FULFILMENT_MIRROR_MODE: "dry_run" });
    expect(loadWorkerEnv()).toMatchObject({
      ZOHO_FULFILMENT_ORDER_REF_FIELD: "LAX_Order_Ref",
      ZOHO_FULFILMENT_FRAMING_SPEC_FIELD: "LAX_Framing_Spec",
    });
    vi.unstubAllEnvs();
    stubEnv({
      ...SETTINGS,
      ZOHO_FULFILMENT_ORDER_REF_FIELD: "Order_Ref_LAX",
      ZOHO_FULFILMENT_FRAMING_SPEC_FIELD: "",
    });
    expect(loadWorkerEnv()).toMatchObject({
      ZOHO_FULFILMENT_ORDER_REF_FIELD: "Order_Ref_LAX",
      ZOHO_FULFILMENT_FRAMING_SPEC_FIELD: "LAX_Framing_Spec",
    });
  });

  it("names the dispatch's prints field LAX_Prints unless set", () => {
    stubEnv({ ...SETTINGS, ZOHO_FULFILMENT_MIRROR_MODE: "dry_run" });
    expect(loadWorkerEnv().ZOHO_FULFILMENT_DISPATCH_PRINTS_FIELD).toBe("LAX_Prints");
    vi.unstubAllEnvs();
    stubEnv({ ...SETTINGS, ZOHO_FULFILMENT_DISPATCH_PRINTS_FIELD: "Prints_In_Parcel" });
    expect(loadWorkerEnv().ZOHO_FULFILMENT_DISPATCH_PRINTS_FIELD).toBe("Prints_In_Parcel");
  });

  it("refuses a field name that is not a Zoho API name, since it goes into COQL", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    stubEnv({ ZOHO_FULFILMENT_ORDER_REF_FIELD: "Ref = '' or 1" });
    expect(() => loadWorkerEnv()).toThrow("Invalid worker environment variables");
    vi.unstubAllEnvs();
    stubEnv({ ZOHO_FULFILMENT_DISPATCH_PRINTS_FIELD: "Prints, Owner" });
    expect(() => loadWorkerEnv()).toThrow("Invalid worker environment variables");
  });
});

describe("ZOHO_QC_READY_MODE", () => {
  const SHOP = {
    SHOP_API_INVENTORY_BASE_URL: "http://shop-api.internal",
    INVENTORY_MACHINE_CLIENT_ID: "inventory",
    INVENTORY_MACHINE_CLIENT_SECRET: "machine-secret-0123456789-abcdef", // gitleaks:allow
    WEBHOOK_EVENTS_PROCESS: "true",
  };

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("is off unless it is set, and needs nothing then", () => {
    stubEnv({});
    expect(loadWorkerEnv().ZOHO_QC_READY_MODE).toBe("off");
  });

  it("accepts dry_run once Zoho, LAX Shop and notice processing are set up", () => {
    stubEnv({ ...SETTINGS, ...SHOP, ZOHO_QC_READY_MODE: "dry_run" });
    expect(loadWorkerEnv().ZOHO_QC_READY_MODE).toBe("dry_run");
  });

  it("refuses a mode that is not off without LAX Shop's credential or notice processing", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    stubEnv({ ...SETTINGS, ZOHO_QC_READY_MODE: "live" });
    expect(() => loadWorkerEnv()).toThrow("Invalid worker environment variables");
  });
});
