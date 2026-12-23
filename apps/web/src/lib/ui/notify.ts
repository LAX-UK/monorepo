import { runToast, runToastIfRaised } from "@/lib/ui/toast-bridge";
import { TOAST_DURATION_MS, UNDO_TOAST_DURATION_MS } from "@auction/ui/lax/helpers";

export type NotifyAction = {
  label: string;
  onClick: () => void;
};

export type NotifyOpts = {
  description?: string;
  id?: string;
  duration?: number;
  action?: NotifyAction;
  cancel?: NotifyAction;
};

/**
 * Sonner's options for one toast. The kit durations apply (`@auction/ui/lax`): 5s, or 10s when
 * the toast carries a button (Undo, Try again), so there is time to reach it. Every kind forwards
 * its action, so an Undo passed in is never dropped.
 */
function toastOptions(opts: NotifyOpts | undefined) {
  const hasButton = opts?.action !== undefined || opts?.cancel !== undefined;
  return {
    duration: opts?.duration ?? (hasButton ? UNDO_TOAST_DURATION_MS : TOAST_DURATION_MS),
    ...(opts?.description !== undefined ? { description: opts.description } : {}),
    ...(opts?.id !== undefined ? { id: opts.id } : {}),
    ...(opts?.action !== undefined ? { action: opts.action } : {}),
    ...(opts?.cancel !== undefined ? { cancel: opts.cancel } : {}),
  };
}

export type NotifyPromiseMessages<T> = {
  loading: string;
  success: string | ((value: T) => string);
  error: string | ((error: unknown) => string);
};

/** Imperative toasts — single chokepoint for Sonner, loaded when the first toast is raised
 * (`toast-bridge.ts`), so none of them returns an id.
 * Do not import `sonner` elsewhere in `apps/web` (see `sonner-import.contract.test.ts`).
 * * No Sentry breadcrumb on `error`: any breadcrumb path (importing `@sentry/nextjs`, or registering
 * `Sentry.addBreadcrumb` from `instrumentation-client.ts`) grows start-up JS on every route, which
 * the route JS ratchet forbids. Revisit only if it can ship with zero start-up growth.
 */
export const notify = {
  success(title: string, opts?: NotifyOpts): void {
    runToast((toast) => {
      toast.success(title, toastOptions(opts));
    });
  },

  /** Realtime / repeatable events must pass `id` for deduplication. */
  info(title: string, opts: NotifyOpts & { id: string }): void {
    runToast((toast) => {
      toast.info(title, toastOptions(opts));
    });
  },

  warning(title: string, opts?: NotifyOpts): void {
    runToast((toast) => {
      toast.warning(title, toastOptions(opts));
    });
  },

  error(title: string, opts?: NotifyOpts): void {
    runToast((toast) => {
      toast.error(title, toastOptions(opts));
    });
  },

  promise<T>(promise: Promise<T>, msgs: NotifyPromiseMessages<T>): Promise<T> {
    runToast((toast) => {
      void toast.promise(promise, msgs);
    });
    return promise;
  },

  dismiss(toastId?: string | number): void {
    runToastIfRaised((toast) => {
      toast.dismiss(toastId);
    });
  },

  /** Long-running staff action — pair with `success`/`error` using the same `id` to resolve. */
  loading(title: string, opts?: NotifyOpts): void {
    runToast((toast) => {
      toast.loading(title, {
        ...(opts?.description !== undefined ? { description: opts.description } : {}),
        ...(opts?.id !== undefined ? { id: opts.id } : {}),
      });
    });
  },

  /** Soft mutation with optional undo (archive, dismiss, mark read). */
  action(
    title: string,
    opts: NotifyOpts & {
      actionLabel?: string;
      onAction: () => void;
    },
  ): void {
    runToast((toast) => {
      toast.success(
        title,
        toastOptions({
          ...opts,
          action: { label: opts.actionLabel ?? "Undo", onClick: opts.onAction },
        }),
      );
    });
  },
};
