import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const betterAuthRoot = resolve(dirname(require.resolve("better-auth")), "..");

async function sha256(path: string): Promise<string> {
  return createHash("sha256")
    .update(await readFile(path))
    .digest("hex");
}

describe("Better Auth 1.6.22 OIDC compatibility contract", () => {
  it("pins the exact upstream implementation used by session claim interception", async () => {
    const packageJson = JSON.parse(
      await readFile(resolve(betterAuthRoot, "package.json"), "utf8"),
    ) as { version: string };
    expect(packageJson.version).toBe("1.6.22");
    await expect(
      sha256(resolve(betterAuthRoot, "dist/plugins/oidc-provider/index.mjs")),
    ).resolves.toBe("004f87330f57d49fd21e1ddff5a20d3163eed14c8500165695a52ef1a65d23ac");
    await expect(
      sha256(resolve(betterAuthRoot, "dist/plugins/oidc-provider/authorize.mjs")),
    ).resolves.toBe("348aaa61efda1919ffc46069c61d56cb4dd8520436afaee1846369947b45876c");
    await expect(
      sha256(resolve(betterAuthRoot, "dist/plugins/oidc-provider/utils/prompt.mjs")),
    ).resolves.toBe("a4d05d826b658b77cece36f1302d4640127e052656036a79df66c47f703e4fae");
  });

  it("pins the supported callback and authorize/token response assumptions", async () => {
    const [tokenSource, authorizeSource] = await Promise.all([
      readFile(resolve(betterAuthRoot, "dist/plugins/oidc-provider/index.mjs"), "utf8"),
      readFile(resolve(betterAuthRoot, "dist/plugins/oidc-provider/authorize.mjs"), "utf8"),
    ]);
    expect(tokenSource).toContain(
      "options.getAdditionalUserInfoClaim ? await options.getAdditionalUserInfoClaim(user, requestedScopes, client) : {}",
    );
    expect(tokenSource).toContain(
      'return ctx.json({\n\t\t\t\t\taccess_token: accessToken,\n\t\t\t\t\ttoken_type: "Bearer"',
    );
    expect(tokenSource).toContain(
      "await ctx.context.internalAdapter.consumeVerificationValue(code.toString())",
    );
    expect(tokenSource).toContain(
      "if (token.clientId !== client_id?.toString()) throw new APIError",
    );
    expect(tokenSource).toContain("if (options.requirePKCE && !code_verifier)");
    expect(tokenSource).toContain(
      '(value.codeChallengeMethod === "plain" ? code_verifier : await createHash("SHA-256", "base64urlnopad").digest(code_verifier)) !== value.codeChallenge',
    );
    expect(tokenSource).toContain("client_secret is required for confidential clients");
    expect(authorizeSource).toContain(
      'const allowedCodeChallengeMethods = options.allowPlainCodeChallengeMethod ? ["s256", "plain"] : ["s256"]',
    );
    expect(authorizeSource).toContain('redirectURIWithCode.searchParams.set("code", code)');
    expect(authorizeSource).toContain("return handleRedirect(redirectURIWithCode.toString())");
    expect(tokenSource).toContain('endSession: createAuthEndpoint("/oauth2/endsession"');
    expect(tokenSource).toMatch(/method:\s*\[\s*"GET",\s*"POST"\s*\]/);
    expect(tokenSource).toContain(
      "if (userId) await ctx.context.adapter.deleteMany({\n\t\t\t\t\t\tmodel: modelName.oauthAccessToken",
    );
    expect(tokenSource).toContain(
      "if (session) {\n\t\t\t\t\tawait ctx.context.internalAdapter.deleteSession(session.session.token)",
    );
  });

  it("pins OIDC login continuation: signed prompt cookie, loginPage query, and session resume", async () => {
    const [authorizeSource, tokenSource] = await Promise.all([
      readFile(resolve(betterAuthRoot, "dist/plugins/oidc-provider/authorize.mjs"), "utf8"),
      readFile(resolve(betterAuthRoot, "dist/plugins/oidc-provider/index.mjs"), "utf8"),
    ]);
    expect(authorizeSource).toContain(
      'await ctx.setSignedCookie("oidc_login_prompt", JSON.stringify(ctx.query), ctx.context.secret, {',
    );
    expect(authorizeSource).toContain("maxAge: 600");
    expect(authorizeSource).toContain('sameSite: "lax"');
    expect(authorizeSource).toContain(
      "return handleRedirect(`${options.loginPage}?${queryFromURL}`)",
    );
    expect(tokenSource).toContain(
      'const loginPromptCookie = await ctx.getSignedCookie("oidc_login_prompt", ctx.context.secret)',
    );
    expect(tokenSource).toContain("if (!loginPromptCookie || !hasSessionToken) return");
    expect(tokenSource).toContain("ctx.query = JSON.parse(loginPromptCookie)");
    expect(tokenSource).toContain("return await authorize(ctx, opts)");
    expect(authorizeSource).toContain("const requireConsent");
    expect(authorizeSource).toContain("options?.getConsentHTML");
    expect(authorizeSource).toContain("options.skipConsentClientIds");
    expect(authorizeSource).toContain("const skipConsentByPolicy = !promptSet.has(");
    expect(authorizeSource).toContain('promptSet.has("select_account")');
    expect(authorizeSource).toContain(
      'if (requireLogin) return handleRedirect(formatErrorURL(query.redirect_uri, "login_required"',
    );
    expect(authorizeSource).toContain(
      'const requireConsent = !skipConsentForTrustedClient && (!hasAlreadyConsented || promptSet.has("consent"))',
    );
    const promptSource = await readFile(
      resolve(betterAuthRoot, "dist/plugins/oidc-provider/utils/prompt.mjs"),
      "utf8",
    );
    expect(promptSource).toContain("unsupported prompt value");
    // Error redirects back to the client carry the authorize request's state.
    expect(authorizeSource).toContain("function formatErrorURL(url, error, description, state)");
    expect(authorizeSource).toContain(
      'formatErrorURL(validRedirectURI, "login_required", "Authentication required but prompt is none", query.state)',
    );
    expect(tokenSource).toContain(
      "error=access_denied&error_description=User denied access${deniedState}",
    );
  });
});
