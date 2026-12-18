import { assertCookieNamePrefix } from "@auction/identity-contracts/cookie-names";
import * as Sentry from "@sentry/nextjs";

export async function register() {
  // Fail at start-up on an invalid cookie name prefix rather than on the first cookie. The build
  // value must be read as a literal `process.env.NEXT_PUBLIC_…` so Next.js inlines the value the
  // image was built with; read through an object it would be the runtime environment instead.
  assertCookieNamePrefix(
    { browser: true },
    {
      NEXT_PUBLIC_COOKIE_NAME_PREFIX: process.env.NEXT_PUBLIC_COOKIE_NAME_PREFIX,
      COOKIE_NAME_PREFIX: process.env.COOKIE_NAME_PREFIX,
    },
  );
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./sentry.server.config.js");
  }
  if (process.env.NEXT_RUNTIME === "edge") {
    await import("./sentry.edge.config.js");
  }
}

export const onRequestError = Sentry.captureRequestError;
