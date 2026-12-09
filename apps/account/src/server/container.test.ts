import { describe, expect, it, vi } from "vitest";
import { loadLaxAccountConfig } from "./config";
import { createLaxAccountContainer } from "./container";

const env = (extra: Record<string, string>): NodeJS.ProcessEnv =>
  ({
    NODE_ENV: "test",
    OIDC_ISSUER_URL: "https://auth.example.test",
    OIDC_CLIENT_SECRET_LAX_ACCOUNT_WEB: "secret",
    LAX_ACCOUNT_SESSION_ENCRYPTION_KEY: "0123456789abcdef0123456789abcdef",
    LAX_BID_API_URL: "https://bid-api.example.test",
    LAX_SHOP_API_URL: "https://shop-api.example.test",
    ...extra,
  }) as NodeJS.ProcessEnv;

describe("the Account container", () => {
  it("resolves the offered products once, from the explicit setting", () => {
    const container = createLaxAccountContainer(
      loadLaxAccountConfig(env({ LAX_ACCOUNT_OFFERED_PRODUCTS: "bid" })),
    );
    expect(container.offered).toEqual({ products: ["bid"], sources: ["bid"] });
  });

  it("offers Shop and lax.art together when the setting names them", () => {
    const container = createLaxAccountContainer(
      loadLaxAccountConfig(env({ LAX_ACCOUNT_OFFERED_PRODUCTS: "bid,shop,art" })),
    );
    expect(container.offered).toEqual({
      products: ["bid", "shop", "art"],
      sources: ["bid", "shop"],
    });
  });

  it("reads Shop's selling data as off, with no call, when Shop is not offered", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const container = createLaxAccountContainer(
      loadLaxAccountConfig(env({ LAX_ACCOUNT_OFFERED_PRODUCTS: "bid" })),
    );
    const handle = { sessionId: "s", record: { subject: "u" } } as never;
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const read = await container.selling.readAccess(handle);
    expect(read).toEqual({ status: "off" });
    expect(await container.selling.readEditions(handle)).toEqual({ status: "off" });
    expect(fetchSpy.mock.calls.every(([url]) => !String(url).includes("shop-api"))).toBe(true);
    fetchSpy.mockRestore();
  });
});
