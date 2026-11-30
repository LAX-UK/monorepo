import { afterEach, describe, expect, it, vi } from "vitest";
import { loadWorkerEnv } from "../env.js";
import { subjectExportConfigFromEnv } from "./subject-export.config.js";

const SHARED = {
  IDENTITY_INTERNAL_BASE_URL: "https://identity.internal",
  API_INTERNAL_BASE_URL: "https://api.internal",
  SUBJECT_EXPORT_MACHINE_CLIENT_ID: "subject-export-worker",
  SUBJECT_EXPORT_MACHINE_CLIENT_SECRET: "x".repeat(32),
  IDENTITY_SUBJECT_EXPORT_CLIENT_ID: "subject-export",
  IDENTITY_SUBJECT_EXPORT_CLIENT_SECRET: "y".repeat(32),
  SUBJECT_EXPORT_BUCKET: "lax-subject-exports",
  SUBJECT_EXPORT_REGION: "eu-west-2",
  SUBJECT_EXPORT_WRITE_ACCESS_KEY_ID: "AKIAEXPORT",
  SUBJECT_EXPORT_WRITE_SECRET_ACCESS_KEY: "write-secret",
};
const ALL = { ...SHARED, SHOP_API_INTERNAL_BASE_URL: "https://shop-api.internal" };

/** What a deployed worker needs whatever this feature does, so only export issues remain. */
const DEPLOYED = {
  APP_ENV: "test",
  CRON_INTERNAL_SECRET: "c".repeat(32),
};

function stub(values: Record<string, string>) {
  vi.stubEnv("DATABASE_URL", "postgres://localhost/test");
  vi.stubEnv("APP_ENV", "development");
  for (const [key, value] of Object.entries(values)) vi.stubEnv(key, value);
}

/** Loads the environment expecting a refusal, and returns what was reported. */
function refusal(): string {
  const report = vi.spyOn(console, "error").mockImplementation(() => undefined);
  try {
    expect(() => loadWorkerEnv()).toThrow("Invalid worker environment variables");
    return JSON.stringify(report.mock.calls);
  } finally {
    report.mockRestore();
  }
}

/** The export issues a deployed environment reports, whatever else it is missing. */
function exportIssues(): string[] {
  const report = vi.spyOn(console, "error").mockImplementation(() => undefined);
  try {
    loadWorkerEnv();
    return [];
  } catch {
    const flattened = report.mock.calls[0]?.[0] as { fieldErrors?: Record<string, string[]> };
    return flattened.fieldErrors?.SUBJECT_EXPORT_PRODUCTS ?? [];
  } finally {
    report.mockRestore();
  }
}

describe("Download my data settings", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("is off when none are set", () => {
    stub({});
    expect(subjectExportConfigFromEnv(loadWorkerEnv())).toBeNull();
  });

  it("collects from Bid and Shop on a developer machine when no products are listed", () => {
    stub({ ...ALL, SUBJECT_EXPORT_ENDPOINT: "http://localhost:9000" });
    expect(subjectExportConfigFromEnv(loadWorkerEnv())).toEqual({
      identityBaseUrl: "https://identity.internal",
      products: [
        { product: "bid", baseUrl: "https://api.internal" },
        { product: "shop", baseUrl: "https://shop-api.internal" },
      ],
      identityClient: { id: "subject-export-worker", secret: "x".repeat(32) },
      productClient: { id: "subject-export", secret: "y".repeat(32) },
      bucket: {
        bucket: "lax-subject-exports",
        region: "eu-west-2",
        endpoint: "http://localhost:9000",
        accessKeyId: "AKIAEXPORT",
        secretAccessKey: "write-secret",
      },
    });
  });

  it("collects from Bid only without any Shop setting", () => {
    stub({ ...SHARED, SUBJECT_EXPORT_PRODUCTS: "bid" });
    expect(subjectExportConfigFromEnv(loadWorkerEnv())?.products).toEqual([
      { product: "bid", baseUrl: "https://api.internal" },
    ]);
  });

  it("ignores a Shop address when Shop is not listed on a developer machine", () => {
    stub({ ...ALL, SUBJECT_EXPORT_PRODUCTS: "bid" });
    expect(subjectExportConfigFromEnv(loadWorkerEnv())?.products).toEqual([
      { product: "bid", baseUrl: "https://api.internal" },
    ]);
  });

  it("parses a comma list, trimming and dropping repeats", () => {
    stub({ ...ALL, SUBJECT_EXPORT_PRODUCTS: " bid , shop,bid" });
    expect(loadWorkerEnv().SUBJECT_EXPORT_PRODUCTS).toEqual(["bid", "shop"]);
  });

  it.each(["art", "account", "bid,art", " , "])("refuses the product list %j", (value) => {
    stub({ ...SHARED, SUBJECT_EXPORT_PRODUCTS: value });
    expect(refusal()).toContain("SUBJECT_EXPORT_PRODUCTS");
  });

  it("refuses to start when Shop is listed without its address", () => {
    stub({ ...SHARED, SUBJECT_EXPORT_PRODUCTS: "bid,shop" });
    expect(refusal()).toContain(
      "Download my data collects from shop, so it needs SHOP_API_INTERNAL_BASE_URL",
    );
  });

  it("refuses to start on a developer machine when the default list needs Shop's address", () => {
    stub(SHARED);
    expect(refusal()).toContain("SHOP_API_INTERNAL_BASE_URL");
  });

  it("refuses to start with only some of the shared settings, naming what is needed", () => {
    stub({ ...ALL, SUBJECT_EXPORT_BUCKET: "" });
    expect(refusal()).toContain("Download my data needs all of");
  });

  it("refuses a weak secret", () => {
    stub({ ...ALL, SUBJECT_EXPORT_MACHINE_CLIENT_SECRET: "short" });
    refusal();
  });

  describe("deployed (APP_ENV other than development)", () => {
    it("needs the product list once the feature is set up", () => {
      stub({ ...ALL, ...DEPLOYED });
      expect(exportIssues()).toEqual([
        expect.stringContaining("SUBJECT_EXPORT_PRODUCTS is required"),
      ]);
    });

    it("has no export issue for a Bid-only list without Shop settings", () => {
      stub({ ...SHARED, ...DEPLOYED, SUBJECT_EXPORT_PRODUCTS: "bid" });
      expect(exportIssues()).toEqual([]);
    });

    it("refuses a list that leaves out Shop when Shop's address is set", () => {
      stub({ ...ALL, ...DEPLOYED, SUBJECT_EXPORT_PRODUCTS: "bid" });
      expect(exportIssues()).toEqual([
        expect.stringContaining(
          "SHOP_API_INTERNAL_BASE_URL is set, so this environment runs shop; list shop",
        ),
      ]);
    });

    it("refuses a list without Bid", () => {
      stub({ ...ALL, ...DEPLOYED, SUBJECT_EXPORT_PRODUCTS: "shop" });
      expect(exportIssues()).toEqual([
        expect.stringContaining("SUBJECT_EXPORT_PRODUCTS must list bid"),
      ]);
    });

    it("has no export issue for Bid and Shop with Shop's address", () => {
      stub({ ...ALL, ...DEPLOYED, SUBJECT_EXPORT_PRODUCTS: "bid,shop" });
      expect(exportIssues()).toEqual([]);
    });

    it("does not ask for the list while the feature is off", () => {
      stub(DEPLOYED);
      expect(exportIssues()).toEqual([]);
    });
  });
});
