import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const captureException = vi.fn();
const getClient = vi.fn();
vi.mock("@sentry/nextjs", () => ({ captureException, getClient }));

const {
  HYDRATION_DIAGNOSTIC_MARKER,
  HYDRATION_DIAGNOSTIC_TITLE,
  buildHydrationDiagnosticPayload,
  installHydrationDiagnostic,
  reportHydrationDiagnostic,
  routeForFingerprint,
} = await import("./hydration-diagnostic");

const page = { pathname: "/results", readyState: "interactive", suspenseIds: ["S:2"] };

type WrappedOptions = {
  identifierPrefix?: string;
  onRecoverableError: (...args: unknown[]) => void;
};

function optionsPassedTo(hydrateRoot: ReturnType<typeof vi.fn>): WrappedOptions {
  return (hydrateRoot.mock.calls[0] as unknown[])[2] as WrappedOptions;
}

afterEach(() => vi.restoreAllMocks());

describe("production gate", () => {
  it("installs only for the exact test origin, on an always-inlined flag so other builds drop it", () => {
    const config = readFileSync(path.join(__dirname, "../../../next.config.ts"), "utf8");
    expect(config).toContain(
      'HYDRATION_DIAGNOSTIC: process.env.NEXT_PUBLIC_WEB_ORIGIN === "https://test.lax.bid" ? "1" : "0"',
    );
    const source = readFileSync(path.join(__dirname, "../../../instrumentation-client.ts"), "utf8");
    expect(source).toMatch(
      /process\.env\.HYDRATION_DIAGNOSTIC === "1"\) \{[^}]*require\("\.\/src\/lib\/observability\/hydration-diagnostic"\)/s,
    );
    expect(source).not.toMatch(/^import .*hydration-diagnostic/m);
    expect(source).not.toMatch(/^import .*react-dom\/client/m);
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

  it("keeps real production frame shapes", () => {
    const stack =
      "\n    at div (<anonymous>)\n    at Kx (https://test.lax.bid/_next/static/chunks/x.js:1:2)";
    const payload = buildHydrationDiagnosticPayload(
      new Error("e"),
      { componentStack: stack },
      page,
    );
    expect(payload.componentStack).toEqual([
      "at div (<anonymous>)",
      "at Kx (https://test.lax.bid/_next/static/chunks/x.js:1:2)",
    ]);
  });

  it("falls back to the info digest, and tolerates a missing stack and non-Error values", () => {
    const payload = buildHydrationDiagnosticPayload("boom", { digest: "d1" }, page);
    expect(payload).toMatchObject({ message: "boom", digest: "d1", componentStack: [] });
    expect(buildHydrationDiagnosticPayload(new Error("x"), undefined, page).digest).toBeNull();
  });
});

describe("routeForFingerprint", () => {
  it("replaces long or numeric-heavy segments and keeps short words", () => {
    expect(routeForFingerprint("/results")).toBe("/results");
    expect(routeForFingerprint("/lots/0123456789abcdef0123")).toBe("/lots/:id");
    expect(routeForFingerprint("/auctions/123456/lots")).toBe("/auctions/:id/lots");
  });
});

describe("reportHydrationDiagnostic", () => {
  const frames = [
    "at div (<anonymous>)",
    "at Kx (https://test.lax.bid/_next/static/chunks/x.js:1:2)",
  ];
  const payload = buildHydrationDiagnosticPayload(
    new Error("e"),
    { componentStack: `\n    ${frames.join("\n    ")}` },
    page,
  );
  beforeEach(() => vi.clearAllMocks());

  it("sends a synthetic exception whose stack holds the frames, plus extra data", () => {
    getClient.mockReturnValue({});
    vi.spyOn(console, "error").mockImplementation(() => {});
    reportHydrationDiagnostic(payload);
    const [error, options] = captureException.mock.calls[0] as [Error, Record<string, unknown>];
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("HydrationDiagnostic");
    expect(error.message).toBe(`${HYDRATION_DIAGNOSTIC_TITLE}: e`);
    expect(error.stack).toBe(`HydrationDiagnostic: ${error.message}\n${frames.join("\n")}`);
    expect(options).toEqual({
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
    expect(captureException).not.toHaveBeenCalled();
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

  it("passes options through untouched when there is no callback or no options", () => {
    const hydrateRoot = vi.fn();
    const client = { hydrateRoot };
    installHydrationDiagnostic(client, vi.fn(), () => page);
    const options = { identifierPrefix: "p" };
    client.hydrateRoot("c", "child", options);
    client.hydrateRoot("c", "child");
    expect(hydrateRoot.mock.calls[0]).toEqual(["c", "child", options]);
    expect((hydrateRoot.mock.calls[0] as unknown[])[2]).toBe(options);
    expect(hydrateRoot.mock.calls[1]).toEqual(["c", "child", undefined]);
  });

  it("does nothing when hydrateRoot is missing", () => {
    const client: { hydrateRoot?: unknown } = {};
    expect(() => installHydrationDiagnostic(client)).not.toThrow();
    expect(client.hydrateRoot).toBeUndefined();
  });

  it("leaves a read-only export alone without throwing", () => {
    const hydrateRoot = vi.fn();
    const client = Object.freeze({ hydrateRoot });
    expect(() => installHydrationDiagnostic(client)).not.toThrow();
    expect(client.hydrateRoot).toBe(hydrateRoot);
  });
});
