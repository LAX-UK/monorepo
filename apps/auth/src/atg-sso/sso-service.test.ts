import { Buffer } from "node:buffer";
import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { type AtgSsoConfig, decodeSsoSigningKey, loadAtgSsoConfig } from "./config.js";
import type { SsoAccount } from "./sso-ports.js";
import { createAtgSsoService } from "./sso-service.js";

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
    WEB_ORIGIN: "https://lax.bid",
    COOKIE_DOMAIN: ".lax.bid",
  });
  if (!base) throw new Error("expected config");
  return { ...base, ...overrides };
}

const account: SsoAccount = {
  id: "user-1",
  email: "jane@example.com",
  emailVerified: true,
  firstName: "Jane",
  lastName: "Smith",
  mobile: "+447400123456",
  mobileCountry: "GB",
  phoneNumber: "+447400123456",
  phoneNumberVerified: true,
  suspended: false,
  staff: false,
  deletionRequested: false,
};

const validQuery = {
  tenantId: "lax-tenant",
  redirectUrl: "https://auth.lax.bid/account/authorise/",
  returnUrl: "https://auctions.lax.bid/auctions/123?lot=4",
};

function service(
  opts: { userId?: string | null; account?: SsoAccount | null; cfg?: AtgSsoConfig } = {},
) {
  const signOut = vi.fn(async () => ["session=; Max-Age=0"]);
  const svc = createAtgSsoService({
    config: opts.cfg ?? config(),
    sessions: {
      currentUserId: async () => (opts.userId === undefined ? "user-1" : opts.userId),
      signOut,
    },
    accounts: {
      findById: async () => (opts.account === undefined ? account : opts.account),
    },
    now: () => NOW_MS,
  });
  return { svc, signOut };
}

function decodePart(part: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as Record<string, unknown>;
}

async function issuedToken(query = validQuery, cfg = config()) {
  const { svc } = service({ cfg });
  const outcome = await svc.authorise(query, new Headers());
  if (outcome.kind !== "redirect") throw new Error(`unexpected ${outcome.kind}`);
  return { outcome, url: new URL(outcome.location) };
}

describe("authorise: token", () => {
  it("redirects to the identity URL's signin-sso with the request values", async () => {
    const { outcome, url } = await issuedToken();
    expect(outcome.step).toBe("token_issued");
    expect(url.origin + url.pathname).toBe("https://identity.example.net/signin-sso");
    expect(url.searchParams.get("tenantId")).toBe(validQuery.tenantId);
    expect(url.searchParams.get("redirectUrl")).toBe(validQuery.redirectUrl);
    expect(url.searchParams.get("returnUrl")).toBe(validQuery.returnUrl);
  });

  it("passes the platform's callback path back unchanged", async () => {
    const redirectUrl = "/External/Callback?tenantId=lax-tenant";
    const { outcome, url } = await issuedToken({ ...validQuery, redirectUrl });
    expect(outcome.step).toBe("token_issued");
    expect(url.searchParams.get("redirectUrl")).toBe(redirectUrl);
  });

  it("passes relative paths back unchanged, as the live white-label site sends them", async () => {
    const live = {
      ...validQuery,
      redirectUrl: "/External/Callback?tenantId=lax-tenant",
      returnUrl: "/en-gb/auction-catalogues/lax/catalogue-id-abc?page=2",
    };
    const { outcome, url } = await issuedToken(live);
    expect(outcome.step).toBe("token_issued");
    expect(url.searchParams.get("redirectUrl")).toBe(live.redirectUrl);
    expect(url.searchParams.get("returnUrl")).toBe(live.returnUrl);
  });

  it("keeps a path on the identity URL", async () => {
    const { url } = await issuedToken(
      validQuery,
      config({ identityUrl: new URL("https://identity.example.net/tenant-a") }),
    );
    expect(url.pathname).toBe("/tenant-a/signin-sso");
  });

  it("signs an HS256 JWT that verifies with the shared secret", async () => {
    const { url } = await issuedToken();
    const jwt = url.searchParams.get("jwt") ?? "";
    const [header, payload, signature] = jwt.split(".");
    expect(decodePart(header ?? "")).toEqual({ alg: "HS256", typ: "JWT" });
    const expected = createHmac("sha256", Buffer.from(SECRET, "utf8"))
      .update(`${header}.${payload}`)
      .digest("base64url");
    expect(signature).toBe(expected);
  });

  it("carries every mandatory claim with a 30 minute lifetime", async () => {
    const { url } = await issuedToken();
    const claims = decodePart((url.searchParams.get("jwt") ?? "").split(".")[1] ?? "");
    const iat = Math.floor(NOW_MS / 1000);
    expect(claims).toEqual({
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

  it("signs with the hex-decoded key when the secret is configured as hex", async () => {
    const hexSecret = "a1b2c3d4e5f60718293a4b5c6d7e8f90"; // gitleaks:allow (test fixture)
    const cfg = config({ signingKey: decodeSsoSigningKey(hexSecret, "hex") });
    const { url } = await issuedToken(validQuery, cfg);
    const [header, payload, signature] = (url.searchParams.get("jwt") ?? "").split(".");
    const expected = createHmac("sha256", Buffer.from(hexSecret, "hex"))
      .update(`${header}.${payload}`)
      .digest("base64url");
    expect(signature).toBe(expected);
  });
});

describe("authorise: request checks", () => {
  const cases: Array<[string, Record<string, string | undefined>, string]> = [
    ["missing tenant", { ...validQuery, tenantId: undefined }, "tenant"],
    ["other tenant", { ...validQuery, tenantId: "someone-else" }, "tenant"],
    [
      "redirectUrl on another host",
      { ...validQuery, redirectUrl: "https://evil.example/account/authorise/" },
      "redirect_url",
    ],
    [
      "redirectUrl on another path",
      { ...validQuery, redirectUrl: "https://auth.lax.bid/api/auth/sign-out" },
      "redirect_url",
    ],
    [
      "redirectUrl with a query",
      { ...validQuery, redirectUrl: "https://auth.lax.bid/account/authorise/?next=x" },
      "redirect_url",
    ],
    [
      "redirectUrl over http",
      { ...validQuery, redirectUrl: "http://auth.lax.bid/account/authorise/" },
      "redirect_url",
    ],
    [
      "redirectUrl as a protocol-relative URL",
      { ...validQuery, redirectUrl: "//evil.example/External/Callback" },
      "redirect_url",
    ],
    [
      "redirectUrl as a backslash path",
      { ...validQuery, redirectUrl: "/\\evil.example/External/Callback" },
      "redirect_url",
    ],
    [
      "redirectUrl path with a newline",
      { ...validQuery, redirectUrl: "/External/Callback\n" },
      "redirect_url",
    ],
    [
      "redirectUrl path with a fragment",
      { ...validQuery, redirectUrl: "/External/Callback#x" },
      "redirect_url",
    ],
    [
      "returnUrl as a protocol-relative URL",
      { ...validQuery, returnUrl: "//evil.example/" },
      "return_url",
    ],
    ["returnUrl path with a fragment", { ...validQuery, returnUrl: "/auctions#x" }, "return_url"],
    [
      "returnUrl on another host",
      { ...validQuery, returnUrl: "https://evil.example/" },
      "return_url",
    ],
    [
      "returnUrl on a look-alike host",
      { ...validQuery, returnUrl: "https://auctions.lax.bid.evil.example/" },
      "return_url",
    ],
    [
      "returnUrl with credentials",
      { ...validQuery, returnUrl: "https://user:pw@auctions.lax.bid/" },
      "return_url",
    ],
    ["returnUrl over http", { ...validQuery, returnUrl: "http://auctions.lax.bid/" }, "return_url"],
    ["returnUrl as javascript", { ...validQuery, returnUrl: "javascript:alert(1)" }, "return_url"],
    ["returnUrl protocol-relative", { ...validQuery, returnUrl: "//evil.example/" }, "return_url"],
    [
      "returnUrl dot segments /..//evil.example",
      { ...validQuery, returnUrl: "/..//evil.example" },
      "return_url",
    ],
    [
      "redirectUrl dot segments /..//evil.example",
      { ...validQuery, redirectUrl: "/..//evil.example" },
      "redirect_url",
    ],
    [
      "returnUrl dot segments /.//evil.example",
      { ...validQuery, returnUrl: "/.//evil.example" },
      "return_url",
    ],
    [
      "redirectUrl dot segments /.//evil.example",
      { ...validQuery, redirectUrl: "/.//evil.example" },
      "redirect_url",
    ],
    [
      "returnUrl dot segments /a/..//evil.example",
      { ...validQuery, returnUrl: "/a/..//evil.example" },
      "return_url",
    ],
    [
      "redirectUrl dot segments /a/..//evil.example",
      { ...validQuery, redirectUrl: "/a/..//evil.example" },
      "redirect_url",
    ],
    [
      "returnUrl dot segments /%2e%2e//evil.example",
      { ...validQuery, returnUrl: "/%2e%2e//evil.example" },
      "return_url",
    ],
    [
      "redirectUrl dot segments /%2e%2e//evil.example",
      { ...validQuery, redirectUrl: "/%2e%2e//evil.example" },
      "redirect_url",
    ],
    [
      "returnUrl dot segments /.%2e//evil.example",
      { ...validQuery, returnUrl: "/.%2e//evil.example" },
      "return_url",
    ],
    [
      "redirectUrl dot segments /.%2e//evil.example",
      { ...validQuery, redirectUrl: "/.%2e//evil.example" },
      "redirect_url",
    ],
    [
      "returnUrl with a port",
      { ...validQuery, returnUrl: "https://auctions.lax.bid:8443/" },
      "return_url",
    ],
  ];

  for (const [name, query, reason] of cases) {
    it(`rejects ${name}`, async () => {
      const { svc } = service();
      expect(await svc.authorise(query, new Headers())).toEqual({ kind: "rejected", reason });
    });
  }

  // Parsing drops tabs and newlines and reads a backslash as a slash; only parsed values go on.
  it("forwards the parsed URLs, never the raw strings", async () => {
    const { svc } = service();
    const outcome = await svc.authorise(
      {
        ...validQuery,
        redirectUrl: "https://auth.lax.bid/account/\tauthorise/",
        returnUrl: "https://auctions.lax.bid\\auctions\n/1",
      },
      new Headers(),
    );
    if (outcome.kind !== "redirect") throw new Error(`unexpected ${outcome.kind}`);
    const url = new URL(outcome.location);
    expect(url.searchParams.get("redirectUrl")).toBe("https://auth.lax.bid/account/authorise/");
    expect(url.searchParams.get("returnUrl")).toBe("https://auctions.lax.bid/auctions/1");
  });

  it.each([
    "https://evil.example\\@auctions.lax.bid/",
    "https://auctions.lax.bid\t.evil.example/",
    "\nhttps://evil.example/",
  ])("rejects the disguised return address %j", async (returnUrl) => {
    const { svc } = service();
    expect(await svc.authorise({ ...validQuery, returnUrl }, new Headers())).toEqual({
      kind: "rejected",
      reason: "return_url",
    });
  });

  it("accepts redirectUrl without the trailing slash", async () => {
    const { svc } = service();
    const outcome = await svc.authorise(
      { ...validQuery, redirectUrl: "https://auth.lax.bid/account/authorise" },
      new Headers(),
    );
    expect(outcome.kind).toBe("redirect");
  });
});

describe("authorise: the person", () => {
  const continuePath = `/auctions-sign-in?${new URLSearchParams(validQuery).toString()}`;

  it("sends a signed-out person to LAX sign-in, returning to the continue page", async () => {
    const { svc } = service({ userId: null });
    const outcome = await svc.authorise(validQuery, new Headers());
    expect(outcome).toMatchObject({ kind: "redirect", step: "sign_in_required" });
    if (outcome.kind !== "redirect") return;
    const url = new URL(outcome.location);
    expect(url.origin + url.pathname).toBe("https://lax.bid/login");
    expect(url.searchParams.get("next")).toBe(continuePath);
  });

  it("treats a session whose user no longer exists as signed out", async () => {
    const { svc } = service({ account: null });
    const outcome = await svc.authorise(validQuery, new Headers());
    expect(outcome).toMatchObject({ step: "sign_in_required" });
  });

  it("clears the session cookies when sending a signed-out person to sign in", async () => {
    const { svc, signOut } = service({ account: null });
    const outcome = await svc.authorise(validQuery, new Headers());
    expect(signOut).toHaveBeenCalledOnce();
    expect(outcome).toMatchObject({
      step: "sign_in_required",
      setCookies: ["session=; Max-Age=0"],
    });
  });

  it("never issues a token to a staff account", async () => {
    const { svc } = service({ account: { ...account, staff: true } });
    const outcome = await svc.authorise(validQuery, new Headers());
    expect(outcome).toEqual({
      kind: "redirect",
      step: "staff_not_allowed",
      userId: "user-1",
      location: `https://lax.bid${continuePath}`,
    });
  });

  it("never issues a token to a suspended account", async () => {
    const { svc } = service({ account: { ...account, suspended: true } });
    const outcome = await svc.authorise(validQuery, new Headers());
    expect(outcome).toEqual({
      kind: "redirect",
      step: "suspended",
      userId: "user-1",
      location: "https://lax.bid/account-suspended",
    });
  });

  it("never issues a token for an unconfirmed email; the continue page asks to confirm it", async () => {
    const { svc } = service({ account: { ...account, emailVerified: false } });
    const outcome = await svc.authorise(validQuery, new Headers());
    expect(outcome).toEqual({
      kind: "redirect",
      step: "email_unverified",
      userId: "user-1",
      location: `https://lax.bid${continuePath}`,
    });
  });

  it("never issues a token when deletion has been requested", async () => {
    const { svc } = service({ account: { ...account, deletionRequested: true } });
    const outcome = await svc.authorise(validQuery, new Headers());
    expect(outcome).toMatchObject({
      step: "details_required",
      location: `https://lax.bid${continuePath}`,
    });
    expect(outcome.kind === "redirect" && outcome.location).not.toContain("jwt=");
  });

  it("asks for details when a mandatory claim is missing", async () => {
    for (const gap of [
      { firstName: null },
      { lastName: "" },
      { mobile: null, phoneNumber: null },
    ]) {
      const { svc } = service({ account: { ...account, ...gap } });
      const outcome = await svc.authorise(validQuery, new Headers());
      expect(outcome).toMatchObject({
        kind: "redirect",
        step: "details_required",
        location: `https://lax.bid${continuePath}`,
      });
    }
  });
});

describe("logout", () => {
  it("signs out and returns to the white-label site", async () => {
    const { svc, signOut } = service();
    const outcome = await svc.logout({ redirectUrl: "https://auctions.lax.bid/" }, new Headers());
    expect(signOut).toHaveBeenCalledOnce();
    expect(outcome).toEqual({
      kind: "redirect",
      location: "https://auctions.lax.bid/",
      setCookies: [
        "session=; Max-Age=0",
        "lax_acting_legal_entity_id=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Max-Age=0; SameSite=Lax; Domain=.lax.bid",
        "lax_acting_legal_entity_id=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Max-Age=0; SameSite=Lax",
      ],
    });
  });

  it("redirects to the parsed address when the raw one carries tabs or newlines", async () => {
    const { svc } = service();
    const outcome = await svc.logout(
      { redirectUrl: "https://auctions.lax.bid/\tsigned\n-out" },
      new Headers(),
    );
    expect(outcome).toMatchObject({
      kind: "redirect",
      location: "https://auctions.lax.bid/signed-out",
    });
  });

  it.each([
    ["/", "https://auctions.lax.bid/"],
    ["/en-gb/", "https://auctions.lax.bid/en-gb/"],
    ["/en-gb/logged-out?x=1&y=2", "https://auctions.lax.bid/en-gb/logged-out?x=1&y=2"],
  ])("resolves the path %s to the white-label site", async (redirectUrl, location) => {
    const { svc, signOut } = service();
    const outcome = await svc.logout({ redirectUrl }, new Headers());
    expect(signOut).toHaveBeenCalledOnce();
    expect(outcome).toMatchObject({ kind: "redirect", location });
  });

  it("may return to the identity host", async () => {
    const { svc } = service();
    const outcome = await svc.logout(
      { redirectUrl: "https://identity.example.net/signout-callback" },
      new Headers(),
    );
    expect(outcome.kind).toBe("redirect");
  });

  for (const redirectUrl of [
    undefined,
    "https://evil.example/",
    "http://auctions.lax.bid/",
    "//evil.example/",
    "/\\evil",
    "/signed-out\n",
    "/signed-out#section",
    "/..//evil.example",
    "/.//evil.example",
    "/a/..//evil.example",
    "/%2e%2e//evil.example",
    "/.%2e//evil.example",
    "https://identity.example.net.evil.example/",
    "https://identity.example.net:8443/",
    "https://evil.example\\@identity.example.net/",
  ]) {
    it(`refuses ${redirectUrl ?? "no redirectUrl"} without signing out`, async () => {
      const { svc, signOut } = service();
      const outcome = await svc.logout({ redirectUrl }, new Headers());
      expect(outcome).toEqual({ kind: "rejected", reason: "redirect_url" });
      expect(signOut).not.toHaveBeenCalled();
    });
  }
});
