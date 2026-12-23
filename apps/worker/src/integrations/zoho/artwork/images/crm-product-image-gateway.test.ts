import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Logger } from "pino";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WorkerEnv } from "../../../../env.js";
import { invalidateZohoCrmAccessToken } from "../../oauth-token-refresh.js";
import { ZohoScopeHealth } from "../../zoho-scope-health.js";
import { CrmProductImageGateway, ZOHO_PRODUCT_IMAGE_SCOPES } from "./crm-product-image-gateway.js";
import { ZohoImageFetchError } from "./zoho-product-image.js";

vi.mock("../../oauth-token-refresh.js", () => ({
  getZohoCrmAccessToken: vi.fn().mockResolvedValue("token-abc"),
  invalidateZohoCrmAccessToken: vi.fn(),
}));

// Shapes follow Zoho CRM v8's Products record, Attachments list and file download responses.
const dir = join(dirname(fileURLToPath(import.meta.url)), "fixtures");
const fixture = (name: string) => readFileSync(join(dir, name), "utf8");
const json = (name: string, init: ResponseInit = {}) =>
  new Response(fixture(name), {
    status: 200,
    headers: { "Content-Type": "application/json" },
    ...init,
  });

type Route = (url: URL) => Response | Promise<Response>;

function gatewayFor(route: Route, scopes?: ZohoScopeHealth) {
  const fetchFn = vi.fn(async (input: URL, _init?: RequestInit) => route(new URL(String(input))));
  const sleep = vi.fn(async () => undefined);
  const gateway = new CrmProductImageGateway({} as WorkerEnv, {
    apiHost: "https://www.zohoapis.eu",
    fetchFn: fetchFn as never,
    sleep,
    ...(scopes ? { scopes } : {}),
  });
  return { gateway, fetchFn, sleep };
}

afterEach(() => vi.clearAllMocks());

describe("CrmProductImageGateway.listImages", () => {
  const listRoute: Route = (url) => {
    if (url.pathname.endsWith("/Attachments")) {
      return url.searchParams.get("page") === "2"
        ? json("attachments-page-2.json")
        : json("attachments-page-1.json");
    }
    return json("product-record-image.json");
  };

  it("lists the record image first, then image attachments oldest first, across pages", async () => {
    const { gateway, fetchFn } = gatewayFor(listRoute);
    const images = await gateway.listImages("5000000000001000001");

    expect(images.map((i) => [i.origin, i.fileId, i.fileName])).toEqual([
      ["record_image", "record_image", null],
      ["attachment", "5000000000009000020", "front.jpg"],
      ["attachment", "5000000000009000030", "side-view.PNG"],
      ["attachment", "5000000000009000050", "detail.webp"],
    ]);
    // The PDF and the attachment with no file name are not pictures.
    expect(images.some((i) => i.fileName === "condition-report.pdf")).toBe(false);

    const urls = fetchFn.mock.calls.map(([u]) => new URL(String(u)));
    expect(urls[0]?.pathname).toBe("/crm/v8/Products/5000000000001000001");
    expect(urls[0]?.searchParams.get("fields")).toBe("Record_Image");
    expect(urls[1]?.pathname).toBe("/crm/v8/Products/5000000000001000001/Attachments");
    expect(urls[1]?.searchParams.get("fields")).toContain("File_Name");
    expect(urls[2]?.searchParams.get("page")).toBe("2");
  });

  it("changes the fingerprint when Zoho's file changes", async () => {
    const { gateway } = gatewayFor(listRoute);
    const images = await gateway.listImages("p");
    expect(images.find((i) => i.fileId === "5000000000009000020")?.fingerprint).toBe(
      "1048576:2026-10-04T08:00:00+00:00",
    );
    expect(images[0]?.fingerprint).toBe(
      "ea0e7bf2c9a64d1c8c1e0c1f4b3d2a99d1f7c5e8b2a64f0d9e3c7a1b5d8f2e46",
    );
  });

  it("returns no pictures when the Product has no image and no attachments", async () => {
    const { gateway } = gatewayFor((url) =>
      url.pathname.endsWith("/Attachments")
        ? new Response(null, { status: 204 })
        : json("product-record-image-empty.json"),
    );
    expect(await gateway.listImages("p")).toEqual([]);
  });

  it("sends the Zoho token and never follows an image URL held in Zoho", async () => {
    const { gateway, fetchFn } = gatewayFor(listRoute);
    await gateway.listImages("p");
    for (const [url, init] of fetchFn.mock.calls) {
      expect(new URL(String(url)).host).toBe("www.zohoapis.eu");
      expect(init?.headers).toMatchObject({
        Authorization: "Zoho-oauthtoken token-abc",
      });
    }
  });

  it("fails as unavailable, so the register keeps its pictures, when Zoho keeps erroring", async () => {
    const { gateway, fetchFn, sleep } = gatewayFor(() => new Response("", { status: 503 }));
    await expect(gateway.listImages("p")).rejects.toMatchObject({
      reason: "unavailable",
      retryable: true,
    });
    expect(fetchFn).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalled();
  });

  it("treats a Product Zoho does not know as unavailable-for-good, not as having no pictures", async () => {
    const { gateway } = gatewayFor(() => new Response("{}", { status: 404 }));
    await expect(gateway.listImages("p")).rejects.toMatchObject({ retryable: false });
  });
});

describe("CrmProductImageGateway retries", () => {
  it("waits as long as Retry-After says when rate limited, then succeeds", async () => {
    let calls = 0;
    const { gateway, sleep } = gatewayFor((url) => {
      if (url.pathname.endsWith("/Attachments")) return new Response(null, { status: 204 });
      calls += 1;
      return calls === 1
        ? new Response("", { status: 429, headers: { "Retry-After": "7" } })
        : json("product-record-image-empty.json");
    });
    await gateway.listImages("p");
    expect(sleep).toHaveBeenCalledWith(7000);
  });

  it("refreshes the token once on 401 and then carries on", async () => {
    let first = true;
    const { gateway } = gatewayFor((url) => {
      if (first) {
        first = false;
        return new Response("", { status: 401 });
      }
      return url.pathname.endsWith("/Attachments")
        ? new Response(null, { status: 204 })
        : json("product-record-image-empty.json");
    });
    await expect(gateway.listImages("p")).resolves.toEqual([]);
    expect(invalidateZohoCrmAccessToken).toHaveBeenCalledTimes(1);
  });

  it("retries a network failure", async () => {
    let first = true;
    const { gateway } = gatewayFor((url) => {
      if (first) {
        first = false;
        throw new TypeError("fetch failed");
      }
      return url.pathname.endsWith("/Attachments")
        ? new Response(null, { status: 204 })
        : json("product-record-image-empty.json");
    });
    await expect(gateway.listImages("p")).resolves.toEqual([]);
  });
});

describe("CrmProductImageGateway.downloadImage", () => {
  const record = { fileId: "record_image", fingerprint: "x", origin: "record_image" as const };
  const attachment = {
    fileId: "5000000000009000020",
    fingerprint: "x",
    origin: "attachment" as const,
    fileName: "front.jpg",
  };
  const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

  it("downloads the record image from the photo endpoint", async () => {
    const { gateway, fetchFn } = gatewayFor(() => new Response(bytes, { status: 200 }));
    const got = await gateway.downloadImage("p1", { ...record, fileName: null }, 1000);
    expect(got.equals(bytes)).toBe(true);
    expect(new URL(String(fetchFn.mock.calls[0]?.[0])).pathname).toBe("/crm/v8/Products/p1/photo");
  });

  it("downloads an attachment by its id", async () => {
    const { gateway, fetchFn } = gatewayFor(() => new Response(bytes, { status: 200 }));
    await gateway.downloadImage("p1", attachment, 1000);
    expect(new URL(String(fetchFn.mock.calls[0]?.[0])).pathname).toBe(
      "/crm/v8/Products/p1/Attachments/5000000000009000020",
    );
  });

  it("refuses a file larger than the limit, by its declared size and by what arrives", async () => {
    const declared = gatewayFor(
      () => new Response(bytes, { status: 200, headers: { "Content-Length": "5000" } }),
    );
    await expect(declared.gateway.downloadImage("p", attachment, 100)).rejects.toMatchObject({
      reason: "too_large",
      retryable: false,
    });
    const streamed = gatewayFor(() => new Response(Buffer.alloc(500), { status: 200 }));
    await expect(streamed.gateway.downloadImage("p", attachment, 100)).rejects.toBeInstanceOf(
      ZohoImageFetchError,
    );
  });

  it("says not found for a missing file and unavailable for a server error", async () => {
    const missing = gatewayFor(() => new Response(null, { status: 204 }));
    await expect(missing.gateway.downloadImage("p", attachment, 100)).rejects.toMatchObject({
      reason: "not_found",
      retryable: false,
    });
    const broken = gatewayFor(() => new Response("", { status: 500 }));
    await expect(broken.gateway.downloadImage("p", attachment, 100)).rejects.toMatchObject({
      reason: "unavailable",
      retryable: true,
    });
  });
});

describe("CrmProductImageGateway scope refusals", () => {
  const scopeMismatch = () =>
    new Response(
      JSON.stringify({
        code: "OAUTH_SCOPE_MISMATCH",
        details: {},
        message: "invalid oauth scope to access this URL",
        status: "error",
      }),
      { status: 401, headers: { "Content-Type": "application/json" } },
    );
  const withoutAttachmentsScope: Route = (url) =>
    url.pathname.includes("/Attachments") ? scopeMismatch() : json("product-record-image.json");

  function scopeHealth() {
    const log = { warn: vi.fn(), info: vi.fn() };
    return { scopes: new ZohoScopeHealth({ log: log as unknown as Logger }), log };
  }

  it("reports the missing attachments scope once, without a token refresh or retry", async () => {
    const { scopes, log } = scopeHealth();
    const { gateway, fetchFn } = gatewayFor(withoutAttachmentsScope, scopes);

    await expect(gateway.listImages("p")).rejects.toMatchObject({
      reason: "unavailable",
      retryable: true,
      message: "zoho_images_scope_missing",
    });
    expect(invalidateZohoCrmAccessToken).not.toHaveBeenCalled();
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(log.warn).toHaveBeenCalledTimes(1);
    expect(log.warn.mock.calls[0]?.[0]).toMatchObject({
      alert: "zoho_scope_missing",
      scope: ZOHO_PRODUCT_IMAGE_SCOPES.attachments,
      caller: "artwork_images",
    });
    expect(scopes.missingScopes().map((m) => m.scope)).toEqual([
      ZOHO_PRODUCT_IMAGE_SCOPES.attachments,
    ]);
  });

  it("skips Zoho for a held scope, so a pass over many Products makes one refused call", async () => {
    const { scopes, log } = scopeHealth();
    const { gateway, fetchFn } = gatewayFor(withoutAttachmentsScope, scopes);

    for (const id of ["p1", "p2", "p3"]) {
      await expect(gateway.listImages(id)).rejects.toBeInstanceOf(ZohoImageFetchError);
    }
    const attachmentCalls = fetchFn.mock.calls.filter(([u]) => String(u).includes("/Attachments"));
    expect(attachmentCalls).toHaveLength(1);
    expect(log.warn).toHaveBeenCalledTimes(1);
  });

  it("clears the report once Zoho accepts the scope", async () => {
    const { scopes } = scopeHealth();
    scopes.recordRefused(ZOHO_PRODUCT_IMAGE_SCOPES.record, "scope_missing", "artwork_images");
    vi.spyOn(scopes, "isHeld").mockReturnValue(false);
    const { gateway } = gatewayFor(
      (url) =>
        url.pathname.endsWith("/Attachments")
          ? new Response(null, { status: 204 })
          : json("product-record-image-empty.json"),
      scopes,
    );
    await expect(gateway.listImages("p")).resolves.toEqual([]);
    expect(scopes.missingScopes()).toEqual([]);
  });

  it("maps the photo download to the products scope and an attachment to the attachments scope", async () => {
    const { scopes } = scopeHealth();
    const { gateway } = gatewayFor(() => scopeMismatch(), scopes);
    const record = { fileId: "record_image", fingerprint: "x", origin: "record_image" as const };
    await expect(
      gateway.downloadImage("p", { ...record, fileName: null }, 100),
    ).rejects.toBeInstanceOf(ZohoImageFetchError);
    await expect(
      gateway.downloadImage(
        "p",
        { fileId: "9", fingerprint: "x", origin: "attachment", fileName: "a.jpg" },
        100,
      ),
    ).rejects.toBeInstanceOf(ZohoImageFetchError);
    expect(scopes.missingScopes().map((m) => m.scope)).toEqual([
      ZOHO_PRODUCT_IMAGE_SCOPES.record,
      ZOHO_PRODUCT_IMAGE_SCOPES.attachments,
    ]);
  });

  it("still refreshes the token once on an ordinary invalid-token 401", async () => {
    const { scopes, log } = scopeHealth();
    let first = true;
    const { gateway } = gatewayFor((url) => {
      if (first) {
        first = false;
        return new Response(JSON.stringify({ code: "INVALID_TOKEN", status: "error" }), {
          status: 401,
        });
      }
      return url.pathname.endsWith("/Attachments")
        ? new Response(null, { status: 204 })
        : json("product-record-image-empty.json");
    }, scopes);
    await expect(gateway.listImages("p")).resolves.toEqual([]);
    expect(invalidateZohoCrmAccessToken).toHaveBeenCalledTimes(1);
    expect(log.warn).not.toHaveBeenCalled();
  });
});
