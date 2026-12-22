import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { SENTRY_APPLICATION_KEY } from "./sentry-application-key";
import {
  BROWSER_TRACED_SEGMENTS,
  BROWSER_TRACING_INTEGRATION,
  type TracingClient,
  type WebClientSentryOptions,
  createWebClientSentryOptions,
  enableBrowserTracingOnNavigation,
  firstPartyErrorFilter,
  isBrowserTracedPath,
} from "./sentry-client-options";

// The browser build of the SDK, the one the page runs: the Node build the tests resolve by default
// has no `thirdPartyErrorFilterIntegration`.
vi.mock("@sentry/nextjs", async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  const sdkDir = path.dirname(require.resolve("@sentry/nextjs/package.json"));
  return require(path.join(sdkDir, "build/cjs/index.client.js"));
});

const DSN = "https://public@sentry.invalid/1";
const appDir = path.resolve(__dirname, "../../app");

function routeSegments(group: string): string[] {
  return readdirSync(path.join(appDir, group), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}

type BrowserSdk = Pick<
  typeof import("@sentry/nextjs"),
  | "getDefaultIntegrations"
  | "browserTracingIntegration"
  | "init"
  | "getClient"
  | "captureRouterTransitionStart"
  | "getActiveSpan"
  | "spanToJSON"
>;

/** The browser build of the SDK, the one `instrumentation-client.ts` runs (tests resolve the Node one). */
let Sentry: BrowserSdk;

/**
 * The defaults `Sentry.init` hands to `integrations` in the browser: the exported browser defaults
 * plus the Next.js tracing integration, which the SDK's client `init` adds to them.
 */
function sdkDefaultIntegrations() {
  return [...Sentry.getDefaultIntegrations({}), Sentry.browserTracingIntegration()];
}

/** The integrations `Sentry.init` would install with these options. */
function installed(options: WebClientSentryOptions) {
  const defaults = sdkDefaultIntegrations();
  return (options.integrations ? options.integrations(defaults) : defaults).map((i) => i.name);
}

describe("browser Sentry options", () => {
  beforeAll(() => {
    const require = createRequire(import.meta.url);
    const sdkDir = path.dirname(require.resolve("@sentry/nextjs/package.json"));
    Sentry = require(path.join(sdkDir, "build/cjs/index.client.js")) as BrowserSdk;
  });

  it("uses the SDK's name for the tracing integration", () => {
    expect(Sentry.browserTracingIntegration().name).toBe(BROWSER_TRACING_INTEGRATION);
  });

  describe.each(["/", "/sales/autumn-sale/42", "/lot/a-painting/7", "/about", "/terms"])(
    "public page %s",
    (pathname) => {
      const options = createWebClientSentryOptions(DSN, pathname, () => pathname);

      it("reports errors", () => {
        expect(options.dsn).toBe(DSN);
        expect(typeof options.beforeSend).toBe("function");
        const names = installed(options);
        expect(names).toEqual(
          expect.arrayContaining(["GlobalHandlers", "BrowserApiErrors", "LinkedErrors", "Dedupe"]),
        );
      });

      it("has no tracing integration and no trace sampling", () => {
        const names = installed(options);
        expect(names).not.toContain(BROWSER_TRACING_INTEGRATION);
        expect(options).not.toHaveProperty("tracesSampleRate");
        expect(options).not.toHaveProperty("tracesSampler");
        expect(options).not.toHaveProperty("profilesSampleRate");
      });
    },
  );

  describe.each(["/home", "/purchases/checkout/1", "/settings", "/login", "/admin/sales"])(
    "account or staff page %s",
    (pathname) => {
      const options = createWebClientSentryOptions(DSN, pathname, () => pathname);

      it("keeps the SDK's default integrations, tracing included, and reports errors", () => {
        expect(installed(options)).toEqual(
          expect.arrayContaining([BROWSER_TRACING_INTEGRATION, "GlobalHandlers", "LinkedErrors"]),
        );
        expect(typeof options.beforeSend).toBe("function");
        expect(options.tracesSampleRate).toBeGreaterThan(0);
      });

      it("samples its own transactions", () => {
        expect(
          options.tracesSampler?.({ name: pathname, transactionContext: { name: pathname } }),
        ).toBe(options.tracesSampleRate);
      });
    },
  );

  it("drops the spans of a public page reached by client navigation from an account page", () => {
    let current = "/home";
    const options = createWebClientSentryOptions(DSN, "/home", () => current);
    current = "/sales/autumn-sale/42";
    expect(options.tracesSampler?.({ name: current, transactionContext: { name: current } })).toBe(
      0,
    );
  });

  it("samples a navigation span by the page it opens, not the page it leaves", () => {
    let current = "/sales/autumn-sale/42";
    const options = createWebClientSentryOptions(DSN, "/home", () => current);
    const navigation = (name: string) => ({
      name,
      attributes: { "sentry.op": "navigation" },
      transactionContext: { name },
    });
    // Next starts the span before the address changes.
    expect(options.tracesSampler?.(navigation("/bids"))).toBe(options.tracesSampleRate);
    current = "/home";
    expect(options.tracesSampler?.(navigation("/lot/a-painting/7"))).toBe(0);
  });

  it("traces every account, task and staff route folder and no marketing one", () => {
    const traced = [
      ...routeSegments("(client)"),
      ...routeSegments("(task)"),
      "admin",
      "account-suspended",
    ];
    expect([...BROWSER_TRACED_SEGMENTS].sort()).toEqual([...new Set(traced)].sort());
    for (const segment of routeSegments("(marketing)").filter((s) => !s.startsWith("("))) {
      expect(isBrowserTracedPath(`/${segment}`)).toBe(false);
    }
    expect(isBrowserTracedPath("/")).toBe(false);
  });
});

/** A stand-in for the browser client: its live options and the integrations added to it. */
function fakeClient(dsn = DSN) {
  const options: Record<string, unknown> = { dsn };
  const added: { name: string }[] = [];
  const client: TracingClient = {
    getOptions: () => options,
    getIntegrationByName: (name) => added.find((integration) => integration.name === name),
    addIntegration: (integration) => {
      added.push(integration);
    },
  };
  return { client, options, added };
}

const BASE = "https://www.example.test/sales";
const tracing = () => ({ name: BROWSER_TRACING_INTEGRATION });

describe("browser tracing turned on by navigation (session started on a public page)", () => {
  it.each(["/", "/sales/autumn-sale/42", "/lot/a-painting/7", "/search?q=x", "/about#team"])(
    "stays off when navigating to the public page %s",
    (href) => {
      const { client, options, added } = fakeClient();
      expect(enableBrowserTracingOnNavigation(client, href, tracing, () => "/", BASE)).toBe(false);
      expect(added).toEqual([]);
      expect(options).not.toHaveProperty("tracesSampleRate");
      expect(options).not.toHaveProperty("tracesSampler");
    },
  );

  it.each([
    "/bids",
    "/home",
    "/purchases/checkout/1?x=1",
    "/login",
    "/admin/sales",
    `${BASE}/../settings`,
  ])("turns on, with the same sampling a traced first page gets, when navigating to %s", (href) => {
    const { client, options, added } = fakeClient();
    expect(enableBrowserTracingOnNavigation(client, href, tracing, () => "/", BASE)).toBe(true);
    expect(added.map((integration) => integration.name)).toEqual([BROWSER_TRACING_INTEGRATION]);
    const traced = createWebClientSentryOptions(DSN, "/home", () => "/home");
    expect(options.tracesSampleRate).toBe(traced.tracesSampleRate);
    expect(options.profilesSampleRate).toBe(traced.profilesSampleRate);
    const sampler = options.tracesSampler as NonNullable<typeof traced.tracesSampler>;
    const navigation = (name: string) => ({
      name,
      attributes: { "sentry.op": "navigation" },
      transactionContext: { name },
    });
    expect(sampler(navigation("/bids"))).toBe(traced.tracesSampleRate);
    expect(sampler(navigation("/sales/autumn-sale/42"))).toBe(0);
  });

  it("adds the integration once", () => {
    const { client, added } = fakeClient();
    enableBrowserTracingOnNavigation(client, "/bids", tracing, () => "/", BASE);
    expect(enableBrowserTracingOnNavigation(client, "/home", tracing, () => "/bids", BASE)).toBe(
      false,
    );
    expect(added).toHaveLength(1);
  });

  it("does nothing without a client or a DSN", () => {
    expect(enableBrowserTracingOnNavigation(undefined, "/bids", tracing, () => "/", BASE)).toBe(
      false,
    );
    const { client, added } = fakeClient("");
    expect(enableBrowserTracingOnNavigation(client, "/bids", tracing, () => "/", BASE)).toBe(false);
    expect(added).toEqual([]);
  });

  describe("with the real browser SDK", () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("traces the navigation into the account area and not the public page before it", () => {
      // Every sample-rate draw passes, so the result shows the sampler's own decision.
      vi.spyOn(Math, "random").mockReturnValue(0);
      window.history.replaceState(null, "", "/sales");
      Sentry.init({
        ...createWebClientSentryOptions(DSN, "/sales"),
        transport: () => ({ send: async () => ({}), flush: async () => true }),
      } as Parameters<BrowserSdk["init"]>[0]);
      const client = Sentry.getClient() as unknown as TracingClient;
      expect(client.getIntegrationByName(BROWSER_TRACING_INTEGRATION)).toBeUndefined();

      // A public navigation: still no tracing.
      enableBrowserTracingOnNavigation(client, "/lot/a-painting/7", () =>
        Sentry.browserTracingIntegration({ instrumentPageLoad: false }),
      );
      Sentry.captureRouterTransitionStart("/lot/a-painting/7", "push");
      expect(client.getIntegrationByName(BROWSER_TRACING_INTEGRATION)).toBeUndefined();
      expect(Sentry.getActiveSpan()).toBeUndefined();

      // Into the account area: tracing turns on and this navigation gets a sampled span.
      expect(
        enableBrowserTracingOnNavigation(client, "/bids", () =>
          Sentry.browserTracingIntegration({ instrumentPageLoad: false }),
        ),
      ).toBe(true);
      Sentry.captureRouterTransitionStart("/bids", "push");
      const span = Sentry.getActiveSpan();
      expect(span).toBeDefined();
      const json = Sentry.spanToJSON(span as NonNullable<typeof span>);
      expect(json.op).toBe("navigation");
      expect(json.description).toBe("/bids");
      expect((span as NonNullable<typeof span>).isRecording()).toBe(true);
    });
  });
});

type FilterIntegration = {
  name: string;
  processEvent: (event: unknown) => unknown;
};

/** A stack frame with the bundler plugin's module metadata, as the SDK attaches it before filtering. */
function frame(filename: string, keys: string[] = []) {
  return {
    filename,
    lineno: 236,
    colno: 7,
    ...(keys.length > 0
      ? {
          module_metadata: Object.fromEntries(
            keys.map((key) => [`_sentryBundlerPluginAppKey:${key}`, true]),
          ),
        }
      : {}),
  };
}

function errorEvent(frames?: ReturnType<typeof frame>[]) {
  return {
    exception: { values: [{ type: "RangeError", ...(frames ? { stacktrace: { frames } } : {}) }] },
  };
}

describe("first-party error filter", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  function filter(): FilterIntegration {
    vi.stubEnv("NODE_ENV", "production");
    const [integration] = firstPartyErrorFilter();
    return integration as unknown as FilterIntegration;
  }

  it("is installed on public and account pages alike, and keeps the existing integrations", () => {
    vi.stubEnv("NODE_ENV", "production");
    for (const pathname of ["/about", "/lot/a-painting/7", "/home", "/admin/sales"]) {
      const names = installed(createWebClientSentryOptions(DSN, pathname, () => pathname));
      expect(names).toContain("ThirdPartyErrorsFilter");
      expect(names).toEqual(expect.arrayContaining(["GlobalHandlers", "LinkedErrors", "Dedupe"]));
    }
  });

  it("is left out of development builds, which stamp no application key", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(firstPartyErrorFilter()).toEqual([]);
    expect(installed(createWebClientSentryOptions(DSN, "/about", () => "/about"))).not.toContain(
      "ThirdPartyErrorsFilter",
    );
  });

  it("drops an error whose frames all come from injected scripts", () => {
    const event = errorEvent([frame("app:///about"), frame("undefined")]);
    expect(filter().processEvent(event)).toBeNull();
  });

  it("keeps an error with a frame from our chunks", () => {
    const event = errorEvent([
      frame("app:///about"),
      frame("app:///_next/static/chunks/main-app.js", [SENTRY_APPLICATION_KEY]),
    ]);
    expect(filter().processEvent(event)).toBe(event);
  });

  it("keeps an error whose only frames belong to another application key", () => {
    const event = errorEvent([frame("app:///x.js", ["someone-else"])]);
    expect(filter().processEvent(event)).toBeNull();
  });

  it("keeps an event with no stack frames", () => {
    const noStack = errorEvent();
    expect(filter().processEvent(noStack)).toBe(noStack);
    const messageOnly = { message: "Ma" };
    expect(filter().processEvent(messageOnly)).toBe(messageOnly);
  });
});
