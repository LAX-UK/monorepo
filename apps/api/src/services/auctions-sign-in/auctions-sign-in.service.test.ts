import { Buffer } from "node:buffer";
import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { UserAuctionsSignInHttpApplicationService } from "../user/user-auctions-sign-in-http-application.service.js";
import { type AuctionsSignInAccount, AuctionsSignInService } from "./auctions-sign-in.service.js";
import { type AtgSsoConfig, decodeSsoSigningKey, loadAtgSsoConfig } from "./config.js";

const SECRET = "0123456789abcdef0123456789abcdef"; // gitleaks:allow (test fixture)
const NOW_MS = Date.UTC(2026, 10, 26, 12, 0, 0);

function config(overrides: Partial<AtgSsoConfig> = {}): AtgSsoConfig {
  const base = loadAtgSsoConfig({
    ATG_SSO_ENABLED: true,
    ATG_SSO_SHARED_SECRET: SECRET,
    ATG_SSO_SECRET_ENCODING: "utf8",
    ATG_SSO_ISSUER: "LAX2026SSO",
    ATG_SSO_TENANT_ID: "lax-tenant",
    ATG_SSO_IDENTITY_URL: "https://identity.example.net",
    ATG_SSO_RETURN_HOSTS: ["auctions.lax.bid"],
    OIDC_ISSUER_URL: "https://auth.lax.bid",
  });
  if (!base) throw new Error("expected config");
  return { ...base, ...overrides };
}

const account: AuctionsSignInAccount = {
  email: "jane@example.com",
  emailVerified: true,
  firstName: "Jane",
  lastName: "Smith",
  mobile: "+447400123456",
  mobileCountry: "GB",
  phoneNumber: "+447400123456",
  phoneNumberVerified: true,
  suspended: false,
  deletionRequested: false,
};

const query = {
  tenantId: "lax-tenant",
  redirectUrl: "https://auth.lax.bid/account/authorise/",
  returnUrl: "https://auctions.lax.bid/auctions/123?lot=4",
};

function service(found: AuctionsSignInAccount | null = account, cfg = config()) {
  const save = vi.fn(async () => undefined);
  const svc = new AuctionsSignInService({
    config: cfg,
    accounts: { find: async () => found },
    details: { save },
    now: () => NOW_MS,
  });
  return { svc, save };
}

function decodePart(part: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as Record<string, unknown>;
}

async function readyUrl(cfg = config()): Promise<URL> {
  const outcome = await service(account, cfg).svc.start("u1", query);
  if (outcome.kind !== "ready") throw new Error(`unexpected ${outcome.kind}`);
  return new URL(outcome.location);
}

describe("AuctionsSignInService.start", () => {
  it("sends a complete bidder to signin-sso with the request values", async () => {
    const url = await readyUrl();
    expect(url.origin + url.pathname).toBe("https://identity.example.net/signin-sso");
    expect(url.searchParams.get("tenantId")).toBe(query.tenantId);
    expect(url.searchParams.get("redirectUrl")).toBe(query.redirectUrl);
    expect(url.searchParams.get("returnUrl")).toBe(query.returnUrl);
  });

  it("signs an HS256 JWT that verifies with the shared secret and carries every claim", async () => {
    const jwt = (await readyUrl()).searchParams.get("jwt") ?? "";
    const [header, payload, signature] = jwt.split(".");
    expect(decodePart(header ?? "")).toEqual({ alg: "HS256", typ: "JWT" });
    const expected = createHmac("sha256", Buffer.from(SECRET, "utf8"))
      .update(`${header}.${payload}`)
      .digest("base64url");
    expect(signature).toBe(expected);
    const iat = Math.floor(NOW_MS / 1000);
    expect(decodePart(payload ?? "")).toEqual({
      sub: "jane@example.com",
      iss: "LAX2026SSO",
      aud: "whitelabel",
      iat,
      exp: iat + 1800,
      atg_tenant_id: "lax-tenant",
      given_name: "Jane",
      family_name: "Smith",
      email: "jane@example.com",
      email_verified: true,
      phone_number: "+447400123456",
      phone_number_verified: true,
      atg_country_code: "GB",
    });
  });

  it("uses the hex-decoded key when configured", async () => {
    const hex = "a1b2c3d4e5f60718293a4b5c6d7e8f90"; // gitleaks:allow (test fixture)
    const jwt =
      (await readyUrl(config({ signingKey: decodeSsoSigningKey(hex, "hex") }))).searchParams.get(
        "jwt",
      ) ?? "";
    const [header, payload, signature] = jwt.split(".");
    const expected = createHmac("sha256", Buffer.from(hex, "hex"))
      .update(`${header}.${payload}`)
      .digest("base64url");
    expect(signature).toBe(expected);
  });

  it.each([
    ["another tenant", { ...query, tenantId: "x" }, "tenant"],
    [
      "a foreign redirectUrl",
      { ...query, redirectUrl: "https://evil.example/account/authorise/" },
      "redirect_url",
    ],
    ["a foreign returnUrl", { ...query, returnUrl: "https://evil.example/" }, "return_url"],
    [
      "a look-alike returnUrl",
      { ...query, returnUrl: "https://auctions.lax.bid.evil.example/" },
      "return_url",
    ],
    ["an http returnUrl", { ...query, returnUrl: "http://auctions.lax.bid/" }, "return_url"],
  ])("rejects %s", async (_name, q, reason) => {
    expect(await service().svc.start("u1", q)).toEqual({ kind: "rejected", reason });
  });

  it("never issues a token to a suspended bidder or one awaiting deletion", async () => {
    expect(await service({ ...account, suspended: true }).svc.start("u1", query)).toEqual({
      kind: "unavailable",
      reason: "suspended",
    });
    expect(await service({ ...account, deletionRequested: true }).svc.start("u1", query)).toEqual({
      kind: "unavailable",
      reason: "deletion_requested",
    });
  });

  it("never issues a token for an unconfirmed email", async () => {
    expect(await service({ ...account, emailVerified: false }).svc.start("u1", query)).toEqual({
      kind: "unavailable",
      reason: "email_unverified",
    });
  });

  it("forwards the parsed URLs, never the raw strings", async () => {
    const outcome = await service().svc.start("u1", {
      ...query,
      redirectUrl: "https://auth.lax.bid/account/\tauthorise/",
      returnUrl: "https://auctions.lax.bid\\auctions\n/1",
    });
    if (outcome.kind !== "ready") throw new Error(`unexpected ${outcome.kind}`);
    const url = new URL(outcome.location);
    expect(url.searchParams.get("redirectUrl")).toBe("https://auth.lax.bid/account/authorise/");
    expect(url.searchParams.get("returnUrl")).toBe("https://auctions.lax.bid/auctions/1");
  });

  it.each(["https://evil.example\\@auctions.lax.bid/", "https://auctions.lax.bid\t.evil.example/"])(
    "rejects the disguised return address %j",
    async (returnUrl) => {
      expect(await service().svc.start("u1", { ...query, returnUrl })).toEqual({
        kind: "rejected",
        reason: "return_url",
      });
    },
  );

  it("asks for the missing details", async () => {
    expect(
      await service({ ...account, firstName: null, mobile: null, phoneNumber: null }).svc.start(
        "u1",
        query,
      ),
    ).toEqual({ kind: "details_required", missing: ["firstName", "phone"], emailUnusable: false });
  });
});

describe("UserAuctionsSignInHttpApplicationService", () => {
  it("answers 404 for both calls while the feature is off", async () => {
    const http = new UserAuctionsSignInHttpApplicationService(null);
    expect((await http.start({ userId: "u1", body: query })).status).toBe(404);
    expect(
      (
        await http.saveDetails({
          userId: "u1",
          body: { firstName: "J", lastName: "S", mobile: "+447400123456", mobileCountry: "GB" },
        })
      ).status,
    ).toBe(404);
  });

  it("maps each outcome", async () => {
    const http = new UserAuctionsSignInHttpApplicationService(service().svc);
    const ready = await http.start({ userId: "u1", body: query });
    expect(ready.status).toBe(200);
    expect((ready.body as { data: { status: string } }).data.status).toBe("ready");
    expect((await http.start({ userId: "u1", body: { ...query, tenantId: "x" } })).status).toBe(
      400,
    );
    const suspended = new UserAuctionsSignInHttpApplicationService(
      service({ ...account, suspended: true }).svc,
    );
    expect((await suspended.start({ userId: "u1", body: query })).status).toBe(403);
  });

  it("saves details through the writer", async () => {
    const { svc, save } = service();
    const http = new UserAuctionsSignInHttpApplicationService(svc);
    const details = {
      firstName: "Jane",
      lastName: "Smith",
      mobile: "+447400123456",
      mobileCountry: "GB",
    };
    expect((await http.saveDetails({ userId: "u1", body: details })).status).toBe(200);
    expect(save).toHaveBeenCalledWith("u1", details);
  });
});
