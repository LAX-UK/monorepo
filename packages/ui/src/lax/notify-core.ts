import type { toast as SonnerToast } from "sonner";
import { TOAST_DURATION_MS, UNDO_TOAST_DURATION_MS } from "./toast-durations.js";

/*
 * The toast helper without the toast library. A product that loads the library late (lax bid
 * fetches it when the first toast is raised, so no page pays for it up front) builds its own
 * `notify` with `createNotify`; the products that load it up front use the ready-made `notify`
 * from "./notify.js". This module imports only types from the library, so it adds nothing to a
 * page that does not raise a toast.
 */

export type ToastApi = typeof SonnerToast;

/** A button on the toast: Undo, Try again. */
export type NotifyAction = {
  label: string;
  onClick: () => void;
};

export type NotifyOptions = {
  /** One quiet line under the title. Same rule as the title. */
  description?: string;
  /** Pass one for anything that can repeat (a realtime event), so it replaces itself. */
  id?: string;
  /** Milliseconds. Leave it out: the kit's 5s, or 10s when the toast carries a button. */
  duration?: number;
  action?: NotifyAction;
  cancel?: NotifyAction;
};

export type NotifyPromiseMessages<T> = {
  loading: string;
  success: string | ((value: T) => string);
  error: string | ((error: unknown) => string);
};

/** How a product reaches the toast library. */
export type NotifyRunner = {
  /** Runs `action` once the library is ready, loading it first if need be. */
  run(action: (toast: ToastApi) => void): void;
  /** Like `run`, for actions that mean nothing until a toast exists (dismissing one). */
  runIfRaised(action: (toast: ToastApi) => void): void;
};

/**
 * The options Sonner is given for one toast. The kit durations apply: 5s, or 10s when the toast
 * carries a button, so there is time to reach it. A passed `duration` wins. A `persistent` toast
 * (a failure) has no duration and always shows its close control: it stays until it is closed.
 */
export function notifyOptions(opts: NotifyOptions | undefined, { persistent = false } = {}) {
  const hasButton = opts?.action !== undefined || opts?.cancel !== undefined;
  const timed = hasButton ? UNDO_TOAST_DURATION_MS : TOAST_DURATION_MS;
  return {
    duration: opts?.duration ?? (persistent ? Number.POSITIVE_INFINITY : timed),
    ...(persistent ? { closeButton: true } : {}),
    ...(opts?.description !== undefined ? { description: opts.description } : {}),
    ...(opts?.id !== undefined ? { id: opts.id } : {}),
    ...(opts?.action !== undefined ? { action: opts.action } : {}),
    ...(opts?.cancel !== undefined ? { cancel: opts.cancel } : {}),
  };
}

/**
 * Imperative toasts for every LAX product, the one place a toast is raised from.
 *
 * Copy rule, for every title and description: name the object and say what happened to it, in
 * sentence case, with no full stop. "Order LAX-10432 marked packed", "Couldn't save the lot",
 * not "Done." or "Success!". A failure the person must act on belongs on the page, not in a
 * toast. A toast with a button carries one: "Undo" for a reversible change, "Try again" for a
 * failure that can be retried.
 *
 * A failure (`error`) stays until the person closes it, with or without a button; every other
 * toast times out. Nothing returns an id: the library may not be loaded yet. Pass `id` to refer to a toast later.
 */
export function createNotify({ run, runIfRaised }: NotifyRunner) {
  return {
    success(title: string, opts?: NotifyOptions): void {
      run((toast) => {
        toast.success(title, notifyOptions(opts));
      });
    },

    /** Realtime and repeatable events must pass `id`, so they replace themselves. */
    info(title: string, opts: NotifyOptions & { id: string }): void {
      run((toast) => {
        toast.info(title, notifyOptions(opts));
      });
    },

    warning(title: string, opts?: NotifyOptions): void {
      run((toast) => {
        toast.warning(title, notifyOptions(opts));
      });
    },

    error(title: string, opts?: NotifyOptions): void {
      run((toast) => {
        toast.error(title, notifyOptions(opts, { persistent: true }));
      });
    },

    promise<T>(promise: Promise<T>, messages: NotifyPromiseMessages<T>): Promise<T> {
      run((toast) => {
        void toast.promise(promise, messages);
      });
      return promise;
    },

    dismiss(toastId?: string | number): void {
      runIfRaised((toast) => {
        toast.dismiss(toastId);
      });
    },

    /** A long-running action. Resolve it with `success` or `error` using the same `id`. */
    loading(title: string, opts?: Pick<NotifyOptions, "description" | "id">): void {
      run((toast) => {
        toast.loading(title, {
          ...(opts?.description !== undefined ? { description: opts.description } : {}),
          ...(opts?.id !== undefined ? { id: opts.id } : {}),
        });
      });
    },

    /** A soft change with an undo (archive, dismiss, mark read): "Undo" unless `actionLabel` says. */
    action(
      title: string,
      opts: Omit<NotifyOptions, "action"> & { actionLabel?: string; onAction: () => void },
    ): void {
      run((toast) => {
        toast.success(
          title,
          notifyOptions({
            ...opts,
            action: { label: opts.actionLabel ?? "Undo", onClick: opts.onAction },
          }),
        );
      });
    },
  };
}

export type Notify = ReturnType<typeof createNotify>;
