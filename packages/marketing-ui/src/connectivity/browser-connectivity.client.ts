import {
  type BrowserConnectivityPort,
  CONNECTIVITY_PROBE_TIMEOUT_MS,
  type ConnectivityProbe,
  createNavigatorNetworkHint,
  createVerifiedConnectivityPort,
} from "./browser-connectivity.js";

/**
 * A no-store GET of the product's health route; any answer from the server counts as reachable.
 * `probePath` is a static, uncached, same-origin route that needs no session (Bid `/api/health`,
 * Shop, lax.art and Account `/health/live`).
 */
export function createHealthProbe(fetchImpl: typeof fetch, probePath: string): ConnectivityProbe {
  return async () => {
    try {
      await fetchImpl(probePath, {
        method: "GET",
        cache: "no-store",
        credentials: "omit",
        signal: AbortSignal.timeout(CONNECTIVITY_PROBE_TIMEOUT_MS),
      });
      return true;
    } catch {
      return false;
    }
  };
}

const ports = new Map<string, BrowserConnectivityPort>();

/**
 * The page's one connectivity port per health route: the browser's hint, confirmed against the
 * product's server. Every banner and hook that passes the same path shares one set of checks.
 */
export function getBrowserConnectivityPort(probePath: string): BrowserConnectivityPort {
  let port = ports.get(probePath);
  if (!port) {
    port = createVerifiedConnectivityPort({
      hint: createNavigatorNetworkHint(),
      probe: createHealthProbe((input, init) => fetch(input, init), probePath),
    });
    ports.set(probePath, port);
  }
  return port;
}
