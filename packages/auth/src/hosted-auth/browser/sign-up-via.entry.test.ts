import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Wiring of the two entry scripts: what they put into the email sign-up body and into the social
 * sign-in `additionalData`, read from the page root's attributes.
 */
type Handler = (event: { preventDefault(): void }) => Promise<void>;

class FakeForm {
  handlers = new Map<string, Handler>();
  addEventListener(type: string, handler: Handler) {
    this.handlers.set(type, handler);
  }
}

const mocks = vi.hoisted(() => ({
  additionalData: undefined as (() => Record<string, unknown>) | undefined,
  postJson: vi.fn(),
}));

vi.mock("./social-sign-in.js", () => ({
  bindSocialCallbackError: vi.fn(),
  bindSocialSignIn: (_auth: unknown, additionalData?: () => Record<string, unknown>) => {
    mocks.additionalData = additionalData;
  },
}));
vi.mock("./passkey-sign-in-dom.js", () => ({ bindPasskeySignIn: vi.fn() }));
vi.mock("./captcha-gate.js", () => ({ createCaptchaGate: () => ({ handle: async () => false }) }));
vi.mock("./window-auth.js", () => ({
  hostedAuth: () => ({
    validateFields: () => true,
    hideStatus: vi.fn(),
    setBusy: vi.fn(),
    postJson: mocks.postJson,
    config: { requireEmailVerification: false },
    reportFailure: vi.fn(),
    showSuccess: vi.fn(),
    showError: vi.fn(),
    continueAfterAuth: vi.fn(),
    restartProduct: vi.fn(),
    announce: vi.fn(),
    focusById: vi.fn(),
    GENERIC_REGISTER: "register",
    GENERIC_NETWORK: "network",
    GENERIC_SIGN_IN: "sign-in",
  }),
  inputValue: (id: string) =>
    ({ name: "Test Person", email: "a@b.test", password: "pw" })[id] ?? "",
  submitButton: () => null,
  asButton: () => null,
}));

function stubPage(rootId: string, rootDataset: Record<string, string>, formId: string) {
  const form = new FakeForm();
  const root = {
    dataset: rootDataset,
    getAttribute: () => "false",
    querySelectorAll: () => [],
    querySelector: () => null,
  };
  vi.stubGlobal("HTMLFormElement", FakeForm);
  vi.stubGlobal("document", {
    getElementById: (id: string) => (id === rootId ? root : id === formId ? form : null),
    querySelectorAll: () => [],
  });
  return form;
}

async function submit(form: FakeForm) {
  await form.handlers.get("submit")?.({ preventDefault: () => undefined });
}

beforeEach(() => {
  vi.resetModules();
  mocks.additionalData = undefined;
  mocks.postJson.mockReset();
  mocks.postJson.mockResolvedValue({ response: { ok: true, status: 200 }, data: {} });
});
afterEach(() => vi.unstubAllGlobals());

describe("sign-up page script", () => {
  it("sends the LAX Auctions marker in the email body and the social additionalData", async () => {
    const form = stubPage(
      "signup-root",
      { legalProduct: "bid", signUpVia: "lax_auctions" },
      "signup-form",
    );
    await import("./sign-up.entry.js");
    await submit(form);
    expect(mocks.postJson).toHaveBeenCalledWith(
      "/api/auth/sign-up/email",
      expect.objectContaining({
        legalAcceptance: { product: "bid" },
        signUpVia: "lax_auctions",
      }),
    );
    expect(mocks.additionalData?.()).toEqual({
      legalAcceptance: { product: "bid" },
      signUpVia: "lax_auctions",
    });
  });

  it("sends no marker on any other page, so an ordinary sign-up is unchanged", async () => {
    const form = stubPage("signup-root", { legalProduct: "shop" }, "signup-form");
    await import("./sign-up.entry.js");
    await submit(form);
    const body = mocks.postJson.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(body).toEqual({
      name: "Test Person",
      email: "a@b.test",
      password: "pw",
      legalAcceptance: { product: "shop" },
    });
    expect(mocks.additionalData?.()).toEqual({ legalAcceptance: { product: "shop" } });
  });
});

describe("sign-in page script", () => {
  it("sends the marker with Google and Apple, which can create the account, but not with email sign-in", async () => {
    const form = stubPage(
      "login-root",
      { legalProduct: "bid", signUpVia: "lax_auctions" },
      "login-form",
    );
    await import("./login.entry.js");
    expect(mocks.additionalData?.()).toEqual({
      legalAcceptance: { product: "bid" },
      signUpVia: "lax_auctions",
    });
    await submit(form);
    const body = mocks.postJson.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(mocks.postJson.mock.calls[0]?.[0]).toBe("/api/auth/sign-in/email");
    expect(body).not.toHaveProperty("signUpVia");
  });

  it("sends no marker on any other page", async () => {
    stubPage("login-root", { legalProduct: "account" }, "login-form");
    await import("./login.entry.js");
    expect(mocks.additionalData?.()).toEqual({ legalAcceptance: { product: "account" } });
  });
});
