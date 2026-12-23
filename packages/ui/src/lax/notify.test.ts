import { describe, expect, it, vi } from "vitest";
import { type ToastApi, createNotify, notifyOptions } from "./notify-core.js";
import { TOAST_DURATION_MS, UNDO_TOAST_DURATION_MS } from "./toast-durations.js";

function harness(raised = true) {
  const toast = {
    success: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
    loading: vi.fn(),
    promise: vi.fn(),
    dismiss: vi.fn(),
  };
  const api = toast as unknown as ToastApi;
  const notify = createNotify({
    run: (action) => action(api),
    runIfRaised: (action) => {
      if (raised) action(api);
    },
  });
  return { toast, notify };
}

describe("notifyOptions", () => {
  it("uses the 5s kit duration for a plain toast", () => {
    expect(notifyOptions(undefined).duration).toBe(TOAST_DURATION_MS);
  });

  it("holds a toast with a button for 10s, so there is time to reach it", () => {
    const onClick = () => {};
    expect(notifyOptions({ action: { label: "Undo", onClick } }).duration).toBe(
      UNDO_TOAST_DURATION_MS,
    );
    expect(notifyOptions({ cancel: { label: "Close", onClick } }).duration).toBe(
      UNDO_TOAST_DURATION_MS,
    );
  });

  it("lets a caller's duration win, and passes only what was given", () => {
    expect(notifyOptions({ duration: 1000 })).toEqual({ duration: 1000 });
    expect(notifyOptions({ description: "Detail", id: "a" })).toEqual({
      duration: TOAST_DURATION_MS,
      description: "Detail",
      id: "a",
    });
  });
});

describe("createNotify", () => {
  it("raises each kind with the kit duration", () => {
    const { toast, notify } = harness();
    notify.success("Order LAX-10432 marked packed");
    notify.warning("Lot 12 closes soon");
    notify.error("Couldn't save the lot", { description: "Check your connection" });
    notify.info("Bid placed on lot 4", { id: "bid-4" });
    expect(toast.success).toHaveBeenCalledWith("Order LAX-10432 marked packed", {
      duration: TOAST_DURATION_MS,
    });
    expect(toast.warning).toHaveBeenCalledWith("Lot 12 closes soon", {
      duration: TOAST_DURATION_MS,
    });
    expect(toast.error).toHaveBeenCalledWith("Couldn't save the lot", {
      duration: Number.POSITIVE_INFINITY,
      closeButton: true,
      description: "Check your connection",
    });
    expect(toast.info).toHaveBeenCalledWith("Bid placed on lot 4", {
      duration: TOAST_DURATION_MS,
      id: "bid-4",
    });
  });

  it("keeps a failure on screen until it is closed, with a close control", () => {
    const { toast, notify } = harness();
    notify.error("Couldn't save the lot");
    expect(toast.error).toHaveBeenCalledWith("Couldn't save the lot", {
      duration: Number.POSITIVE_INFINITY,
      closeButton: true,
    });
  });

  it("keeps a failure with a button on screen too, and forwards the button", () => {
    const { toast, notify } = harness();
    const onClick = vi.fn();
    notify.error("Couldn't archive the lot", { action: { label: "Try again", onClick } });
    expect(toast.error).toHaveBeenCalledWith("Couldn't archive the lot", {
      duration: Number.POSITIVE_INFINITY,
      closeButton: true,
      action: { label: "Try again", onClick },
    });
  });

  it("lets a caller time a failure out, and never makes other kinds persistent", () => {
    const { toast, notify } = harness();
    notify.error("Couldn't save", { duration: 3000 });
    expect(toast.error.mock.calls[0]?.[1].duration).toBe(3000);
    notify.warning("Lot 12 closes soon");
    expect(toast.warning.mock.calls[0]?.[1]).toEqual({ duration: TOAST_DURATION_MS });
  });

  it("forwards an action on a success, so an Undo is never dropped", () => {
    const { toast, notify } = harness();
    const onClick = vi.fn();
    notify.success("Lot 4 archived", { action: { label: "Undo", onClick } });
    expect(toast.success).toHaveBeenCalledWith("Lot 4 archived", {
      duration: UNDO_TOAST_DURATION_MS,
      action: { label: "Undo", onClick },
    });
  });

  it("action() offers Undo unless told otherwise", () => {
    const { toast, notify } = harness();
    const onAction = vi.fn();
    notify.action("Lot 4 archived", { onAction });
    notify.action("Lot 5 archived", { onAction, actionLabel: "Restore" });
    expect(toast.success.mock.calls[0]?.[1]).toEqual({
      duration: UNDO_TOAST_DURATION_MS,
      action: { label: "Undo", onClick: onAction },
    });
    expect(toast.success.mock.calls[1]?.[1].action.label).toBe("Restore");
  });

  it("returns the promise it was given", () => {
    const { toast, notify } = harness();
    const promise = Promise.resolve(1);
    const messages = { loading: "Saving", success: "Saved", error: "Couldn't save" };
    expect(notify.promise(promise, messages)).toBe(promise);
    expect(toast.promise).toHaveBeenCalledWith(promise, messages);
  });

  it("dismisses only when a toast has been raised", () => {
    const quiet = harness(false);
    quiet.notify.dismiss("a");
    expect(quiet.toast.dismiss).not.toHaveBeenCalled();
    const raised = harness(true);
    raised.notify.dismiss("a");
    expect(raised.toast.dismiss).toHaveBeenCalledWith("a");
  });

  it("loading() passes the id so success or error can resolve it", () => {
    const { toast, notify } = harness();
    notify.loading("Preparing export", { id: "export" });
    expect(toast.loading).toHaveBeenCalledWith("Preparing export", { id: "export" });
  });
});
