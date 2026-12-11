import { runToast, runToastIfRaised } from "@/lib/ui/toast-bridge";
import { createNotify } from "@auction/ui/lax/helpers";

export type {
  NotifyAction,
  NotifyOptions as NotifyOpts,
  NotifyPromiseMessages,
} from "@auction/ui/lax/helpers";

/**
 * Imperative toasts, the single chokepoint for Sonner in `apps/web`. The behaviour, durations and
 * copy rule are the kit's (`createNotify`); this file only says how the library is reached: it is
 * loaded when the first toast is raised (`toast-bridge.ts`), so none of them returns an id.
 * Do not import `sonner` elsewhere in `apps/web` (see `sonner-import.contract.test.ts`).
 *
 * No Sentry breadcrumb on `error`: any breadcrumb path (importing `@sentry/nextjs`, or registering
 * `Sentry.addBreadcrumb` from `instrumentation-client.ts`) grows start-up JS on every route, which
 * the route JS ratchet forbids. Revisit only if it can ship with zero start-up growth.
 */
export const notify = createNotify({ run: runToast, runIfRaised: runToastIfRaised });
