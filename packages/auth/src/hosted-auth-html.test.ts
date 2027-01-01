import { describe, expect, it } from "vitest";
import { buildHostedErrorHtml } from "./hosted-auth/error-page.js";
import { HOSTED_AUTH_RUNTIME_SCRIPT } from "./hosted-auth/runtime.js";
import { HOSTED_AUTH_STYLES } from "./hosted-auth/styles.js";
import { hostedAuthViewFromSearch } from "./hosted-auth/view.js";
import {
  buildHostedAccountChooserHtml,
  buildHostedForgotPasswordHtml,
  buildHostedLoginHtml,
  buildHostedMagicLinkHtml,
  buildHostedResendVerificationHtml,
  buildHostedResetPasswordHtml,
  buildHostedSignUpHtml,
  buildHostedTwoFactorHelpHtml,
  buildHostedTwoFactorHtml,
  buildHostedTwoFactorSetupHtml,
  buildHostedVerifyEmailHtml,
  buildOidcConsentHtml,
  parseTwoFactorSetupRequiredBy,
} from "./index.js";

/** The visible text of rendered markup, for copy split across elements. */
const textOf = (html: string) => html.replace(/<[^>]+>/g, "");

const bidAuthorize =
  "response_type=code&client_id=lax-bid-web&redirect_uri=http%3A%2F%2Flocalhost%3A3000%2Fapi%2Fauth%2Fcallback%2Flax-bid-web&state=s&code_challenge=c&code_challenge_method=S256";
const shopSearch =
  "response_type=code&client_id=lax-shop-web&redirect_uri=http://localhost:3010/auth/callback&scope=openid&state=abc&nonce=def&code_challenge=challenge&code_challenge_method=S256";

const shopAdminSearch =
  "response_type=code&client_id=lax-shop-admin&redirect_uri=http://localhost:3030/api/auth/callback&scope=openid&state=abc&nonce=def&code_challenge=challenge&code_challenge_method=S256";

const shopCapabilities = {
  googleEnabled: true,
  appleEnabled: false,
  phoneEnabled: true,
  turnstileSiteKey: "site-key",
  shopOrigin: "http://localhost:3020",
  artOrigin: "http://localhost:3050",
  shopAdminOrigin: "http://localhost:3030",
  bidOrigin: "http://localhost:3000",
  emailFirst: true,
  requireEmailVerification: true,
};

describe("issuer-hosted credential HTML", () => {
  it.each([
    ["login", buildHostedLoginHtml()],
    ["sign-up", buildHostedSignUpHtml()],
    ["forgot-password", buildHostedForgotPasswordHtml()],
    ["reset-password", buildHostedResetPasswordHtml()],
    ["verify-email", buildHostedVerifyEmailHtml()],
    ["resend-verification", buildHostedResendVerificationHtml()],
    ["two-factor", buildHostedTwoFactorHtml()],
    ["two-factor-setup", buildHostedTwoFactorSetupHtml()],
    ["magic-link", buildHostedMagicLinkHtml()],
  ])("renders shared hosted shell styling for %s", (_label, html) => {
    expect(html).toContain('class="brand"');
    expect(html).toContain('class="panel"');
    expect(html).toContain('href="/hosted-auth.css');
    expect(html).toContain('<html lang="en-GB">');
    expect(html).not.toContain("fonts.googleapis.com");
    expect(html).toContain("/hosted-auth/lockups/lax-account.svg");
    expect(html).toContain("/hosted-auth/lockups/lax-account-dark.svg");
    expect(html).toContain('alt="lax account"');
    expect(html).toContain("/hosted-auth/fonts/montserrat-latin-wght-normal.woff2");
    expect(html).toContain('class="skip-link" href="#main-content">Skip to content</a>');
    expect(html).toContain('<main id="main-content" tabindex="-1"');
    expect(html).toContain("/hosted-auth-runtime.js");
    expect(html).toContain("Enable JavaScript to continue signing in.");
    expect(html).not.toContain("callbackURL");
    expect(html).not.toContain("challenges.cloudflare.com");
  });

  it.each([
    ["login", buildHostedLoginHtml()],
    ["sign-up", buildHostedSignUpHtml()],
    ["forgot-password", buildHostedForgotPasswordHtml()],
    ["reset-password", buildHostedResetPasswordHtml()],
    ["resend-verification", buildHostedResendVerificationHtml()],
    ["two-factor", buildHostedTwoFactorHtml()],
    ["two-factor-setup", buildHostedTwoFactorSetupHtml()],
    ["magic-link", buildHostedMagicLinkHtml()],
  ])("uses floating-label primitives and scoped buttons on %s", (_label, html) => {
    expect(html).toContain("field-control");
    expect(html).toContain("btn btn-primary");
  });

  describe("reset-password page", () => {
    it("keeps the status region and the new-link route outside the form so a dead link still shows them", () => {
      const html = buildHostedResetPasswordHtml(hostedAuthViewFromSearch(shopSearch));
      const form = /<form id="reset-form"[\s\S]*?<\/form>/.exec(html)?.[0] ?? "";
      expect(form).not.toContain('id="error"');
      expect(html.indexOf('id="error"')).toBeGreaterThan(html.indexOf("</form>"));
      expect(html).toMatch(/id="reset-new-link"[^>]*hidden/);
      expect(html).toContain("Request a new link");
    });

    it("sends the new-link route to forgot-password with the client and return parameters", () => {
      const html = buildHostedResetPasswordHtml(hostedAuthViewFromSearch(shopSearch));
      const href = /id="reset-new-link"[\s\S]*?href="([^"]+)"/.exec(html)?.[1] ?? "";
      const url = new URL(href.replaceAll("&amp;", "&"), "https://auth.test");
      expect(url.pathname).toBe("/forgot-password");
      expect(url.searchParams.get("client_id")).toBe("lax-shop-web");
      expect(url.searchParams.get("state")).toBe("abc");
    });

    it("falls back to the bare forgot-password page without a client", () => {
      expect(buildHostedResetPasswordHtml()).toContain('href="/forgot-password"');
    });
  });

  describe("two-step lost-access route", () => {
    it("links the challenge page to the help page, keeping the sign-in parameters", () => {
      const html = buildHostedTwoFactorHtml(hostedAuthViewFromSearch(shopSearch));
      const href = /href="([^"]+)">Can't use your authenticator app\?/.exec(html)?.[1] ?? "";
      const url = new URL(href.replaceAll("&amp;", "&"), "https://auth.test");
      expect(url.pathname).toBe("/two-factor/help");
      expect(url.searchParams.get("client_id")).toBe("lax-shop-web");
      expect(url.searchParams.get("state")).toBe("abc");
    });

    it("explains that support resets two-step after checking identity, with the contact page of the product the person came from", () => {
      const html = buildHostedTwoFactorHelpHtml(hostedAuthViewFromSearch(shopSearch));
      expect(html).toContain("lax support can reset two-step verification for you");
      expect(html).toContain("check it's really you");
      expect(html).toContain('id="two-factor-help-contact" href="http://localhost:3020/contact">');
      expect(html).toContain('alt="lax account"');
      expect(html).toContain("/two-factor?client_id=lax-shop-web");
    });
  });

  describe("account chooser page", () => {
    const input = {
      intent: "sign-in" as const,
      name: "Jane Doe",
      email: "jane.doe@example.test",
      continueUrl: "https://shop.example.test/login",
      switchUrl: "/login?client_id=lax-shop-web",
    };

    it("names the signed-in account with a masked address and offers both choices", () => {
      const html = buildHostedAccountChooserHtml(input);
      expect(html).toContain("Continue as Jane Doe?");
      expect(html).toContain("This device is signed in to j***@example.test.");
      expect(html).not.toContain("jane.doe@example.test");
      expect(html).toMatch(
        /<a class="btn btn-primary" id="chooser-continue" href="https:\/\/shop.example.test\/login">Continue<\/a>/,
      );
      expect(html).toContain("Use a different account");
      expect(html).toContain('src="/hosted-account-chooser.js');
    });

    it("keeps the shared hosted shell: lax account lockup and status region", () => {
      const html = buildHostedAccountChooserHtml(input);
      expect(html).toContain('alt="lax account"');
      expect(html).toContain('id="error"');
    });

    it("escapes a name that carries markup", () => {
      const html = buildHostedAccountChooserHtml({ ...input, name: '<img src=x onerror="a">' });
      expect(html).not.toContain("<img src=x");
      expect(html).toContain("&lt;img src=x");
    });

    it("falls back to the product name when the account has no name", () => {
      expect(buildHostedAccountChooserHtml({ ...input, name: "  " })).toContain(
        "Continue as lax account?",
      );
    });
  });

  it("explains who requires two-step verification on forced setup", () => {
    const view = hostedAuthViewFromSearch(shopSearch);
    expect(buildHostedTwoFactorSetupHtml(view, "staff")).toContain(
      "lax requires two-step verification for staff accounts.",
    );
    expect(buildHostedTwoFactorSetupHtml(view, "org")).toContain(
      "Your organisation requires two-step verification.",
    );
    expect(parseTwoFactorSetupRequiredBy("admin")).toBeNull();
  });

  it("accepts a pasted code with a space and keeps the setup password optional", () => {
    const challenge = buildHostedTwoFactorHtml();
    const setup = buildHostedTwoFactorSetupHtml();
    for (const html of [challenge, setup]) {
      expect(html).toMatch(/maxlength="12"/);
      expect(html).toContain('pattern="[0-9]{6}"');
    }
    const password = /<input[^>]*id="setup-password"[^>]*>/.exec(setup)?.[0] ?? "";
    expect(password).not.toContain("required");
  });

  it("stops phones capitalising or correcting a backup code", () => {
    const backup = /<input[^>]*id="backup-code"[^>]*>/.exec(buildHostedTwoFactorHtml())?.[0] ?? "";
    expect(backup).toContain('autocapitalize="off"');
    expect(backup).toContain('autocorrect="off"');
    expect(backup).toContain('spellcheck="false"');
  });

  it("lets script move focus to the page-level error", () => {
    expect(buildHostedTwoFactorHtml()).toMatch(/<p id="error"[^>]*tabindex="-1"/);
  });

  it("only tells accounts without a password to leave it blank when no policy requires 2FA", () => {
    const view = hostedAuthViewFromSearch(shopSearch);
    expect(buildHostedTwoFactorSetupHtml(view, null)).toContain("leave it blank");
    const required = buildHostedTwoFactorSetupHtml(view, "staff");
    expect(required).not.toContain("leave it blank");
    expect(required).toContain("add a password first");
  });

  it("styles OIDC consent through the shared hosted shell", () => {
    const html = buildOidcConsentHtml({
      clientName: "LAX Shop Web",
      scopes: ["openid", "profile"],
      code: "opaque-consent-code",
    });
    expect(html).toContain('class="panel"');
    expect(html).toContain("Authorise LAX Shop Web");
    expect(html).toContain('value="opaque-consent-code"');
    expect(html).toContain('class="actions"');
    expect(html).toContain("btn btn-primary");
    expect(html).toContain("btn btn-secondary");
    expect(html).toContain('<script src="/oidc-consent.js');
    expect(textOf(html)).toContain("to continue to lax shop");
  });

  it("uses the shared hosted tokens for CTA and page shell", () => {
    expect(HOSTED_AUTH_STYLES).toContain("--color-cta-bg: #0f766e");
    expect(HOSTED_AUTH_STYLES).toContain("--color-cta-bg: #14b8a6");
    expect(HOSTED_AUTH_STYLES).toContain("--color-page-bg: #ffffff");
    expect(HOSTED_AUTH_STYLES).toContain("--auth-column: 28rem");
    expect(HOSTED_AUTH_STYLES).toContain("Montserrat");
    expect(HOSTED_AUTH_STYLES).toContain("--control-min: 2.75rem");
  });

  it("widens the panel gutters at 768px, where every lax page's gutters step up", () => {
    const gutterRule =
      /@media \(min-width: (\S+)\) \{\s*\.auth-header,\s*\.auth-main,\s*\.auth-footer \{\s*padding-left: 2\.5rem/;
    expect(HOSTED_AUTH_STYLES.match(gutterRule)?.[1]).toBe("48rem");
  });

  it("wears the lax account lockup and names the Shop as the destination for lax-shop-web", () => {
    const view = hostedAuthViewFromSearch(shopSearch, shopCapabilities);
    const html = buildHostedLoginHtml(view);
    expect(html).toContain("/hosted-auth/lockups/lax-account.svg");
    expect(html).toContain("<h1>Sign in to lax account</h1>");
    expect(html).toContain(
      '<p class="destination">to buy at <span data-product="shop">lax shop</span></p>',
    );
    expect(textOf(html)).toContain("One account for all of lax");
    expect(html).toContain("Continue with Google");
    expect(html).toContain('class="btn-mark"');
    expect(html).toContain('class="btn-label"');
    expect(html).not.toContain("Continue with Apple");
    expect(html).not.toMatch(/style=/);
    expect(html).toContain('data-email-first="true"');
    expect(html).toContain('data-login-step="email"');
    expect(html).toContain('data-login-step="credentials"');
    expect(html).toContain('data-login-step="magic-link-sent"');
    expect(html).toContain("Forgot password?");
    expect(html).toContain("Email me a sign-in link instead");
    expect(html).not.toContain("Sign in with phone number");
    expect(html).toContain('href="/forgot-password?client_id=lax-shop-web"');
    expect(html).not.toMatch(/href="\/[^"]*code_challenge/);
    expect(html).not.toMatch(/href="\/[^"]*state=/);
    expect(html).toContain("data-password-toggle");
    expect(html).toContain("btn-reveal");
    expect(html).toContain("Email address");
    expect(html).not.toContain("lax-bid.svg");
    expect(html).toContain("turnstile-host");
    expect(html).not.toContain("challenges.cloudflare.com");
    expect(view.config.authorizeResumePath).toContain("code_challenge=");
    expect(view.config.loginPath).toBe("/login?client_id=lax-shop-web");
  });

  it("renders social sign-up actions when providers are enabled", () => {
    const view = hostedAuthViewFromSearch(shopSearch, shopCapabilities);
    const html = buildHostedSignUpHtml(view);
    expect(html).toContain("Continue with Google");
    expect(html).toContain('data-social-provider="google"');
    expect(html).not.toMatch(/style=/);
  });

  it("tells the sign-up script whose Terms and Privacy notice the page links", () => {
    expect(buildHostedSignUpHtml(hostedAuthViewFromSearch(shopSearch, shopCapabilities))).toContain(
      'id="signup-root" class="auth-stack" data-legal-product="shop"',
    );
    expect(buildHostedSignUpHtml()).toContain('data-legal-product="account"');
  });

  it("keeps the combined email/password mode behind issuer configuration", () => {
    const view = hostedAuthViewFromSearch(shopSearch, { ...shopCapabilities, emailFirst: false });
    const html = buildHostedLoginHtml(view);
    expect(html).toContain('data-email-first="false"');
    expect(html).not.toContain('data-login-step="email"');
    expect(html).toContain("Email address");
    expect(html).toContain("Password");
  });

  it("keeps generic errors and validated continuation in the shared runtime", () => {
    expect(HOSTED_AUTH_RUNTIME_SCRIPT).toContain("Invalid email or password.");
    expect(HOSTED_AUTH_RUNTIME_SCRIPT).toContain("Unable to create your account. Try again later.");
    expect(HOSTED_AUTH_RUNTIME_SCRIPT).toContain("allowedRedirectOrigins");
    expect(HOSTED_AUTH_RUNTIME_SCRIPT).toContain("authorizeResumePath");
    expect(HOSTED_AUTH_RUNTIME_SCRIPT).toContain("restartUrl");
    expect(HOSTED_AUTH_RUNTIME_SCRIPT).not.toContain('params.get("callbackURL")');
  });

  it("does not echo issuer error messages from password sign-in", async () => {
    const { HOSTED_LOGIN_SCRIPT } = await import("./hosted-auth/pages/login.js");
    expect(HOSTED_LOGIN_SCRIPT).toContain("GENERIC_SIGN_IN");
    expect(HOSTED_LOGIN_SCRIPT).toContain("productHintLoginUrl");
    expect(HOSTED_LOGIN_SCRIPT).not.toContain("payload?.message");
    expect(HOSTED_LOGIN_SCRIPT).not.toContain("data?.message");
    expect(HOSTED_LOGIN_SCRIPT).not.toContain("authorizeResumePath");
  });

  it("uses the same check-email copy for successful and existing-account sign-up", async () => {
    const { HOSTED_SIGN_UP_SCRIPT } = await import("./hosted-auth/pages/sign-up.js");
    expect(HOSTED_SIGN_UP_SCRIPT).toContain("REGISTER_CHECK_EMAIL");
    expect(HOSTED_SIGN_UP_SCRIPT).toContain("requireEmailVerification");
    expect(HOSTED_SIGN_UP_SCRIPT).not.toContain("USER_ALREADY_EXISTS");
    expect(HOSTED_SIGN_UP_SCRIPT).not.toContain("data?.message");
    expect(HOSTED_AUTH_RUNTIME_SCRIPT).toContain("Check your email to continue.");
  });

  it("escapes untrusted values at the primitive boundary", () => {
    const html = buildOidcConsentHtml({
      clientName: "<img src=x onerror=alert(1)>",
      scopes: ["<script>"],
      code: '"><img src=x>',
    });
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img");
  });
});

describe("one-account message", () => {
  it("carries lax account's promise and product marks on sign-in and sign-up", () => {
    const view = hostedAuthViewFromSearch(shopSearch, shopCapabilities);
    for (const html of [buildHostedLoginHtml(view), buildHostedSignUpHtml(view)]) {
      expect(textOf(html)).toContain("One account for all of lax");
      expect(textOf(html)).toContain(
        "Sign in once to manage your details, security and works across lax bid, lax shop and lax art.",
      );
      expect(html).toContain('<ul class="product-marks" aria-hidden="true">');
      for (const file of ["lax-bid-compact", "lax-shop", "lax-art"]) {
        expect(html).toContain(`/hosted-auth/lockups/${file}.svg`);
        expect(html).toContain(`/hosted-auth/lockups/${file}-dark.svg`);
      }
    }
  });

  it("is left out of staff sign-in and of every other page", () => {
    const staff = buildHostedLoginHtml(hostedAuthViewFromSearch(shopAdminSearch, shopCapabilities));
    expect(staff).not.toContain("One account for all of lax");
    expect(buildHostedForgotPasswordHtml()).not.toContain("One account for all of lax");
  });
});

describe("split frame", () => {
  const view = hostedAuthViewFromSearch(shopSearch, shopCapabilities);

  it.each([
    ["sign-in", buildHostedLoginHtml(view)],
    ["sign-up", buildHostedSignUpHtml(view)],
    ["forgot-password", buildHostedForgotPasswordHtml(view)],
    ["reset-password", buildHostedResetPasswordHtml(view)],
    ["verify-email", buildHostedVerifyEmailHtml(view)],
    ["two-factor", buildHostedTwoFactorHtml(view)],
    ["two-factor-help", buildHostedTwoFactorHelpHtml(view)],
    ["error", buildHostedErrorHtml(404, view)],
  ])("gives %s the panel, painting, theme toggle and footer", (_label, html) => {
    expect(html).toContain('<div class="auth-split">');
    expect(html).toContain('<div class="auth-art" aria-hidden="true"></div>');
    expect(html).toMatch(
      /<button type="button" class="theme-toggle" data-theme-toggle[^>]*hidden>/,
    );
    expect(html).toMatch(/<script src="\/hosted-theme\.js\?v=[^"]+"><\/script>\n<\/head>/);
    expect(textOf(html)).toContain(
      "lax account is provided by London Auction Xchange LTD and London Art Exchange Ltd.",
    );
    expect(html).toContain('<a href="http://localhost:3000/privacy">Privacy notice</a>');
    expect(html).toContain('<a href="http://localhost:3000/faq">Help</a>');
  });

  it("keeps the footer to the legal line where product origins are unknown", () => {
    const html = buildOidcConsentHtml({ clientName: "LAX Shop Web", scopes: [], code: "x" });
    expect(textOf(html)).toContain("lax account is provided by");
    expect(html).not.toContain('aria-label="Legal and help"');
  });

  it("does not promise a destination on an error page", () => {
    expect(textOf(buildHostedErrorHtml(500, view))).not.toContain("to continue to");
  });

  it("puts the painting in the stylesheet, only from 64rem, so phones never fetch it", () => {
    const wide = HOSTED_AUTH_STYLES.slice(HOSTED_AUTH_STYLES.indexOf("@media (min-width: 64rem)"));
    expect(wide).toContain('url("/hosted-auth/images/signin-gallery.webp?v=');
    expect(HOSTED_AUTH_STYLES.indexOf("signin-gallery.webp")).toBe(
      HOSTED_AUTH_STYLES.lastIndexOf("signin-gallery.webp"),
    );
  });

  it("fills a viewport-high sticky column with the painting, so the form never re-crops it", () => {
    const wide = HOSTED_AUTH_STYLES.slice(HOSTED_AUTH_STYLES.indexOf("@media (min-width: 64rem)"));
    const column = wide.match(/\.auth-art \{([^}]*)\}/)?.[1] ?? "";
    expect(column).toContain("position: sticky;");
    expect(column).toContain("top: 0;");
    expect(column).toContain("align-self: flex-start;");
    expect(column).toContain("height: 100vh;");
    expect(column).toContain("height: 100dvh;");
    expect(column).toContain("/ cover no-repeat;");
    expect(column).toContain("58% 40%");
    expect(column).not.toContain("min-height");
    expect(HOSTED_AUTH_STYLES).not.toContain("art-wall");
    expect(HOSTED_AUTH_STYLES).not.toContain("art-shadow");
  });
});

describe("hosted fields", () => {
  const signUp = buildHostedSignUpHtml(hostedAuthViewFromSearch(shopSearch, shopCapabilities));

  it("labels each field above its box and ties errors to it", () => {
    expect(signUp).toMatch(
      /<label class="field-label" for="email">Email address<\/label>\s*<div class="field-control">\s*<input id="email"[^>]*aria-describedby="email-error"/,
    );
    expect(signUp).not.toContain('placeholder=" "');
  });

  it("states the password rules up front, from the issuer's policy", () => {
    expect(signUp).toContain(
      '<p id="password-hint" class="field-hint">Use at least 12 characters. Passwords found in known data breaches can&#39;t be used.</p>',
    );
    expect(signUp).toMatch(
      /<input id="password"[^>]*aria-describedby="password-error password-hint"/,
    );
    expect(signUp).toContain('minlength="12"');
    expect(buildHostedResetPasswordHtml()).toContain('id="password-hint"');
  });

  it("makes Show password a toggle button with one name and a pressed state", () => {
    expect(signUp).toMatch(
      /<button type="button" class="btn-reveal" data-password-toggle="password" aria-label="Show password" aria-pressed="false">/,
    );
    expect(HOSTED_AUTH_RUNTIME_SCRIPT).toContain("aria-pressed");
    expect(HOSTED_AUTH_RUNTIME_SCRIPT).not.toContain("Hide password");
  });

  it("writes the divider in sentence case with lines that clear 3:1", () => {
    expect(signUp).toContain('<p class="auth-divider"><span>or</span></p>');
    expect(HOSTED_AUTH_STYLES).not.toMatch(/\.auth-divider \{[^}]*text-transform: uppercase/);
    expect(HOSTED_AUTH_STYLES).toMatch(
      /\.auth-divider::after \{[^}]*border-top: 1px solid var\(--color-input-border\)/,
    );
  });
});

describe("sign-up agreement and links", () => {
  it.each([
    ["client_id=lax-shop-web", "http://localhost:3020/terms", "http://localhost:3020/privacy"],
    [
      "client_id=lax-art-web",
      "http://localhost:3050/legal/terms",
      "http://localhost:3050/legal/privacy",
    ],
    ["client_id=lax-bid-web", "http://localhost:3000/terms", "http://localhost:3000/privacy"],
    ["", "http://localhost:3000/terms", "http://localhost:3000/privacy"],
  ])("links the Terms and Privacy notice of the company behind %s", (search, terms, privacy) => {
    const html = buildHostedSignUpHtml(hostedAuthViewFromSearch(search, shopCapabilities));
    expect(textOf(html)).toContain(
      "By creating a lax account you agree to the Terms and Privacy notice.",
    );
    expect(html).toContain(`<a class="text-link" href="${terms}">Terms</a>`);
    expect(html).toContain(`<a class="text-link" href="${privacy}">Privacy notice</a>`);
  });

  it("names the account in the title and says what it is for", () => {
    const shop = buildHostedSignUpHtml(hostedAuthViewFromSearch(shopSearch, shopCapabilities));
    expect(shop).toContain("<h1>Create your lax account</h1>");
    expect(textOf(shop)).toContain("to buy at lax shop");
    const alone = buildHostedSignUpHtml();
    expect(alone).toContain("<h1>Create your lax account</h1>");
    expect(alone).not.toContain('class="destination"');
  });

  it("words selling as sending work to lax bid specialists", () => {
    const sell = buildHostedSignUpHtml(
      hostedAuthViewFromSearch(`${bidAuthorize}&hosted_context=sell`, shopCapabilities),
    );
    expect(textOf(sell)).toContain("to send your work to lax bid specialists");
    const bid = buildHostedSignUpHtml(hostedAuthViewFromSearch(bidAuthorize, shopCapabilities));
    expect(textOf(bid)).toContain("to bid at lax bid");
    expect(textOf(bid)).not.toContain("send your work");
  });

  it.each([
    [
      "an unregistered return address",
      "client_id=lax-bid-web&hosted_context=sell&redirect_uri=https://evil.test/cb",
    ],
    ["no authorize request", "client_id=lax-bid-web&hosted_context=sell"],
    ["another product", `${shopSearch}&hosted_context=sell`],
    ["free text", `${bidAuthorize}&hosted_context=send+it+to+me`],
  ])("keeps the sell line off for %s", (_name, search) => {
    for (const build of [buildHostedSignUpHtml, buildHostedLoginHtml]) {
      expect(textOf(build(hostedAuthViewFromSearch(search, shopCapabilities)))).not.toContain(
        "send your work",
      );
    }
  });

  it("offers Sign in with the verb as the link, mirroring sign-in's Create account", () => {
    const html = buildHostedSignUpHtml(hostedAuthViewFromSearch(shopSearch, shopCapabilities));
    expect(html).toContain(
      'Already have a lax account? <a class="text-link" href="/login?client_id=lax-shop-web">Sign in</a>',
    );
  });
});

describe("one-account product names", () => {
  it("sets each product in the note in plain text, marked only by its product", () => {
    const html = buildHostedLoginHtml(hostedAuthViewFromSearch(shopSearch, shopCapabilities));
    expect(html).toContain('<span data-product="bid">lax bid</span>');
    expect(html).toContain('<span data-product="shop">lax shop</span>');
    expect(html).toContain('<span data-product="art">lax art</span>');
    expect(html).not.toContain("product-name");
  });
});

describe("hosted colour rule", () => {
  it("never uses Bid's navy for links or focus rings", () => {
    // Product names are plain text, so Bid's navy and Shop's aubergine appear nowhere in the styles.
    expect(HOSTED_AUTH_STYLES).not.toMatch(/#091f5b|#a5b7e9|#202759|midnight|#5a2a5c|#d6a8d4/i);
    expect(HOSTED_AUTH_STYLES).not.toMatch(/--color-product-|\.product-name/);
    expect(HOSTED_AUTH_STYLES).toContain("--color-ring: #181a1a");
    expect(HOSTED_AUTH_STYLES).toContain("--color-ring: #ededeb");
    expect(HOSTED_AUTH_STYLES).toContain("--color-link: #191919");
    // Text, muted text and status colours are the lax system's, as on lax account (TCM-4, TCM-5).
    expect(HOSTED_AUTH_STYLES).toContain("--color-on-surface: #181a1a");
    expect(HOSTED_AUTH_STYLES).toContain("--color-on-surface: #ededeb");
    expect(HOSTED_AUTH_STYLES).toContain("--color-on-surface-variant: #5b5e5e");
    expect(HOSTED_AUTH_STYLES).toContain("--color-on-surface-variant: #a4a7a7");
    expect(HOSTED_AUTH_STYLES).toContain("--color-error: #b42318");
    expect(HOSTED_AUTH_STYLES).toContain("--color-error: #f6a49c");
    expect(HOSTED_AUTH_STYLES).not.toMatch(/#ffb4ab|#56d364|#b3261e|#1a7f37/i);
  });

  it("looks the same for Bid except for the destination line", () => {
    const bid = buildHostedLoginHtml(
      hostedAuthViewFromSearch("client_id=lax-bid-web", shopCapabilities),
    );
    expect(bid).toContain("/hosted-auth/lockups/lax-account.svg");
    expect(textOf(bid)).toContain("to bid at lax bid");
    expect(bid).not.toContain("lax-bid.svg");
    expect(bid).not.toContain("theme-bid");
  });
});

describe("Shop admin hosted login", () => {
  it("renders staff-only login chrome with logo and tagline", () => {
    const view = hostedAuthViewFromSearch(shopAdminSearch, shopCapabilities);
    const html = buildHostedLoginHtml(view);
    expect(html).toContain("/hosted-auth/lockups/lax-account.svg");
    expect(html).toContain("brand-tagline");
    expect(html).toContain("Shop admin");
    expect(html).toContain("Staff sign-in for lax shop admin.");
    expect(html).not.toContain("to continue to");
    expect(html).toContain("staff-access-note");
    expect(html).not.toContain("Continue with Google");
    expect(html).not.toContain("Email me a sign-in link instead");
    expect(html).not.toContain("Sign in with phone number");
    expect(html).not.toContain("Don't have a lax account?");
    expect(html).toContain("<title>Sign in to lax account</title>");
  });
});

describe("create-account naming (CSW-111)", () => {
  it("names the action 'Create account' on sign-in and on its own button", () => {
    const login = buildHostedLoginHtml(hostedAuthViewFromSearch(shopSearch, shopCapabilities));
    expect(login).toMatch(/Don&#39;t have a lax account\? <a [^>]*>Create account<\/a>/);
    expect(login).not.toContain(">Sign up<");
    const signUp = buildHostedSignUpHtml(hostedAuthViewFromSearch(shopSearch, shopCapabilities));
    expect(signUp).toMatch(
      /<button [^>]*data-loading-label="Creating account…"[^>]*>Create account<\/button>/,
    );
    expect(signUp).not.toContain("Create lax account");
  });
});

describe("hosted sign-in reason notice", () => {
  const authorize =
    "response_type=code&client_id=lax-bid-web&redirect_uri=http%3A%2F%2Flocalhost%3A3000%2Fapi%2Fauth%2Fcallback%2Flax-bid-web&state=s&nonce=n&code_challenge=c&code_challenge_method=S256";

  it("says the session timed out, once, above the form", () => {
    const html = buildHostedLoginHtml(
      hostedAuthViewFromSearch(`${authorize}&sign_in_reason=session_expired`),
    );
    expect(html.match(/class="notice" role="status"/g)).toHaveLength(1);
    expect(html).toContain("Your session timed out.");
    expect(html).toContain("Sign in again to continue.");
    expect(html.indexOf("Your session timed out.")).toBeLessThan(html.indexOf('id="login-form"'));
  });

  it("shows nothing without a reason, or for an unknown one, and never echoes it", () => {
    for (const search of [authorize, `${authorize}&sign_in_reason=zzz-unlisted`]) {
      const html = buildHostedLoginHtml(hostedAuthViewFromSearch(search));
      expect(html).not.toContain('class="notice"');
      expect(html).not.toContain("zzz-unlisted");
    }
  });
});
