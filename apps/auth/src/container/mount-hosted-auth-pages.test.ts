import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import {
  type HostedAuthPageMountOptions,
  mountHostedAuthPages,
} from "./mount-hosted-auth-pages.js";

const capabilities: Omit<HostedAuthPageMountOptions, "getSession"> = {
  googleEnabled: false,
  appleEnabled: false,
  phoneEnabled: false,
  turnstileSiteKey: null,
  shopOrigin: "https://test-shop.lax.bid",
  artOrigin: "https://test-art.lax.bid",
  shopAdminOrigin: "https://test-shop-admin.lax.bid",
  bidOrigin: "https://test.lax.bid",
  accountOrigin: "https://test-account.lax.bid",
  emailFirst: false,
  requireEmailVerification: true,
};

function appWithSession(
  session: unknown,
  requirement: Awaited<
    ReturnType<NonNullable<HostedAuthPageMountOptions["readTwoFactorRequirement"]>>
  > = { required: false, sources: [] },
): Hono {
  const app = new Hono();
  mountHostedAuthPages(app, {
    ...capabilities,
    getSession: async () => session,
    readTwoFactorRequirement: async () => requirement,
  });
  return app;
}

const setupPath = "/two-factor/setup?client_id=lax-account-web";

describe("hosted two-factor setup page", () => {
  it("sends visitors without an issuer session to sign in for the same product", async () => {
    const response = await appWithSession(null).request(setupPath);
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/login?client_id=lax-account-web");
  });

  it("never offers re-enrolment when an authenticator is already set up", async () => {
    const response = await appWithSession({ user: { id: "u1", twoFactorEnabled: true } }).request(
      `${setupPath}&required_by=staff`,
    );
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/two-factor/manage?client_id=lax-account-web");
  });

  it("renders enrolment with customer copy for non-staff products", async () => {
    const response = await appWithSession({ user: { twoFactorEnabled: false } }).request(setupPath);
    const html = await response.text();
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(html).toContain("setup-enable-btn");
    expect(html).not.toContain("LAX Shop Admin and other staff tools");
  });

  it("keeps the staff explanation for shop-admin", async () => {
    const response = await appWithSession({ user: { twoFactorEnabled: false } }).request(
      "/two-factor/setup?client_id=lax-shop-admin",
    );
    expect(await response.text()).toContain("LAX Shop Admin and other staff tools");
  });
});

const passwordPath = "/two-factor/password?client_id=lax-shop-web&required_by=org";

describe("hosted set-a-password page (a policy asks for two-step and there is no password)", () => {
  const session = { user: { id: "u1", email: "collector@example.com", name: "Collector" } };

  it("sends visitors without an issuer session to sign in for the same product", async () => {
    const response = await appWithSession(null).request(passwordPath);
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/login?client_id=lax-shop-web");
  });

  it("says what is asked and offers the link, naming the address only in part", async () => {
    const response = await appWithSession(session).request(passwordPath);
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(html).toContain("Set a password to continue");
    expect(html).toContain(
      "Your organisation asks for two-step verification. Set a password (we&#39;ll email you a link), then add an authenticator app.",
    );
    expect(html).toContain("Email me a link");
    expect(html).toContain("c***@example.com");
    expect(html).toContain("/hosted-two-factor-password.js");
  });

  it("does not mention passkeys, which do not exist yet", async () => {
    const html = await (await appWithSession(session).request(passwordPath)).text();
    expect(html.toLowerCase()).not.toContain("passkey");
  });

  it("speaks for LAX when it is a staff requirement", async () => {
    const html = await (
      await appWithSession(session).request(
        "/two-factor/password?client_id=lax-shop-admin&required_by=staff",
      )
    ).text();
    expect(html).toContain("LAX asks staff for two-step verification.");
    expect(html).not.toContain("Your organisation asks");
  });

  it("is served with its script", async () => {
    const response = await appWithSession(session).request(passwordPath);
    expect(await response.text()).toContain("hosted-two-factor-password.js");
  });
});

const managePath = "/two-factor/manage?client_id=lax-account-web";

describe("hosted two-factor manage page", () => {
  it("offers turning it off when no policy requires it", async () => {
    const response = await appWithSession({ user: { id: "u1", twoFactorEnabled: true } }).request(
      managePath,
    );
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(html).toContain("manage-disable");
    expect(html).not.toContain("setup-enable-btn");
    expect(html).toContain('href="https://test-account.lax.bid/api/auth/login"');
  });

  it("explains the requirement and hides turn off while a policy applies", async () => {
    const response = await appWithSession(
      { user: { id: "u1", twoFactorEnabled: true } },
      { required: true, sources: [{ scope: "org", legalEntityId: "e1" }, { scope: "staff" }] },
    ).request(managePath);
    const html = await response.text();
    expect(html).toContain("Required by LAX staff policy and your organisation");
    expect(html).not.toContain("manage-disable");
  });

  it("sends accounts without an authenticator to setup", async () => {
    const response = await appWithSession({ user: { id: "u1", twoFactorEnabled: false } }).request(
      managePath,
    );
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/two-factor/setup?client_id=lax-account-web");
  });

  it("sends visitors without a session to sign in", async () => {
    const response = await appWithSession(null).request(managePath);
    expect(response.headers.get("location")).toBe("/login?client_id=lax-account-web");
  });
});

describe("two-step help page", () => {
  it("is reachable without a session, because the person cannot finish signing in", async () => {
    const response = await appWithSession(null).request(
      "/two-factor/help?client_id=lax-account-web",
    );
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(html).toContain("Contact support");
    expect(html).toContain('href="/two-factor?client_id=lax-account-web"');
  });
});

describe("account chooser for an explicit sign-in or sign-up visit", () => {
  const session = { user: { id: "u1", name: "Jane Doe", email: "jane.doe@example.test" } };
  const signIn = "/login?client_id=lax-shop-web";
  const signUp = "/sign-up?client_id=lax-shop-web";

  it("asks before signing in a browser that already holds an issuer session", async () => {
    const response = await appWithSession(session).request(signIn);
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(html).toContain("Continue as Jane Doe?");
    expect(html).not.toContain("jane.doe@example.test");
    expect(html).toContain('href="https://test-shop.lax.bid/login"');
    expect(html).toContain("Use a different account");
    expect(html).toContain('data-intent="sign-in"');
    expect(html).toContain('data-switch-href="/login?client_id=lax-shop-web"');
  });

  it("does the same on the sign-up page and returns to it after signing out", async () => {
    const html = await (await appWithSession(session).request(signUp)).text();
    expect(html).toContain('data-intent="sign-up"');
    expect(html).toContain('data-switch-href="/sign-up?client_id=lax-shop-web"');
  });

  it("shows the real form when nobody is signed in", async () => {
    const html = await (await appWithSession(null).request(signIn)).text();
    expect(html).not.toContain("account-chooser");
    expect(html).toContain("login-form");
  });

  it("leaves an authorize request that needs a sign-in on the real form", async () => {
    const authorize =
      "/login?response_type=code&client_id=lax-shop-web&redirect_uri=https://test-shop.lax.bid/auth/callback&scope=openid&state=abc&nonce=n&code_challenge=c&code_challenge_method=S256&prompt=login";
    const html = await (await appWithSession(session).request(authorize)).text();
    expect(html).not.toContain("account-chooser");
    expect(html).toContain("login-form");
  });

  it("leaves a sign-in that Better Auth already started on the real form", async () => {
    const response = await appWithSession(session).request(signIn, {
      headers: { cookie: "oidc_login_prompt=abc" },
    });
    expect(await response.text()).not.toContain("account-chooser");
  });

  it("falls back to the real form when the session has no address to show", async () => {
    const html = await (await appWithSession({ user: { id: "u1" } }).request(signIn)).text();
    expect(html).not.toContain("account-chooser");
  });

  it("falls back to the real form when the session cannot be read", async () => {
    const app = new Hono();
    mountHostedAuthPages(app, {
      ...capabilities,
      getSession: async () => {
        throw new Error("down");
      },
    });
    expect(await (await app.request(signIn)).text()).not.toContain("account-chooser");
  });
});

const reauthQuery =
  "response_type=code&client_id=lax-account-web&redirect_uri=https://test-account.lax.bid/api/auth/callback&scope=openid&state=s&nonce=n&code_challenge=c&code_challenge_method=S256&prompt=login&max_age=300";

describe("hosted Confirm it's you page (LAX Account asked for a fresh sign-in)", () => {
  const session = { user: { id: "u1", email: "collector@lax.bid", name: "Collector" } };
  const withPasskeys = { ...capabilities, passkeysEnabled: true };

  function appFor(
    options: {
      session?: unknown;
      methods?: Awaited<ReturnType<NonNullable<HostedAuthPageMountOptions["readConfirmMethods"]>>>;
      readFails?: boolean;
      capabilities?: typeof capabilities & { passkeysEnabled?: boolean };
    } = {},
  ) {
    const app = new Hono();
    const readConfirmMethods = vi.fn(async () => {
      if (options.readFails) throw new Error("down");
      return options.methods ?? { password: true, passkey: true, providers: [], staff: false };
    });
    mountHostedAuthPages(app, {
      ...(options.capabilities ?? withPasskeys),
      getSession: async () => (options.session === undefined ? session : options.session),
      readConfirmMethods,
    });
    return { app, readConfirmMethods };
  }

  it("shows the signed-in person's own email and the methods their account has", async () => {
    const { app, readConfirmMethods } = appFor();
    const response = await app.request(`/login?${reauthQuery}`);
    const html = await response.text();
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(html).toContain("confirm-root");
    expect(html).toContain('data-email="collector@lax.bid"');
    expect(html).toContain("Use your passkey");
    // Only the signed-in person's own methods are read: the subject comes from the session.
    expect(readConfirmMethods).toHaveBeenCalledWith("u1");
  });

  it("is not used for a product's ordinary sign-in, even with a session", async () => {
    const { app, readConfirmMethods } = appFor();
    const html = await (
      await app.request(
        `/login?${reauthQuery.replace("lax-account-web", "lax-shop-web").replace("https://test-account.lax.bid/api/auth/callback", "https://test-shop.lax.bid/auth/callback")}`,
      )
    ).text();
    expect(html).not.toContain("confirm-root");
    expect(readConfirmMethods).not.toHaveBeenCalled();
  });

  it("shows the ordinary sign-in when the browser has no session", async () => {
    const { app } = appFor({ session: null });
    expect(await (await app.request(`/login?${reauthQuery}`)).text()).not.toContain("confirm-root");
  });

  it("shows the ordinary sign-in when the account has nothing to confirm with", async () => {
    const { app } = appFor({
      methods: { password: false, passkey: false, providers: [], staff: false },
    });
    expect(await (await app.request(`/login?${reauthQuery}`)).text()).not.toContain("confirm-root");
  });

  it("shows the ordinary sign-in rather than failing when the methods cannot be read", async () => {
    const { app } = appFor({ readFails: true });
    const response = await app.request(`/login?${reauthQuery}`);
    expect(response.status).toBe(200);
    expect(await response.text()).not.toContain("confirm-root");
  });

  it("fixes the email and says why, with no passkey offered, while passkeys are switched off", async () => {
    const { app, readConfirmMethods } = appFor({
      capabilities: { ...capabilities, passkeysEnabled: false },
    });
    const response = await app.request(`/login?${reauthQuery}&reauth_reason=sign_out_devices`);
    const html = await response.text();
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(html).toContain("confirm-root");
    expect(html).toContain('data-email="collector@lax.bid"');
    expect(html).toContain("<h1>Confirm it&#39;s you</h1>");
    expect(html).toContain("Before you sign out another device, we need you to sign in again.");
    expect(html).not.toContain("Use your passkey");
    expect(html).not.toContain("Create account");
    expect(readConfirmMethods).toHaveBeenCalledWith("u1");
  });

  it("titles the ordinary form as a re-check, with the reason and no sign-up, without a session", async () => {
    const { app } = appFor({
      session: null,
      capabilities: { ...capabilities, passkeysEnabled: false },
    });
    const html = await (
      await app.request(`/login?${reauthQuery}&reauth_reason=sign_out_devices`)
    ).text();
    expect(html).toContain('id="login-root"');
    expect(html).toContain("<h1>Confirm it&#39;s you</h1>");
    expect(html).toContain("Before you sign out another device, we need you to sign in again.");
    expect(html).not.toContain("Create account");
    expect(html).not.toContain("Sign in to LAX Account</h1>");
  });
});

describe("/sign-in", () => {
  it("redirects permanently to /login and keeps the query string", async () => {
    const response = await appWithSession(null).request(
      "/sign-in?client_id=lax-shop-web&state=a%20b",
    );
    expect(response.status).toBe(301);
    expect(response.headers.get("location")).toBe("/login?client_id=lax-shop-web&state=a%20b");
  });

  it("redirects to a path on the same origin only, whatever the query holds", async () => {
    const response = await appWithSession(null).request(
      "https://evil.example/sign-in?redirect=https://evil.example&next=//evil.example",
    );
    const location = response.headers.get("location") ?? "";
    expect(location.startsWith("/login")).toBe(true);
    expect(new URL(location, "https://auth.lax.bid").origin).toBe("https://auth.lax.bid");
  });

  it("answers a bare /sign-in with a bare /login", async () => {
    const response = await appWithSession(null).request("/sign-in");
    expect(response.status).toBe(301);
    expect(response.headers.get("location")).toBe("/login");
  });
});
