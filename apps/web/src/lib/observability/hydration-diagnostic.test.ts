import { beforeEach, describe, expect, it, vi } from "vitest";

const captureMessage = vi.fn();
const getClient = vi.fn();
vi.mock("@sentry/nextjs", () => ({ captureMessage, getClient }));

const {
  HYDRATION_DIAGNOSTIC_MARKER,
  HYDRATION_DIAGNOSTIC_TITLE,
  buildHydrationDiagnosticPayload,
  installHydrationDiagnostic,
  isHydrationDiagnosticEnabled,
  reportHydrationDiagnostic,
} = await import("./hydration-diagnostic");

const page = { pathname: "/results", readyState: "interactive", suspenseIds: ["S:2"] };

type WrappedOptions = {
  identifierPrefix?: string;
  onRecoverableError: (...args: unknown[]) => void;
};

function optionsPassedTo(hydrateRoot: ReturnType<typeof vi.fn>): WrappedOptions {
  return (hydrateRoot.mock.calls[0] as unknown[])[2] as WrappedOptions;
}

describe("isHydrationDiagnosticEnabled", () => {
  it("is on for the test host only", () => {
    expect(isHydrationDiagnosticEnabled("https://test.lax.bid")).toBe(true);
    expect(isHydrationDiagnosticEnabled("https://test.lax.bid/")).toBe(true);
    expect(isHydrationDiagnosticEnabled("https://lax.bid")).toBe(false);
    expect(isHydrationDiagnosticEnabled("https://www.lax.bid")).toBe(false);
    expect(isHydrationDiagnosticEnabled("http://127.0.0.1:3000")).toBe(false);
  });

  it("is off when the origin is missing or not a URL", () => {
    expect(isHydrationDiagnosticEnabled(undefined)).toBe(false);
    expect(isHydrationDiagnosticEnabled("")).toBe(false);
    expect(isHydrationDiagnosticEnabled("not a url")).toBe(false);
  });
});

describe("buildHydrationDiagnosticPayload", () => {
  it("carries route, message, digest, trimmed stack and page facts", () => {
    const error = Object.assign(new Error("Minified React error #418; args[]=HTML&args[]="), {
      digest: "abc",
    });
    const stack = `\n    at div\n    at n (<anonymous>)\n${"    at span\n".repeat(40)}`;
    const payload = buildHydrationDiagnosticPayload(error, { componentStack: stack }, page);
    expect(payload).toMatchObject({
      route: "/results",
      message: "Minified React error #418; args[]=HTML&args[]=",
      digest: "abc",
      readyState: "interactive",
      suspenseIds: ["S:2"],
    });
    expect(payload.componentStack).toHaveLength(20);
    expect(payload.componentStack.slice(0, 2)).toEqual(["at div", "at n (<anonymous>)"]);
  });

  it("falls back to the info digest, and tolerates a missing stack and non-Error values", () => {
    const payload = buildHydrationDiagnosticPayload("boom", { digest: "d1" }, page);
    expect(payload).toMatchObject({ message: "boom", digest: "d1", componentStack: [] });
    expect(buildHydrationDiagnosticPayload(new Error("x"), undefined, page).digest).toBeNull();
  });
});

describe("reportHydrationDiagnostic", () => {
  const payload = buildHydrationDiagnosticPayload(new Error("e"), undefined, page);
  beforeEach(() => vi.clearAllMocks());

  it("sends one grouped Sentry event with the payload as extra data", () => {
    getClient.mockReturnValue({});
    vi.spyOn(console, "error").mockImplementation(() => {});
    reportHydrationDiagnostic(payload);
    expect(captureMessage).toHaveBeenCalledWith(HYDRATION_DIAGNOSTIC_TITLE, {
      level: "warning",
      tags: { diagnostic: "hydration" },
      fingerprint: ["hydration-diagnostic", "/results"],
      extra: payload,
    });
  });

  it("always logs the marker, and skips Sentry when there is no client", () => {
    getClient.mockReturnValue(undefined);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    reportHydrationDiagnostic(payload);
    expect(log).toHaveBeenCalledWith(HYDRATION_DIAGNOSTIC_MARKER, JSON.stringify(payload));
    expect(captureMessage).not.toHaveBeenCalled();
  });
});

describe("installHydrationDiagnostic", () => {
  it("reports, then still calls the original callback, passing other options through", () => {
    const hydrateRoot = vi.fn((..._args: unknown[]) => "root");
    const client = { hydrateRoot };
    const report = vi.fn();
    const next = vi.fn();
    installHydrationDiagnostic(client, report, () => page);

    const result = client.hydrateRoot("c", "child", {
      onRecoverableError: next,
      identifierPrefix: "p",
    });
    const passed = optionsPassedTo(hydrateRoot);
    const error = new Error("418");
    passed.onRecoverableError(error, { componentStack: "\n at div" });

    expect(result).toBe("root");
    expect(passed.identifierPrefix).toBe("p");
    expect(report).toHaveBeenCalledWith(
      expect.objectContaining({ route: "/results", componentStack: ["at div"] }),
    );
    expect(next).toHaveBeenCalledWith(error, { componentStack: "\n at div" });
  });

  it("never lets a failing report stop the original callback", () => {
    const hydrateRoot = vi.fn();
    const client = { hydrateRoot };
    const next = vi.fn();
    installHydrationDiagnostic(
      client,
      () => {
        throw new Error("sentry down");
      },
      () => page,
    );
    client.hydrateRoot("c", "child", { onRecoverableError: next });
    optionsPassedTo(hydrateRoot).onRecoverableError("e");
    expect(next).toHaveBeenCalledWith("e", undefined);
  });
});
