import { assertClientIpTokenConfigured } from "./src/lib/http/client-ip-token-config";
import { captureWebRequestError } from "./src/lib/observability/capture-request-error";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Fail at start-up, not with every bidder sharing one API rate limit.
    assertClientIpTokenConfigured();
    await import("./sentry.server.config");
  }
  if (process.env.NEXT_RUNTIME === "edge") {
    await import("./sentry.edge.config");
  }
}

export const onRequestError = captureWebRequestError;
