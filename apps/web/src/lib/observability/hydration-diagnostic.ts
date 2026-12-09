/**
 * TEMPORARY test-only diagnostic: remove once the React hydration error #418 on test.lax.bid is
 * fixed (tracked in the PR that added this file; delete this file, its test, and the lines that
 * use it in `instrumentation-client.ts`).
 *
 * Next 15.5 hands React's recoverable-error callback only the error and drops `errorInfo`, so the
 * component stack never reaches Sentry. This wraps the `onRecoverableError` option of `hydrateRoot`
 * to read the stack first, then calls Next's own callback unchanged. It does nothing unless the
 * build's public origin is the test host, so production never registers the wrapper.
 *
 * Only the route path, the error text, the component stack and the ids of Suspense swaps are
 * captured: no cookies, no query string, no user data.
 */
import * as Sentry from "@sentry/nextjs";

/** Public hostnames that run the diagnostic. The build bakes the origin in per deployment. */
const DIAGNOSTIC_HOSTS: ReadonlySet<string> = new Set(["test.lax.bid"]);

/** Marker used in the console fallback line. */
export const HYDRATION_DIAGNOSTIC_MARKER = "[hydration-diagnostic]";

/** Sentry issue title (the message), for searching after deploy. */
export const HYDRATION_DIAGNOSTIC_TITLE = "Hydration diagnostic (test only): recoverable error";

const MAX_STACK_FRAMES = 20;

type RecoverableErrorInfo = { componentStack?: string | null; digest?: string | null };
type RecoverableErrorHandler = (error: unknown, errorInfo?: RecoverableErrorInfo) => void;
type HydrateRootOptions = { onRecoverableError?: RecoverableErrorHandler } & Record<
  string,
  unknown
>;
type HydrateRoot = (container: unknown, children: unknown, options?: HydrateRootOptions) => unknown;

/** True only when the public origin baked into this build is a diagnostic host. */
export function isHydrationDiagnosticEnabled(publicOrigin: string | undefined): boolean {
  if (!publicOrigin) return false;
  try {
    return DIAGNOSTIC_HOSTS.has(new URL(publicOrigin).hostname.toLowerCase());
  } catch {
    return false;
  }
}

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

/** Sends the payload to Sentry when a client exists; always leaves a marked console line. */
export function reportHydrationDiagnostic(payload: HydrationDiagnosticPayload): void {
  console.error(HYDRATION_DIAGNOSTIC_MARKER, JSON.stringify(payload));
  if (!Sentry.getClient()) return;
  Sentry.captureMessage(HYDRATION_DIAGNOSTIC_TITLE, {
    level: "warning",
    tags: { diagnostic: "hydration" },
    fingerprint: ["hydration-diagnostic", payload.route],
    extra: { ...payload },
  });
}

/**
 * Wraps `hydrateRoot` on the given react-dom client module so its `onRecoverableError` option also
 * reports. A failure inside the diagnostic never reaches the app: Next's callback always runs.
 */
export function installHydrationDiagnostic(
  reactDomClient: { hydrateRoot: unknown },
  report: (payload: HydrationDiagnosticPayload) => void = reportHydrationDiagnostic,
  readPageFacts: () => HydrationDiagnosticPage = readPage,
): void {
  const original = reactDomClient.hydrateRoot as HydrateRoot;
  const patched: HydrateRoot = (container, children, options) => {
    const next = options?.onRecoverableError;
    const wrapped: RecoverableErrorHandler = (error, info) => {
      try {
        report(buildHydrationDiagnosticPayload(error, info, readPageFacts()));
      } catch {
        // The diagnostic must never change how the app recovers.
      }
      next?.(error, info);
    };
    return original(container, children, { ...options, onRecoverableError: wrapped });
  };
  reactDomClient.hydrateRoot = patched;
}
