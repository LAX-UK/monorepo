import { describe, expect, it, vi } from "vitest";
import { type ToastApi, createNotify, notifyOptions } from "./notify-core.js";

function setup() {
  const toast = {
    success: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
    loading: vi.fn(),
    promise: vi.fn(),
    dismiss: vi.fn(),
  };
  const run = vi.fn((action: (t: ToastApi) => void) => action(toast as unknown as ToastApi));
  const runIfRaised = vi.fn((action: (t: ToastApi) => void) =>
    action(toast as unknown as ToastApi),
  );
  return { toast, run, runIfRaised, notify: createNotify({ run, runIfRaised }) };
}

describe("notifyOptions", () => {
  it("uses 5s, or 10s when the toast carries a button", () => {
    expect(notifyOptions(undefined).duration).toBe(5000);
    expect(notifyOptions({ action: { label: "Undo", onClick: () => {} } }).duration).toBe(10_000);
    expect(notifyOptions({ cancel: { label: "Keep", onClick: () => {} } }).duration).toBe(10_000);
  });

  it("lets a passed duration win", () => {
    expect(notifyOptions({ duration: 1234 }).duration).toBe(1234);
    expect(notifyOptions({ duration: 1234 }, { persistent: true }).duration).toBe(1234);
  });

  it("keeps a persistent toast open with a close control", () => {
    expect(notifyOptions(undefined, { persistent: true })).toEqual({
      duration: Number.POSITIVE_INFINITY,
      closeButton: true,
    });
  });

  it("passes through only the options that were given", () => {
    expect(notifyOptions({ description: "d", id: "x" })).toEqual({
      duration: 5000,
      description: "d",
      id: "x",
    });
  });
});

describe("createNotify", () => {
  it("raises success and warning toasts with the kit durations", () => {
    const { toast, notify } = setup();
    notify.success("Lot saved");
    notify.warning("Almost full", { description: "9 of 10" });
    expect(toast.success).toHaveBeenCalledWith("Lot saved", { duration: 5000 });
    expect(toast.warning).toHaveBeenCalledWith("Almost full", {
      duration: 5000,
      description: "9 of 10",
    });
  });

  it("keeps an error until it is closed", () => {
    const { toast, notify } = setup();
    notify.error("Couldn't save the lot");
    expect(toast.error).toHaveBeenCalledWith("Couldn't save the lot", {
      duration: Number.POSITIVE_INFINITY,
      closeButton: true,
    });
  });

  it("passes the id of an info toast so it replaces itself", () => {
    const { toast, notify } = setup();
    notify.info("New bid", { id: "bid-1" });
    expect(toast.info).toHaveBeenCalledWith("New bid", { duration: 5000, id: "bid-1" });
  });

  it("offers Undo by default on an action toast, or the label given", () => {
    const { toast, notify } = setup();
    const onAction = vi.fn();
    notify.action("Archived", { onAction });
    notify.action("Dismissed", { onAction, actionLabel: "Restore" });
    const first = toast.success.mock.calls[0]?.[1];
    expect(first).toMatchObject({ duration: 10_000, action: { label: "Undo", onClick: onAction } });
    expect(toast.success.mock.calls[1]?.[1]).toMatchObject({ action: { label: "Restore" } });
  });

  it("returns the promise it was given and hands it to the toast library", async () => {
    const { toast, notify } = setup();
    const promise = Promise.resolve(1);
    const messages = { loading: "Saving", success: "Saved", error: "Failed" };
    expect(notify.promise(promise, messages)).toBe(promise);
    expect(toast.promise).toHaveBeenCalledWith(promise, messages);
  });

  it("starts a loading toast with only the options given", () => {
    const { toast, notify } = setup();
    notify.loading("Exporting", { id: "exp" });
    expect(toast.loading).toHaveBeenCalledWith("Exporting", { id: "exp" });
  });

  it("dismisses only through runIfRaised, so it never loads the library", () => {
    const { toast, run, runIfRaised, notify } = setup();
    notify.dismiss("exp");
    expect(runIfRaised).toHaveBeenCalledTimes(1);
    expect(run).not.toHaveBeenCalled();
    expect(toast.dismiss).toHaveBeenCalledWith("exp");
  });
});
