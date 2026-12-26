import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** The magic-link flow of the sign-in page script, with a stubbed `auth` and page. */
type Listener = () => void;

class FakeNode {
  id: string;
  dataset: Record<string, string> = {};
  textContent = "";
  listeners = new Map<string, Listener>();
  constructor(id: string) {
    this.id = id;
  }
  addEventListener(type: string, listener: Listener) {
    this.listeners.set(type, listener);
  }
  click() {
    this.listeners.get("click")?.();
  }
}

class FakeForm extends FakeNode {}

const calls = vi.hoisted(() => [] as string[]);
const mocks = vi.hoisted(() => ({
  awaitTurnstileToken: vi.fn(),
  postJson: vi.fn(),
  clearTurnstileToken: vi.fn(),
  showError: vi.fn(),
  handle: vi.fn(),
}));

vi.mock("./social-sign-in.js", () => ({
  bindSocialCallbackError: vi.fn(),
  bindSocialSignIn: vi.fn(),
}));
vi.mock("./passkey-sign-in-dom.js", () => ({ bindPasskeySignIn: vi.fn() }));
vi.mock("./captcha-gate.js", () => ({ createCaptchaGate: () => ({ handle: mocks.handle }) }));
vi.mock("./window-auth.js", () => ({
  hostedAuth: () => ({
    validateFields: () => true,
    hideStatus: vi.fn(),
    setBusy: vi.fn(),
    postJson: mocks.postJson,
    awaitTurnstileToken: mocks.awaitTurnstileToken,
    clearTurnstileToken: mocks.clearTurnstileToken,
    magicLinkCallbackUrl: () => "/continue",
    reportFailure: vi.fn(),
    showError: mocks.showError,
    announce: vi.fn(),
    focusById: vi.fn(),
    GENERIC_NETWORK: "network",
    GENERIC_SIGN_IN: "sign-in",
  }),
  inputValue: (id: string) => (id === "email" ? " a@b.test " : ""),
  submitButton: () => null,
  asButton: (node: unknown) => (node instanceof FakeNode ? node : null),
}));

let nodes: Map<string, FakeNode>;

function stubPage() {
  nodes = new Map(
    ["login-root", "magic-link-instead", "magic-link-resend"].map((id) => [id, new FakeNode(id)]),
  );
  nodes.set("login-form", new FakeForm("login-form"));
  const root = nodes.get("login-root") as FakeNode & Record<string, unknown>;
  root.getAttribute = () => "false";
  root.querySelectorAll = () => [];
  root.querySelector = () => null;
  vi.stubGlobal("HTMLFormElement", FakeForm);
  vi.stubGlobal("HTMLElement", FakeNode);
  vi.stubGlobal("document", { getElementById: (id: string) => nodes.get(id) ?? null });
  vi.stubGlobal("window", { setTimeout: vi.fn() });
}

const ok = { response: { ok: true, status: 200 }, data: {} };
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

async function clickMagicLink() {
  nodes.get("magic-link-instead")?.click();
  await flush();
}

beforeEach(() => {
  vi.resetModules();
  calls.length = 0;
  for (const m of Object.values(mocks)) m.mockReset();
  mocks.handle.mockResolvedValue(false);
  mocks.awaitTurnstileToken.mockImplementation(async () => {
    calls.push("token");
    return "tok-1";
  });
  mocks.postJson.mockImplementation(async () => {
    calls.push("post");
    return ok;
  });
  mocks.clearTurnstileToken.mockImplementation(() => calls.push("clear"));
  stubPage();
});
afterEach(() => vi.unstubAllGlobals());

describe("sign-in page magic-link request", () => {
  it("waits for the check, sends once, then clears the used token", async () => {
    await import("./login.entry.js");
    await clickMagicLink();
    expect(calls).toEqual(["token", "post", "clear"]);
    expect(mocks.postJson).toHaveBeenCalledTimes(1);
    expect(mocks.postJson).toHaveBeenCalledWith("/api/auth/sign-in/magic-link", {
      email: "a@b.test",
      callbackURL: "/continue",
    });
  });

  it("does not send until the check has produced its token", async () => {
    let release: (token: string) => void = () => undefined;
    mocks.awaitTurnstileToken.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          release = resolve;
        }),
    );
    await import("./login.entry.js");
    await clickMagicLink();
    expect(mocks.postJson).not.toHaveBeenCalled();
    release("tok-1");
    await flush();
    expect(mocks.postJson).toHaveBeenCalledTimes(1);
    expect(mocks.clearTurnstileToken).toHaveBeenCalledTimes(1);
  });

  it("clears the used token even when the request throws, so a retry waits for a fresh one", async () => {
    mocks.postJson.mockImplementationOnce(async () => {
      calls.push("post");
      throw new Error("network");
    });
    await import("./login.entry.js");
    await clickMagicLink();
    expect(calls).toEqual(["token", "post", "clear"]);
    expect(mocks.showError).toHaveBeenCalledWith("network");
  });

  it("clears nothing when there was no token to wait for", async () => {
    mocks.awaitTurnstileToken.mockResolvedValue("");
    await import("./login.entry.js");
    await clickMagicLink();
    expect(mocks.postJson).toHaveBeenCalledTimes(1);
    expect(mocks.clearTurnstileToken).not.toHaveBeenCalled();
  });

  it("clears the token before it handles a new request for the check", async () => {
    mocks.handle.mockImplementation(async () => {
      calls.push("handle");
      return true;
    });
    await import("./login.entry.js");
    await clickMagicLink();
    expect(calls).toEqual(["token", "post", "clear", "handle"]);
  });
});
