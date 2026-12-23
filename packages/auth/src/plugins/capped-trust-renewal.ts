import type { BetterAuthPlugin } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";
import type { AuthAfterHook } from "../auth-after-hook.js";
import { rotateTrustedDevice } from "../trusted-device.js";

type AfterHooks = NonNullable<NonNullable<BetterAuthPlugin["hooks"]>["after"]>;

/** The new sessions whose trusted-device cookie this module has already dealt with. */
const handled = new WeakSet<object>();

function newSessionOf(context: unknown): object | null {
  const session = (context as { context?: { newSession?: unknown } }).context?.newSession;
  return typeof session === "object" && session !== null ? session : null;
}

/**
 * The two-step plugin re-issues the trusted-browser record with a fresh 30 days every time a
 * password sign-in uses it, so a browser used often would stay trusted for ever. This puts a hook
 * ahead of the plugin's own: when the browser is trusted it swaps the record without moving its
 * end date, and the plugin's hook then skips that sign-in. In every other case (no cookie, a
 * record that is gone, expired or someone else's) the plugin's hook runs unchanged.
 */
export function withCappedTrustRenewal(plugin: BetterAuthPlugin): BetterAuthPlugin {
  const upstream = plugin.hooks?.after ?? [];
  const matchers = upstream.filter((hook) => isPasswordSignIn(hook));
  if (matchers.length === 0) return plugin;
  const capped: AuthAfterHook = {
    matcher: (context) => matchers.some((hook) => hook.matcher(context as never)),
    handler: createAuthMiddleware(async (ctx) => {
      const data = ctx.context.newSession;
      if (!data?.user.twoFactorEnabled) return;
      if (await rotateTrustedDevice(ctx, data.user.id)) handled.add(data);
    }),
  };
  const skipHandled = (hook: AfterHooks[number]): AfterHooks[number] => ({
    ...hook,
    matcher: (context) => {
      const session = newSessionOf(context);
      return hook.matcher(context) && !(session && handled.has(session));
    },
  });
  return {
    ...plugin,
    hooks: {
      ...plugin.hooks,
      after: [
        capped as AfterHooks[number],
        ...upstream.map((hook) => (isPasswordSignIn(hook) ? skipHandled(hook) : hook)),
      ],
    },
  };
}

function isPasswordSignIn(hook: AfterHooks[number]): boolean {
  return ["/sign-in/email", "/sign-in/username", "/sign-in/phone-number"].some((path) =>
    hook.matcher({ path } as never),
  );
}
