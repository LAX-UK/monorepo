import { Buffer } from "node:buffer";
import { createHmac } from "node:crypto";
import type { AuctionsBidderProfile } from "@auction/identity-contracts";
import { describe, expect, it, vi } from "vitest";
import { Hs256TokenSigner } from "../../infrastructure/hs256-token-signer.js";
import {
  type AtgSsoConfig,
  decodeSsoSigningKey,
  loadAtgSsoConfig,
} from "./white-label-sign-in.config.js";
import {
  type WhiteLabelAssuranceFacts,
  WhiteLabelBidderUnavailableError,
  type WhiteLabelSubject,
} from "./white-label-sign-in.ports.js";
import { WhiteLabelSignInService } from "./white-label-sign-in.service.js";

const SECRET = "0123456789abcdef0123456789abcdef"; // gitleaks:allow (test fixture)
const NOW_MS = Date.UTC(2026, 10, 26, 12, 0, 0);

const loaded = loadAtgSsoConfig({
  ATG_SSO_ENABLED: true,
  ATG_SSO_SHARED_SECRET: SECRET,
  ATG_SSO_SECRET_ENCODING: "utf8",
  ATG_SSO_ISSUER: "LAX2026SSO",
  ATG_SSO_TENANT_ID: "auctions.lax.bid",
  ATG_SSO_IDENTITY_URL: "https://secure-login.globalauctionplatform.com",
  ATG_SSO_RETURN_HOSTS: ["auctions.lax.bid"],
  OIDC_ISSUER_URL: "https://auth.lax.bid",
  WEB_ORIGIN: "https://lax.bid",
});
if (!loaded) throw new Error("expected config");
const config: AtgSsoConfig = loaded;

const subject: WhiteLabelSubject = {
  email: "jane@example.com",
  emailVerified: true,
  status: "usable",
};
const ready: AuctionsBidderProfile = {
  status: "ready",
  givenName: "Jane",
  familyName: "Smith",
  phoneNumber: "+447400123456",
  phoneNumberVerified: true,
  countryCode: "GB",
};
const query = {
  tenantId: "auctions.lax.bid",
  redirectUrl: "https://auth.lax.bid/account/authorise/",
  returnUrl: "https://auctions.lax.bid/auctions/123?lot=4",
};

function service(
  opts: {
    session?: boolean;
    subject?: WhiteLabelSubject | null;
    bidder?: AuctionsBidderProfile | Error;
    assurance?: Partial<WhiteLabelAssuranceFacts>;
    signOutOk?: boolean;
    key?: Buffer;
    recorder?: () => void;
  } = {},
) {
  const end = vi.fn(async () => ({ ok: opts.signOutOk !== false, setCookies: ["s=; Max-Age=0"] }));
  const read = vi.fn(async () => {
    if (opts.bidder instanceof Error) throw opts.bidder;
    return opts.bidder ?? ready;
  });
  const record = vi.fn(opts.recorder ?? (() => undefined));
  const svc = new WhiteLabelSignInService({
    config: { ...config, ...(opts.key ? { signingKey: opts.key } : {}) },
    sessions: {
      current: async () => (opts.session === false ? null : { subjectId: "u1", sessionId: "s1" }),
    },
    subjects: { find: async () => (opts.subject === undefined ? subject : opts.subject) },
    assurance: {
      read: async () => ({
        isStaff: false,
        twoStepRequired: false,
        twoStepCompleted: false,
        ...opts.assurance,
      }),
    },
    bidders: { read },
    signer: new Hs256TokenSigner(opts.key ?? config.signingKey),
    recorder: { record },
    signOut: { end },
    now: () => NOW_MS,
  });
  return { svc, end, read, record };
}

function part(token: string, index: number): Record<string, unknown> {
  return JSON.parse(Buffer.from(token.split(".")[index] ?? "", "base64url").toString("utf8"));
}

const bidPage = (reason: string) => {
  const q = new URLSearchParams(query);
  q.set("reason", reason);
  return `https://lax.bid/auctions-sign-in?${q.toString()}`;
};

describe("authorise: token", () => {
  it("signs an HS256 token with every mandatory claim and redirects to signin-sso", async () => {
    const outcome = await service().svc.authorise(query, new Headers());
    if (outcome.kind !== "redirect") throw new Error(outcome.kind);
    expect(outcome.step).toBe("token_issued");
    const url = new URL(outcome.location);
    expect(url.origin + url.pathname).toBe(
      "https://secure-login.globalauctionplatform.com/signin-sso",
    );
    expect(Object.fromEntries([...url.searchParams].filter(([k]) => k !== "jwt"))).toEqual(query);
    const jwt = url.searchParams.get("jwt") ?? "";
    expect(part(jwt, 0)).toEqual({ alg: "HS256", typ: "JWT" });
    const [h, p, sig] = jwt.split(".");
    expect(sig).toBe(
      createHmac("sha256", Buffer.from(SECRET)).update(`${h}.${p}`).digest("base64url"),
    );
    const iat = Math.floor(NOW_MS / 1000);
    expect(part(jwt, 1)).toEqual({
      sub: "jane@example.com",
      iss: "LAX2026SSO",
      aud: "whitelabel",
      iat,
      exp: iat + 1800,
      atg_tenant_id: "auctions.lax.bid",
      given_name: "Jane",
      family_name: "Smith",
      email: "jane@example.com",
      email_verified: true,
      phone_number: "+447400123456",
      phone_number_verified: true,
      atg_country_code: "GB",
    });
  });

  it("signs with the hex-decoded key when configured", async () => {
    const hex = "a1b2c3d4e5f60718293a4b5c6d7e8f90"; // gitleaks:allow (test fixture)
    const outcome = await service({ key: decodeSsoSigningKey(hex, "hex") }).svc.authorise(
      query,
      new Headers(),
    );
    if (outcome.kind !== "redirect") throw new Error(outcome.kind);
    const [h, p, sig] = (new URL(outcome.location).searchParams.get("jwt") ?? "").split(".");
    expect(sig).toBe(
      createHmac("sha256", Buffer.from(hex, "hex")).update(`${h}.${p}`).digest("base64url"),
    );
  });

  it("forwards the parsed URLs, never the raw strings", async () => {
    const outcome = await service().svc.authorise(
      {
        ...query,
        redirectUrl: "https://auth.lax.bid/account/\tauthorise/",
        returnUrl: "https://auctions.lax.bid\\auctions\n/1",
      },
      new Headers(),
    );
    if (outcome.kind !== "redirect") throw new Error(outcome.kind);
    const url = new URL(outcome.location);
    expect(url.searchParams.get("redirectUrl")).toBe("https://auth.lax.bid/account/authorise/");
    expect(url.searchParams.get("returnUrl")).toBe("https://auctions.lax.bid/auctions/1");
  });
});

describe("authorise: the platform's callback path", () => {
  it("passes a relative returnUrl on the white-label site back unchanged", async () => {
    const returnUrl = "/en-gb/auction-catalogues/lax/catalogue-id-abc?page=2";
    const outcome = await service().svc.authorise({ ...query, returnUrl }, new Headers());
    if (outcome.kind !== "redirect") throw new Error(outcome.kind);
    expect(new URL(outcome.location).searchParams.get("returnUrl")).toBe(returnUrl);
  });

  it("passes a path on the identity host back unchanged", async () => {
    const redirectUrl = "/External/Callback?tenantId=auctions.lax.bid";
    const outcome = await service().svc.authorise({ ...query, redirectUrl }, new Headers());
    if (outcome.kind !== "redirect") throw new Error(outcome.kind);
    expect(new URL(outcome.location).searchParams.get("redirectUrl")).toBe(redirectUrl);
  });
});

describe("authorise: request checks", () => {
  it.each([
    [{ ...query, tenantId: "other" }, "tenant"],
    [{ ...query, tenantId: undefined }, "tenant"],
    [{ ...query, redirectUrl: "https://evil.example/account/authorise/" }, "redirect_url"],
    [{ ...query, redirectUrl: "https://auth.lax.bid/account/authorise/?x=1" }, "redirect_url"],
    [{ ...query, redirectUrl: "http://auth.lax.bid/account/authorise/" }, "redirect_url"],
    [{ ...query, redirectUrl: "//evil.example/External/Callback" }, "redirect_url"],
    [{ ...query, redirectUrl: "/\\evil.example/External/Callback" }, "redirect_url"],
    [{ ...query, redirectUrl: "/External/Callback\n" }, "redirect_url"],
    [{ ...query, redirectUrl: "/External/Callback#x" }, "redirect_url"],
    [{ ...query, returnUrl: "https://evil.example/" }, "return_url"],
    [{ ...query, returnUrl: "https://auctions.lax.bid.evil.example/" }, "return_url"],
    [{ ...query, returnUrl: "https://evil.example\\@auctions.lax.bid/" }, "return_url"],
    [{ ...query, returnUrl: "https://auctions.lax.bid\t.evil.example/" }, "return_url"],
    [{ ...query, returnUrl: "https://u:p@auctions.lax.bid/" }, "return_url"],
    [{ ...query, returnUrl: "https://auctions.lax.bid:8443/" }, "return_url"],
    [{ ...query, returnUrl: "javascript:alert(1)" }, "return_url"],
    [{ ...query, returnUrl: "//evil.example/" }, "return_url"],
    [{ ...query, returnUrl: "/..//evil.example" }, "return_url"],
    [{ ...query, redirectUrl: "/..//evil.example" }, "redirect_url"],
    [{ ...query, returnUrl: "/.//evil.example" }, "return_url"],
    [{ ...query, redirectUrl: "/.//evil.example" }, "redirect_url"],
    [{ ...query, returnUrl: "/a/..//evil.example" }, "return_url"],
    [{ ...query, redirectUrl: "/a/..//evil.example" }, "redirect_url"],
    [{ ...query, returnUrl: "/%2e%2e//evil.example" }, "return_url"],
    [{ ...query, redirectUrl: "/%2e%2e//evil.example" }, "redirect_url"],
    [{ ...query, returnUrl: "/.%2e//evil.example" }, "return_url"],
    [{ ...query, redirectUrl: "/.%2e//evil.example" }, "redirect_url"],
    [{ ...query, returnUrl: "/auctions#x" }, "return_url"],
  ])("rejects %j", async (q, reason) => {
    const { svc, read } = service();
    expect(await svc.authorise(q, new Headers())).toEqual({ kind: "rejected", reason });
    expect(read).not.toHaveBeenCalled();
  });
});

describe("authorise: the person", () => {
  it("always names the reason: a signed-out person goes with reason=sign_in", async () => {
    expect(await service({ session: false }).svc.authorise(query, new Headers())).toEqual({
      kind: "redirect",
      step: "sign_in",
      location: bidPage("sign_in"),
    });
    expect(await service({ subject: null }).svc.authorise(query, new Headers())).toMatchObject({
      step: "sign_in",
      location: bidPage("sign_in"),
    });
  });

  it("never issues a token to a staff account (policy)", async () => {
    const { svc, read } = service({ assurance: { isStaff: true, twoStepCompleted: true } });
    expect(await svc.authorise(query, new Headers())).toMatchObject({
      step: "staff",
      location: bidPage("staff"),
    });
    expect(read).not.toHaveBeenCalled();
  });

  it("asks for two-step verification when the policy requires it and this sign-in lacks it", async () => {
    const { svc, read } = service({
      assurance: { twoStepRequired: true, twoStepCompleted: false },
    });
    expect(await svc.authorise(query, new Headers())).toMatchObject({
      step: "two_step",
      location: bidPage("two_step"),
    });
    expect(read).not.toHaveBeenCalled();
    const done = service({ assurance: { twoStepRequired: true, twoStepCompleted: true } });
    expect((await done.svc.authorise(query, new Headers())).kind).toBe("redirect");
    expect(await done.svc.authorise(query, new Headers())).toMatchObject({ step: "token_issued" });
  });

  it.each<[string, WhiteLabelSubject, string]>([
    ["an unconfirmed email", { ...subject, emailVerified: false }, "email_unverified"],
    ["a disabled or merged account", { ...subject, status: "unusable" }, "account_unusable"],
    ["an account being deleted", { ...subject, status: "deleting" }, "account_deleting"],
    [
      "an email over 50 characters",
      { ...subject, email: `${"a".repeat(45)}@example.com` },
      "email_unusable",
    ],
  ])("never issues a token for %s", async (_name, s, reason) => {
    const { svc, read } = service({ subject: s });
    expect(await svc.authorise(query, new Headers())).toMatchObject({
      kind: "redirect",
      step: reason,
      location: bidPage(reason),
    });
    expect(read).not.toHaveBeenCalled();
  });

  it("sends a suspended bidder to the suspended page", async () => {
    expect(
      await service({ bidder: { status: "suspended" } }).svc.authorise(query, new Headers()),
    ).toEqual({
      kind: "redirect",
      step: "suspended",
      subjectId: "u1",
      location: "https://lax.bid/account-suspended",
    });
  });

  it("asks Bid for details when Bid says they are missing", async () => {
    expect(
      await service({ bidder: { status: "details_required" } }).svc.authorise(query, new Headers()),
    ).toMatchObject({ step: "details", location: bidPage("details") });
  });

  it("answers unavailable with the cause when Bid can't be asked", async () => {
    expect(
      await service({
        bidder: new WhiteLabelBidderUnavailableError("rejected", 401),
      }).svc.authorise(query, new Headers()),
    ).toEqual({
      kind: "unavailable",
      cause: "rejected",
      status: 401,
      location: bidPage("service_unavailable"),
    });
    expect(
      await service({ bidder: new Error("boom") }).svc.authorise(query, new Headers()),
    ).toEqual({ kind: "unavailable", cause: "unknown", location: bidPage("service_unavailable") });
  });
});

describe("authorise: recording the sign-in", () => {
  it("tells the recorder once, with the subject, when a token is issued", async () => {
    const { svc, record } = service();
    expect(await svc.authorise(query, new Headers())).toMatchObject({ step: "token_issued" });
    expect(record).toHaveBeenCalledExactlyOnceWith("u1");
  });

  it("still returns the redirect when the recorder throws", async () => {
    const { svc, record } = service({
      recorder: () => {
        throw new Error("boom");
      },
    });
    expect(await svc.authorise(query, new Headers())).toMatchObject({
      kind: "redirect",
      step: "token_issued",
    });
    expect(record).toHaveBeenCalledOnce();
  });

  it.each<[string, Parameters<typeof service>[0]]>([
    ["a signed-out person", { session: false }],
    ["an unconfirmed email", { subject: { ...subject, emailVerified: false } }],
    ["a staff account", { assurance: { isStaff: true } }],
    ["two-step verification still needed", { assurance: { twoStepRequired: true } }],
    ["a suspended bidder", { bidder: { status: "suspended" } }],
    ["missing details", { bidder: { status: "details_required" } }],
    ["Bid being unavailable", { bidder: new Error("down") }],
  ])("does not record for %s", async (_name, opts) => {
    const { svc, record } = service(opts);
    await svc.authorise(query, new Headers());
    expect(record).not.toHaveBeenCalled();
  });
});

describe("logout", () => {
  it.each([
    ["https://auctions.lax.bid/", "https://auctions.lax.bid/"],
    [
      "https://secure-login.globalauctionplatform.com/done",
      "https://secure-login.globalauctionplatform.com/done",
    ],
    ["https://auctions.lax.bid/\tsigned\n-out", "https://auctions.lax.bid/signed-out"],
    ["/", "https://auctions.lax.bid/"],
    ["/en-gb/", "https://auctions.lax.bid/en-gb/"],
    ["/en-gb/logged-out?x=1&y=2", "https://auctions.lax.bid/en-gb/logged-out?x=1&y=2"],
  ])("ends the sign-in and returns to %s", async (redirectUrl, location) => {
    const { svc, end } = service();
    expect(await svc.logout({ redirectUrl }, new Headers())).toEqual({
      kind: "redirect",
      location,
      setCookies: ["s=; Max-Age=0"],
    });
    expect(end).toHaveBeenCalledWith(expect.any(Headers), { subjectId: "u1", sessionId: "s1" });
  });

  it("just returns when nobody is signed in", async () => {
    const { svc, end } = service({ session: false });
    expect(await svc.logout({ redirectUrl: "https://auctions.lax.bid/" }, new Headers())).toEqual({
      kind: "redirect",
      location: "https://auctions.lax.bid/",
      setCookies: [],
    });
    expect(end).not.toHaveBeenCalled();
  });

  it.each([
    undefined,
    "https://evil.example/",
    "http://auctions.lax.bid/",
    "https://secure-login.globalauctionplatform.com.evil.example/",
    "https://evil.example\\@auctions.lax.bid/",
    "https://evil.example\t/",
    "//evil.example/",
    "/\\evil",
    "/signed-out\n",
    "/signed-out#section",
    "/..//evil.example",
    "/.//evil.example",
    "/a/..//evil.example",
    "/%2e%2e//evil.example",
    "/.%2e//evil.example",
  ])("refuses %j and signs nobody out", async (redirectUrl) => {
    const { svc, end } = service();
    expect(await svc.logout({ redirectUrl }, new Headers())).toEqual({ kind: "rejected" });
    expect(end).not.toHaveBeenCalled();
  });

  it("reports a failed sign-out", async () => {
    const { svc } = service({ signOutOk: false });
    expect(await svc.logout({ redirectUrl: "https://auctions.lax.bid/" }, new Headers())).toEqual({
      kind: "failed",
      location:
        "https://lax.bid/auctions-sign-in/sign-out-failed?redirectUrl=https%3A%2F%2Fauctions.lax.bid%2F",
    });
  });
});
