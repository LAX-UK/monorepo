import { act, renderHook } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ReplyDraftActions, useReplyDraft } from "./use-reply-draft";

const view = (body: string | null) => ({
  ok: true as const,
  data: { draft: body === null ? null : { body, savedAt: "2026-12-12T11:00:00.000Z" }, others: [] },
});

const save = vi.fn();
const read = vi.fn();
const api = { save, read } as unknown as ReplyDraftActions;

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  save.mockImplementation(async (_id: string, body: string) => view(body));
  read.mockResolvedValue(view(null));
});
afterEach(() => vi.useRealTimers());

const props = (text: string) => ({
  enquiryId: "e-1",
  text,
  phase: "editing" as const,
  queued: false,
  active: true,
  initial: null,
  api,
});

describe("useReplyDraft", () => {
  it("saves as the person types, also under StrictMode (effects run, clean up and run again)", async () => {
    const { rerender, result } = renderHook((p) => useReplyDraft(p), {
      initialProps: props(""),
      wrapper: StrictMode,
    });
    rerender(props("Hello"));
    await act(async () => void (await vi.advanceTimersByTimeAsync(1000)));
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith("e-1", "Hello");
    expect(result.current.state.status).toBe("saved");
    rerender(props("Hello again"));
    await act(async () => void (await vi.advanceTimersByTimeAsync(1000)));
    expect(save).toHaveBeenLastCalledWith("e-1", "Hello again");
  });

  it("saves what is pending when the page is left, with keepalive", () => {
    const { rerender } = renderHook((p) => useReplyDraft(p), { initialProps: props("") });
    rerender(props("Half a sentence"));
    window.dispatchEvent(new Event("pagehide"));
    expect(save).toHaveBeenCalledWith("e-1", "Half a sentence", { keepalive: true });
  });

  it("saves what is pending when the composer unmounts, once, with keepalive", () => {
    const { rerender, unmount } = renderHook((p) => useReplyDraft(p), {
      initialProps: props(""),
    });
    rerender(props("Half a sentence"));
    unmount();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith("e-1", "Half a sentence", { keepalive: true });
  });

  it("sends nothing on the way out when everything is saved", async () => {
    const { rerender, unmount } = renderHook((p) => useReplyDraft(p), {
      initialProps: props(""),
    });
    rerender(props("Done"));
    await act(async () => void (await vi.advanceTimersByTimeAsync(1000)));
    save.mockClear();
    unmount();
    expect(save).not.toHaveBeenCalled();
  });
});
