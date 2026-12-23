import { createNextSentryOptions } from "@auction/observability/next-sentry-options";

/** Name of the browser performance tracing integration in the Sentry SDK. */
export const BROWSER_TRACING_INTEGRATION = "BrowserTracing";

/**
 * First path segments of the pages that keep browser performance tracing: the signed-in account
 * area (`(client)`), the sign-in and onboarding tasks (`(task)`) and the staff area (`admin`).
 * Every other page is public (marketing) and reports errors only. `sentry-client-options.test.ts`
 * checks this list against the route folders.
 */
export const BROWSER_TRACED_SEGMENTS: ReadonlySet<string> = new Set([
  // (client)
  "bids",
  "collection",
  "compliance",
  "home",
  "legal-entities",
  "no-access",
  "notifications",
  "organisation",
  "organisations",
  "private-sales",
  "purchases",
  "restore-account",
  "selling",
  "settings",
  "switch-account",
  "team",
  "verify-identity",
  "watching",
  // (task)
  "auctions-sign-in",
  "auth",
  "forgot-password",
  "invitations",
  "login",
  "onboarding",
  "register",
  "reset-password",
  "verify-email",
  // signed-in, outside the groups
  "account-suspended",
  // staff
  "admin",
]);

/** True when the page at `pathname` keeps browser performance tracing (account and staff areas). */
export function isBrowserTracedPath(pathname: string): boolean {
  const firstSegment = pathname.split("/")[1] ?? "";
  return BROWSER_TRACED_SEGMENTS.has(firstSegment);
}

type NamedIntegration = { name: string };

type StackFrame = { filename?: string; abs_path?: string };
type FilterableEvent = {
  exception?: {
    values?: { mechanism?: { handled?: boolean }; stacktrace?: { frames?: StackFrame[] } }[];
  };
};

const FIRST_PARTY_PREFIXES = ["app:///_next/static/", "/_next/static/"];

/**
 * True when a frame's file is one of our own bundles: `app:///_next/static/`, `/_next/static/` or
 * `${location.origin}/_next/static/`. A bare `app:///` is not enough: the SDK's Next.js frame
 * normalization rewrites the origin of every URL frame (page URLs and third-party scripts too) to
 * `app:///` before this filter runs, so only the `_next/static` path tells our bundles apart.
 *
 * Trade-off: our own inline scripts (chunk-load recovery, theme, viewer-zone and consent init)
 * produce page-URL frames, not `_next/static` ones, so their unhandled errors are dropped here.
 * Explicit captures (`mechanism.handled === true`) are kept by `dropInjectedScriptErrors`.
 */
function isFirstPartyFrame(frame: StackFrame): boolean {
  const origin = typeof location === "undefined" ? "" : location.origin;
  return [frame.filename, frame.abs_path].some(
    (file) =>
      typeof file === "string" &&
      (FIRST_PARTY_PREFIXES.some((prefix) => file.startsWith(prefix)) ||
        (origin !== "" && file.startsWith(`${origin}/_next/static/`))),
  );
}

/**
 * Drops an error event that has stack frames when none of them is ours: errors raised only by
 * scripts the browser or an extension injects (translation, in-app browsers). Events with no
 * frames, with at least one frame from our bundles, or with an explicitly captured
 * (`handled: true`) exception are kept.
 */
export function dropInjectedScriptErrors<T extends object>(event: T): T | null {
  const values = (event as FilterableEvent).exception?.values ?? [];
  if (values.some((value) => value.mechanism?.handled === true)) return event;
  const frames = values.flatMap((value) => value.stacktrace?.frames ?? []);
  if (frames.length === 0) return event;
  return frames.some(isFirstPartyFrame) ? event : null;
}

/** The first-party filter as an integration: no SDK helper, no build-time module metadata. */
export function firstPartyErrorFilter(): NamedIntegration & {
  processEvent: typeof dropInjectedScriptErrors;
} {
  return { name: "FirstPartyErrorFilter", processEvent: dropInjectedScriptErrors };
}

/** The SDK's default integrations plus the first-party filter, minus tracing where unwanted. */
function withFirstPartyFilter<T extends NamedIntegration>(
  defaults: T[],
  options: { tracing: boolean },
): T[] {
  const kept = options.tracing
    ? defaults
    : defaults.filter((integration) => integration.name !== BROWSER_TRACING_INTEGRATION);
  const filter: NamedIntegration = firstPartyErrorFilter();
  return [...kept, filter as T];
}

type NextSentryOptions = ReturnType<typeof createNextSentryOptions>;

/** Browser init options: error reporting always, tracing fields only on traced pages. */
export type WebClientSentryOptions = Omit<
  NextSentryOptions,
  "tracesSampleRate" | "profilesSampleRate" | "tracesSampler"
> & {
  integrations?: <T extends NamedIntegration>(defaults: T[]) => T[];
  tracesSampleRate?: number;
  profilesSampleRate?: number;
  tracesSampler?: NextSentryOptions["tracesSampler"];
};

type SamplingContext = Parameters<NextSentryOptions["tracesSampler"]>[0];

/**
 * The path a span is about. A navigation span starts before the address changes, so its own name
 * (the path being opened) decides, not `window.location`; any other span uses the current page.
 */
function sampledPathname(ctx: SamplingContext, currentPathname: () => string): string {
  const op = ctx.attributes?.["sentry.op"];
  if ((op === "navigation" || op === "pageload") && ctx.name?.startsWith("/")) return ctx.name;
  return currentPathname();
}

/** The sample rates and sampler of a traced page: the shared ones, zero for public pages. */
function tracingSampling(dsn: string, currentPathname: () => string) {
  const { tracesSampleRate, profilesSampleRate, tracesSampler } = createNextSentryOptions(dsn);
  return {
    tracesSampleRate,
    profilesSampleRate,
    tracesSampler: (ctx: SamplingContext): number =>
      isBrowserTracedPath(sampledPathname(ctx, currentPathname)) ? tracesSampler(ctx) : 0,
  };
}

/**
 * Browser `Sentry.init` options. Error reporting (global handlers, linked errors, the scrubbing
 * `beforeSend`) is the same on every page. Performance tracing starts with the first account or
 * staff page of the session: a session that loads one keeps the tracing integration and the sample
 * rates from the start; a session that loads a public page gets neither, so it sends no
 * transactions, until it client-navigates into the account or staff area
 * (`enableBrowserTracingOnNavigation`). Once on, the sampler drops spans of public pages. On every
 * page the first-party filter (`firstPartyErrorFilter`) drops events raised only by injected scripts.
 */
export function createWebClientSentryOptions(
  dsn: string,
  initialPathname: string,
  currentPathname: () => string = () => window.location.pathname,
): WebClientSentryOptions {
  const { tracesSampleRate, profilesSampleRate, tracesSampler, ...errorReporting } =
    createNextSentryOptions(dsn);

  if (!isBrowserTracedPath(initialPathname)) {
    return {
      ...errorReporting,
      integrations: <T extends NamedIntegration>(defaults: T[]): T[] =>
        withFirstPartyFilter(defaults, { tracing: false }),
    };
  }

  return {
    ...errorReporting,
    ...tracingSampling(dsn, currentPathname),
    integrations: <T extends NamedIntegration>(defaults: T[]): T[] =>
      withFirstPartyFilter(defaults, { tracing: true }),
  };
}

/** The part of the Sentry browser client that turning tracing on mid-session needs. */
export type TracingClient = {
  /** The live options object; the sampling fields are written onto it. */
  getOptions(): { dsn?: string | undefined };
  getIntegrationByName(name: string): unknown;
  addIntegration(integration: NamedIntegration): void;
};

/**
 * Called at the start of every client navigation (`onRouterTransitionStart`, before the navigation
 * span is started). When a session that began on a public page navigates into the account or staff
 * area, this turns tracing on: the client gets the same sample rates and sampler a traced first page
 * gets, and the tracing integration is added (`createIntegration`, without its page-load span: the
 * page already loaded). Public pages stay untraced. Returns whether it turned tracing on.
 */
export function enableBrowserTracingOnNavigation(
  client: TracingClient | undefined,
  href: string,
  createIntegration: () => NamedIntegration,
  currentPathname: () => string = () => window.location.pathname,
  base: string = window.location.href,
): boolean {
  if (!client || client.getIntegrationByName(BROWSER_TRACING_INTEGRATION)) return false;
  const dsn = client.getOptions().dsn;
  if (!dsn || !isBrowserTracedPath(new URL(href, base).pathname)) return false;
  Object.assign(client.getOptions(), tracingSampling(dsn, currentPathname));
  client.addIntegration(createIntegration());
  return true;
}
