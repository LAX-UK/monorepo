/**
 * TEMPORARY test-only diagnostic: remove once the React hydration error #418 on test.lax.bid is
 * fixed (tracked in the PR that added this file; delete this file, its test, and the gated block
 * in `instrumentation-client.ts`).
 *
 * Next 15.5 hands React's recoverable-error callback only the error and drops `errorInfo`, so the
 * component stack never reaches Sentry. This wraps the `onRecoverableError` option of `hydrateRoot`
 * to read the stack first, then calls Next's own callback unchanged. It is installed only when the
 * build's public origin is the test host (the always-inlined `HYDRATION_DIAGNOSTIC` flag from
 * `next.config.ts`, checked in `instrumentation-client.ts`, so every other bundle drops it).
 *
 * Only the route path, the error text, the component stack and the ids of Suspense swaps are
 * captured: no cookies, no query string, no user data.
 */
import * as Sentry from "@sentry/nextjs";

/** Marker used in the console fallback line. */
export const HYDRATION_DIAGNOSTIC_MARKER = "[hydration-diagnostic]";

/** Sentry issue title prefix, for searching after deploy. */
export const HYDRATION_DIAGNOSTIC_TITLE = "Hydration diagnostic (test only): recoverable error";

const MAX_STACK_FRAMES = 20;

type RecoverableErrorInfo = { componentStack?: string | null; digest?: string | null };
type RecoverableErrorHandler = (error: unknown, errorInfo?: RecoverableErrorInfo) => void;
type HydrateRootOptions = { onRecoverableError?: RecoverableErrorHandler } & Record<
  string,
  unknown
>;
type HydrateRoot = (container: unknown, children: unknown, options?: HydrateRootOptions) => unknown;

export type HydrationDiagnosticPage = {
  pathname: string;
  readyState: string;
  /** Ids of Suspense boundary elements (`S:n`) present when the error fired. */
  suspenseIds: string[];
};

export type HydrationDiagnosticPayload = {
  route: string;
  message: string;
  digest: string | null;
  componentStack: string[];
  readyState: string;
  suspenseIds: string[];
};

/** The first frames of a React component stack, one trimmed line each. */
function stackFrames(componentStack: string | null | undefined): string[] {
  return (componentStack ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, MAX_STACK_FRAMES);
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function digestOf(error: unknown, info: RecoverableErrorInfo | undefined): string | null {
  const own = (error as { digest?: unknown } | null)?.digest;
  if (typeof own === "string") return own;
  return info?.digest ?? null;
}

/** The report for one recoverable error. Pure: the page facts are passed in. */
export function buildHydrationDiagnosticPayload(
  error: unknown,
  info: RecoverableErrorInfo | undefined,
  page: HydrationDiagnosticPage,
): HydrationDiagnosticPayload {
  return {
    route: page.pathname,
    message: messageOf(error),
    digest: digestOf(error, info),
    componentStack: stackFrames(info?.componentStack),
    readyState: page.readyState,
    suspenseIds: page.suspenseIds,
  };
}

function readPage(): HydrationDiagnosticPage {
  return {
    pathname: window.location.pathname,
    readyState: document.readyState,
    suspenseIds: Array.from(document.querySelectorAll('[id^="S:"]'), (el) => el.id).slice(0, 20),
  };
}

/** Replaces long opaque path segments (tokens, ids) so one route groups into one issue. */
export function routeForFingerprint(route: string): string {
  return route
    .split("/")
    .map((segment) => (segment.length >= 16 || /\d{5,}/.test(segment) ? ":id" : segment))
    .join("/");
}

/**
 * The component stack as an exception, so Sentry resolves the frames with the release's source
 * maps (a stack kept in `extra` stays minified).
 */
function syntheticError(payload: HydrationDiagnosticPayload): Error {
  const error = new Error(`${HYDRATION_DIAGNOSTIC_TITLE}: ${payload.message}`);
  error.name = "HydrationDiagnostic";
  error.stack = `${error.name}: ${error.message}\n${payload.componentStack.join("\n")}`;
  return error;
}

/** Sends the payload to Sentry when a client exists; always leaves a marked console line. */
export function reportHydrationDiagnostic(payload: HydrationDiagnosticPayload): void {
  console.error(HYDRATION_DIAGNOSTIC_MARKER, JSON.stringify(payload));
  if (!Sentry.getClient()) return;
  Sentry.captureException(syntheticError(payload), {
    level: "warning",
    tags: { diagnostic: "hydration" },
    fingerprint: ["hydration-diagnostic", routeForFingerprint(payload.route)],
    extra: { ...payload },
  });
}

/**
 * Wraps `hydrateRoot` on the given react-dom client module so its `onRecoverableError` option also
 * reports. A failure inside the diagnostic never reaches the app: Next's callback always runs, and
 * an unpatchable module is left alone.
 */
export function installHydrationDiagnostic(
  reactDomClient: { hydrateRoot?: unknown },
  report: (payload: HydrationDiagnosticPayload) => void = reportHydrationDiagnostic,
  readPageFacts: () => HydrationDiagnosticPage = readPage,
): void {
  if (typeof reactDomClient.hydrateRoot !== "function") return;
  const original = reactDomClient.hydrateRoot as HydrateRoot;
  const patched: HydrateRoot = (container, children, options) => {
    const next = options?.onRecoverableError;
    // Without a callback React's own default reporting applies; do not replace it.
    if (!next) return original(container, children, options);
    const wrapped: RecoverableErrorHandler = (error, info) => {
      try {
        report(buildHydrationDiagnosticPayload(error, info, readPageFacts()));
      } catch {
        // The diagnostic must never change how the app recovers.
      }
      next(error, info);
    };
    return original(container, children, { ...options, onRecoverableError: wrapped });
  };
  try {
    reactDomClient.hydrateRoot = patched;
  } catch {
    // A read-only export: leave hydration untouched.
  }
}
