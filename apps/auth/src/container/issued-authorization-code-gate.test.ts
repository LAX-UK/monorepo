import { describe, expect, it, vi } from "vitest";
import {
  type AuthorizationRequestStore,
  createIssuedAuthorizationCodeGate,
} from "./issued-authorization-code-gate.js";

const CALLBACK = "https://shop-admin.test/api/auth/callback";
const SUBJECT = { identitySessionId: "session-1", subjectId: "subject-1" };

function store(overrides: Partial<AuthorizationRequestStore> = {}): AuthorizationRequestStore {
  return {
    findIssuedCode: vi.fn(async () => ({
      clientId: "lax-shop-admin",
      redirectURI: CALLBACK,
      scope: ["openid", "email"],
      codeChallenge: "challenge",
      codeChallengeMethod: "S256",
      nonce: "n-1",
    })),
    discardIssuedCode: vi.fn(async () => undefined),
    readLoginPrompt: vi.fn(async () => null),
    ...overrides,
  };
}

const codeResponse = () =>
  Response.json({ redirect: true, url: `${CALLBACK}?code=the-code&state=st` });
const signInRequest = () =>
  new Request("https://auth.test/api/auth/sign-in/email", { method: "POST" });

describe("issued authorisation code gate", () => {
  it("lets a code through when the gate passes", async () => {
    const requests = store();
    const gate = vi.fn(async (_input: { params: URLSearchParams }) => ({ kind: "pass" as const }));
    const check = createIssuedAuthorizationCodeGate({
      gate,
      requests,
      log: { warn: vi.fn(), error: vi.fn() },
    });

    const result = await check({
      request: signInRequest(),
      response: codeResponse(),
      code: "the-code",
      subject: SUBJECT,
    });

    expect(result).toBeNull();
    expect(requests.discardIssuedCode).not.toHaveBeenCalled();
    const params = gate.mock.calls[0]?.[0] as { params: URLSearchParams };
    expect(Object.fromEntries(params.params)).toMatchObject({
      client_id: "lax-shop-admin",
      redirect_uri: CALLBACK,
      response_type: "code",
      scope: "openid email",
      code_challenge: "challenge",
      code_challenge_method: "S256",
      nonce: "n-1",
    });
  });

  it("uses the resumed request's own parameters when they match the stored code", async () => {
    const requests = store({
      readLoginPrompt: vi.fn(async () => ({
        client_id: "lax-shop-admin",
        redirect_uri: CALLBACK,
        acr_values: "silver",
        prompt: "login",
      })),
    });
    const gate = vi.fn(async (_input: { params: URLSearchParams }) => ({ kind: "pass" as const }));
    const check = createIssuedAuthorizationCodeGate({
      gate,
      requests,
      log: { warn: vi.fn(), error: vi.fn() },
    });

    await check({
      request: signInRequest(),
      response: codeResponse(),
      code: "the-code",
      subject: SUBJECT,
    });

    const { params } = gate.mock.calls[0]?.[0] as { params: URLSearchParams };
    expect(params.get("acr_values")).toBe("silver");
    expect(params.has("prompt")).toBe(false);
  });

  it("replaces the code with the gate's step and discards it", async () => {
    const requests = store();
    const check = createIssuedAuthorizationCodeGate({
      gate: async () => ({ kind: "redirect", location: "https://auth.test/two-factor/setup?x=1" }),
      requests,
      log: { warn: vi.fn(), error: vi.fn() },
    });

    const result = await check({
      request: signInRequest(),
      response: codeResponse(),
      code: "the-code",
      subject: SUBJECT,
    });

    expect(await result?.json()).toEqual({
      redirect: true,
      url: "https://auth.test/two-factor/setup?x=1",
    });
    expect(requests.discardIssuedCode).toHaveBeenCalledWith("the-code");
  });

  it("fails closed when the gate cannot decide", async () => {
    const requests = store();
    const check = createIssuedAuthorizationCodeGate({
      gate: async () => {
        throw new Error("policy store down");
      },
      requests,
      log: { warn: vi.fn(), error: vi.fn() },
    });

    const result = await check({
      request: signInRequest(),
      response: codeResponse(),
      code: "the-code",
      subject: SUBJECT,
    });

    const body = (await result?.json()) as { url: string };
    expect(body.url).not.toContain("code=");
    expect(new URL(body.url).searchParams.get("error")).toBe("server_error");
    expect(requests.discardIssuedCode).toHaveBeenCalledWith("the-code");
  });

  it("fails closed when the code is not in the store", async () => {
    const check = createIssuedAuthorizationCodeGate({
      gate: async () => ({ kind: "pass" }),
      requests: store({ findIssuedCode: vi.fn(async () => null) }),
      log: { warn: vi.fn(), error: vi.fn() },
    });

    const result = await check({
      request: signInRequest(),
      response: codeResponse(),
      code: "the-code",
      subject: SUBJECT,
    });

    expect(new URL(((await result?.json()) as { url: string }).url).searchParams.get("error")).toBe(
      "server_error",
    );
  });
});
