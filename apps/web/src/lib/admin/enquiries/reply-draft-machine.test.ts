import type { ReplyDraftView } from "@/lib/data/http/admin-enquiries.schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createReplyDraftMachine } from "./reply-draft-machine";

const SAM = { name: "Sam", savedAt: "2026-12-12T10:58:00.000Z" };
const view = (body: string | null, others = [SAM]): ReplyDraftView => ({
  draft: body === null ? null : { body, savedAt: "2026-12-12T11:00:00.000Z" },
  others,
});
const accepted = (body: string | null, others = [SAM]) => ({
  ok: true as const,
  data: view(body, others),
});
const refused = (status: number | undefined) => ({
  ok: false as const,
  error: "refused",
  ...(status !== undefined ? { status } : {}),
});

const NOTHING = { body: "", savedAt: null, others: [] };

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("reply draft machine", () => {
  it("starts idle with no draft, and 'saved' when one was kept", () => {
    const save = vi.fn();
    expect(createReplyDraftMachine({ save }, NOTHING).getState().status).toBe("idle");
    const restored = createReplyDraftMachine(
      { save },
      { body: "Hello", savedAt: "2026-12-12T10:00:00.000Z", others: [SAM] },
    ).getState();
    expect(restored).toEqual({
      status: "saved",
      savedAt: "2026-12-12T10:00:00.000Z",
      others: [SAM],
      refusal: null,
    });
    expect(save).not.toHaveBeenCalled();
  });

  it("saves one second after typing stops, once for a burst of typing", async () => {
    const save = vi.fn().mockResolvedValue(accepted("Hello there"));
    const machine = createReplyDraftMachine({ save }, NOTHING);
    machine.edit("H");
    machine.edit("Hello");
    // Typing alone says nothing new; "saving" is a save actually on its way.
    expect(machine.getState().status).toBe("idle");
    await vi.advanceTimersByTimeAsync(900);
    machine.edit("Hello there");
    await vi.advanceTimersByTimeAsync(900);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith("Hello there");
    expect(machine.getState()).toEqual({
      status: "saved",
      savedAt: "2026-12-12T11:00:00.000Z",
      others: [SAM],
      refusal: null,
    });
  });

  it("is saving only while a save is on its way, and keeps 'saved' before that", async () => {
    let release: (value: ReturnType<typeof accepted>) => void = () => {};
    const save = vi.fn().mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const machine = createReplyDraftMachine(
      { save },
      { body: "Kept", savedAt: "2026-12-12T10:00:00.000Z", others: [] },
    );
    machine.edit("Kept and more");
    expect(machine.getState().status).toBe("saved");
    await vi.advanceTimersByTimeAsync(1000);
    expect(machine.getState().status).toBe("saving");
    release(accepted("Kept and more"));
    await vi.advanceTimersByTimeAsync(0);
    expect(machine.getState().status).toBe("saved");
  });

  it("does not save text the server already holds", async () => {
    const save = vi.fn();
    const machine = createReplyDraftMachine(
      { save },
      { body: "Kept", savedAt: "2026-12-12T10:00:00.000Z", others: [] },
    );
    machine.edit("Kept");
    await vi.advanceTimersByTimeAsync(5000);
    expect(save).not.toHaveBeenCalled();
    expect(machine.getState().status).toBe("saved");
  });

  it("goes back to idle when the text is cleared and the server has dropped the draft", async () => {
    const save = vi.fn().mockResolvedValue(accepted(null));
    const machine = createReplyDraftMachine(
      { save },
      { body: "Kept", savedAt: "2026-12-12T10:00:00.000Z", others: [] },
    );
    machine.edit("");
    await vi.advanceTimersByTimeAsync(1000);
    expect(save).toHaveBeenCalledWith("");
    expect(machine.getState()).toMatchObject({ status: "idle", savedAt: null });
  });

  it("says not saved when the save fails, keeps going, and retries slower each time", async () => {
    const save = vi
      .fn()
      .mockResolvedValueOnce(refused(503))
      .mockResolvedValueOnce(refused(503))
      .mockResolvedValueOnce(accepted("Hello"));
    const machine = createReplyDraftMachine({ save }, NOTHING);
    machine.edit("Hello");
    await vi.advanceTimersByTimeAsync(1000);
    expect(machine.getState().status).toBe("not_saved");
    // First retry after 2 seconds.
    await vi.advanceTimersByTimeAsync(1999);
    expect(save).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(save).toHaveBeenCalledTimes(2);
    expect(machine.getState().status).toBe("not_saved");
    // Second retry after 5 seconds.
    await vi.advanceTimersByTimeAsync(4999);
    expect(save).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(save).toHaveBeenCalledTimes(3);
    expect(machine.getState().status).toBe("saved");
  });

  it("treats a call that throws or never got an answer as a failed save", async () => {
    const save = vi
      .fn()
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce(accepted("a"));
    const machine = createReplyDraftMachine({ save }, NOTHING);
    machine.edit("a");
    await vi.advanceTimersByTimeAsync(1000);
    expect(machine.getState().status).toBe("not_saved");
    await vi.advanceTimersByTimeAsync(2000);
    expect(machine.getState().status).toBe("saved");
  });

  it("keeps saying not saved while typing goes on, then tries the new text at once after a pause", async () => {
    const save = vi
      .fn()
      .mockResolvedValueOnce(refused(500))
      .mockResolvedValueOnce(accepted("Hello world"));
    const machine = createReplyDraftMachine({ save }, NOTHING);
    machine.edit("Hello");
    await vi.advanceTimersByTimeAsync(1000);
    expect(machine.getState().status).toBe("not_saved");
    machine.edit("Hello world");
    expect(machine.getState().status).toBe("not_saved");
    await vi.advanceTimersByTimeAsync(1000);
    expect(save).toHaveBeenLastCalledWith("Hello world");
    expect(machine.getState().status).toBe("saved");
  });

  it.each([
    [403, undefined, { kind: "forbidden" }],
    [404, undefined, { kind: "not_found" }],
    [409, "enquiry_closed", { kind: "closed" }],
    [409, "enquiry_erased", { kind: "erased" }],
  ])(
    "does not retry a refusal that will not change (%i %s), and keeps why",
    async (status, errorCode, refusal) => {
      const save = vi.fn().mockResolvedValue({ ...refused(status), errorCode });
      const machine = createReplyDraftMachine({ save }, NOTHING);
      machine.edit("Hello");
      await vi.advanceTimersByTimeAsync(120_000);
      expect(save).toHaveBeenCalledTimes(1);
      expect(machine.getState()).toMatchObject({ status: "not_saved", refusal });
      // More typing does not try again either: nothing would change.
      machine.edit("Hello again");
      await vi.advanceTimersByTimeAsync(120_000);
      expect(save).toHaveBeenCalledTimes(1);
      expect(machine.unsaved()).toBeNull();
    },
  );

  it("takes a 400 as too long: not saved, no retry by itself, but the next typing tries again", async () => {
    const save = vi
      .fn()
      .mockResolvedValueOnce({ ...refused(400), error: "Too long" })
      .mockResolvedValueOnce(accepted("short"));
    const machine = createReplyDraftMachine({ save }, NOTHING);
    machine.edit("a very long text");
    await vi.advanceTimersByTimeAsync(120_000);
    expect(save).toHaveBeenCalledTimes(1);
    expect(machine.getState()).toMatchObject({
      status: "not_saved",
      refusal: { kind: "validation" },
    });
    machine.edit("short");
    expect(machine.getState().refusal).toBeNull();
    await vi.advanceTimersByTimeAsync(1000);
    expect(machine.getState()).toMatchObject({ status: "saved", refusal: null });
  });

  it("keeps no refusal for a failure that is tried again (5xx, 429)", async () => {
    const save = vi.fn().mockResolvedValue(refused(429));
    const machine = createReplyDraftMachine({ save }, NOTHING);
    machine.edit("Hello");
    await vi.advanceTimersByTimeAsync(1000);
    expect(machine.getState()).toMatchObject({ status: "not_saved", refusal: null });
  });

  it("settle stops the timer and waits for a save on its way; nothing is saved after it", async () => {
    let release: (value: ReturnType<typeof accepted>) => void = () => {};
    const save = vi.fn().mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const machine = createReplyDraftMachine({ save }, NOTHING);
    machine.edit("Hello");
    await vi.advanceTimersByTimeAsync(1000);
    machine.edit("Hello world");
    const settled = vi.fn();
    void machine.settle().then(settled);
    await vi.advanceTimersByTimeAsync(10);
    expect(settled).not.toHaveBeenCalled();
    release(accepted("Hello"));
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(save).toHaveBeenCalledTimes(1);
    expect(machine.unsaved()).toBeNull();
    // Typing again (the send failed) takes it up.
    save.mockResolvedValue(accepted("Hello world"));
    machine.edit("Hello world");
    await vi.advanceTimersByTimeAsync(1000);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("says what is unsaved, for saving on the way out", async () => {
    const save = vi.fn().mockResolvedValue(accepted("Hello"));
    const machine = createReplyDraftMachine({ save }, NOTHING);
    expect(machine.unsaved()).toBeNull();
    machine.edit("Hello");
    expect(machine.unsaved()).toBe("Hello");
    await machine.flush();
    expect(machine.unsaved()).toBeNull();
  });

  it("saves only one at a time and ends with the last text typed", async () => {
    let release: (value: ReturnType<typeof accepted>) => void = () => {};
    const save = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = resolve;
          }),
      )
      .mockResolvedValueOnce(accepted("Hello world"));
    const machine = createReplyDraftMachine({ save }, NOTHING);
    machine.edit("Hello");
    await vi.advanceTimersByTimeAsync(1000);
    machine.edit("Hello world");
    await vi.advanceTimersByTimeAsync(1000);
    expect(save).toHaveBeenCalledTimes(1);
    release(accepted("Hello"));
    await vi.advanceTimersByTimeAsync(1000);
    expect(save).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenLastCalledWith("Hello world");
    expect(machine.getState().status).toBe("saved");
  });

  it("flush saves what is pending now and resolves when the server holds it", async () => {
    const save = vi.fn().mockResolvedValue(accepted("Hello"));
    const machine = createReplyDraftMachine({ save }, NOTHING);
    machine.edit("Hello");
    await machine.flush();
    expect(save).toHaveBeenCalledTimes(1);
    expect(machine.getState().status).toBe("saved");
    // Nothing pending: nothing more to do.
    await machine.flush();
    await vi.advanceTimersByTimeAsync(5000);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("starts again from nothing once the reply is sent, ignoring a save still on its way", async () => {
    let release: (value: ReturnType<typeof accepted>) => void = () => {};
    const save = vi.fn().mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const machine = createReplyDraftMachine({ save }, NOTHING);
    machine.edit("Hello");
    await vi.advanceTimersByTimeAsync(1000);
    machine.reset();
    release(accepted("Hello"));
    await vi.advanceTimersByTimeAsync(10);
    expect(machine.getState()).toMatchObject({ status: "idle", savedAt: null });
    // The empty box after the send is not something to save.
    machine.edit("");
    await vi.advanceTimersByTimeAsync(5000);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("updates who else is writing from a check-in", () => {
    const machine = createReplyDraftMachine({ save: vi.fn() }, NOTHING);
    const listener = vi.fn();
    machine.subscribe(listener);
    machine.setOthers([SAM]);
    expect(machine.getState().others).toEqual([SAM]);
    expect(listener).toHaveBeenCalled();
  });

  it("cancelTimers only stops the timer: the machine saves again once typing resumes", async () => {
    const save = vi.fn().mockResolvedValue(accepted("a"));
    const machine = createReplyDraftMachine({ save }, NOTHING);
    machine.edit("a");
    machine.cancelTimers();
    await vi.advanceTimersByTimeAsync(5000);
    expect(save).not.toHaveBeenCalled();
    machine.edit("a");
    await vi.advanceTimersByTimeAsync(1000);
    expect(save).toHaveBeenCalledTimes(1);
  });
});
