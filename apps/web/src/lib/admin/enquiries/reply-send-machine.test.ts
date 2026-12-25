import { describe, expect, it, vi } from "vitest";
import {
  type ReplySendInput,
  type ReplySendOutcome,
  classifyReplyFailure,
  createReplySendMachine,
} from "./reply-send-machine";

const queued: ReplySendOutcome = { ok: true, data: { messageId: "m-1", replayed: false } };
const refused = (
  status: number | undefined,
  errorCode?: string,
  meta?: Record<string, unknown>,
): ReplySendOutcome => ({
  ok: false,
  error: "refused",
  ...(status !== undefined ? { status } : {}),
  ...(errorCode ? { errorCode } : {}),
  ...(meta ? { meta } : {}),
});

function setup(outcomes: Array<ReplySendOutcome | Error>, text = "Thursday at 2pm is booked.") {
  let counter = 0;
  const calls: ReplySendInput[] = [];
  const queue = [...outcomes];
  const machine = createReplySendMachine(
    {
      send: async (input) => {
        calls.push(input);
        const next = queue.shift() ?? queued;
        if (next instanceof Error) throw next;
        return next;
      },
      newMessageId: () => `id-${++counter}`,
      lastSeenMessageId: () => "seen-1",
    },
    text,
  );
  return { machine, calls };
}

async function sendOnce(machine: ReturnType<typeof createReplySendMachine>) {
  machine.requestSend();
  await machine.sendConfirmed();
}

/** A promise settled from outside, for a send that is still on its way. */
function deferred() {
  let resolve: (outcome: ReplySendOutcome) => void = () => {};
  const promise = new Promise<ReplySendOutcome>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("the send state machine", () => {
  it("never sends without the confirmation", async () => {
    const { machine, calls } = setup([]);
    machine.requestSend();
    expect(machine.getState().phase).toBe("confirming");
    expect(calls).toHaveLength(0);
    await machine.sendConfirmed();
    expect(calls).toEqual([
      { messageId: "id-1", lastSeenMessageId: "seen-1", body: "Thursday at 2pm is booked." },
    ]);
  });

  it("clears the text and the id once queued, and says which message", async () => {
    const { machine } = setup([queued]);
    await sendOnce(machine);
    expect(machine.getState()).toMatchObject({
      text: "",
      phase: "editing",
      messageId: null,
      queuedMessageId: "m-1",
      failure: null,
    });
    machine.acknowledgeQueued();
    expect(machine.getState().queuedMessageId).toBeNull();
  });

  it("checks the text before opening the confirmation: empty and over 5,000", () => {
    const empty = setup([], "   ");
    empty.machine.requestSend();
    expect(empty.machine.getState()).toMatchObject({
      phase: "editing",
      failure: { kind: "validation", message: "Write a reply before sending." },
    });
    const long = setup([], "a".repeat(5001));
    long.machine.requestSend();
    expect(long.machine.getState().failure).toMatchObject({ kind: "validation" });
    const exact = setup([], "a".repeat(5000));
    exact.machine.requestSend();
    expect(exact.machine.getState().phase).toBe("confirming");
  });

  it("keeps editing from the confirmation without sending", () => {
    const { machine, calls } = setup([]);
    machine.requestSend();
    machine.keepEditing();
    expect(machine.getState().phase).toBe("editing");
    expect(calls).toHaveLength(0);
  });

  it("ignores a second confirm while one is on its way", async () => {
    const pending = deferred();
    const send = vi.fn(() => pending.promise);
    const machine = createReplySendMachine(
      { send, newMessageId: () => "id-1", lastSeenMessageId: () => null },
      "Hello",
    );
    machine.requestSend();
    const first = machine.sendConfirmed();
    await machine.sendConfirmed();
    expect(machine.getState().phase).toBe("sending");
    pending.resolve(queued);
    await first;
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("does not let the text change while it is sending", async () => {
    const inFlight = deferred();
    const machine = createReplySendMachine(
      {
        send: () => inFlight.promise,
        newMessageId: () => "id-1",
        lastSeenMessageId: () => null,
      },
      "Hello",
    );
    machine.requestSend();
    const pending = machine.sendConfirmed();
    machine.setText("Changed");
    expect(machine.getState().text).toBe("Hello");
    inFlight.resolve(queued);
    await pending;
  });

  describe("failures keep the text", () => {
    const cases: Array<[string, ReplySendOutcome | Error, object]> = [
      ["403 turns the composer view only", refused(403, "reply_forbidden"), { kind: "forbidden" }],
      ["409 closed", refused(409, "enquiry_closed"), { kind: "closed" }],
      ["409 erased", refused(409, "enquiry_erased"), { kind: "erased" }],
      [
        "409 an earlier version with this id was already queued",
        refused(409, "message_id_in_use"),
        { kind: "already_sent" },
      ],
      ["429 too many replies", refused(429, "rate_limited"), { kind: "rate_limited" }],
      ["404 not found", refused(404, "enquiry_not_found"), { kind: "not_found" }],
      ["400 from the server", refused(400), { kind: "validation", message: "refused" }],
      ["500", refused(500), { kind: "network" }],
      ["503 rate limit store down", refused(503, "rate_limit_unavailable"), { kind: "network" }],
      ["no answer at all", refused(undefined), { kind: "network" }],
      ["the call throws", new Error("offline"), { kind: "network" }],
      ["another 4xx", refused(418), { kind: "other" }],
    ];
    for (const [name, outcome, failure] of cases) {
      it(name, async () => {
        const { machine } = setup([outcome]);
        await sendOnce(machine);
        expect(machine.getState()).toMatchObject({
          text: "Thursday at 2pm is booked.",
          phase: "editing",
          failure,
          queuedMessageId: null,
        });
      });
    }
  });

  it("reuses the message id when it tries again after a network failure", async () => {
    const { machine, calls } = setup([refused(503), refused(undefined), queued]);
    await sendOnce(machine);
    expect(machine.getState().failure).toEqual({ kind: "network" });
    await machine.tryAgain();
    expect(machine.getState().failure).toEqual({ kind: "network" });
    await machine.tryAgain();
    expect(calls.map((call) => call.messageId)).toEqual(["id-1", "id-1", "id-1"]);
    expect(calls.map((call) => call.body)).toEqual(Array(3).fill("Thursday at 2pm is booked."));
    expect(machine.getState().queuedMessageId).toBe("m-1");
  });

  it("makes a new id for the next reply after one was queued", async () => {
    const { machine, calls } = setup([queued, queued]);
    await sendOnce(machine);
    machine.setText("A second reply.");
    await sendOnce(machine);
    expect(calls.map((call) => call.messageId)).toEqual(["id-1", "id-2"]);
  });

  it("keeps the id after a refusal that queued nothing, such as too many replies", async () => {
    const { machine, calls } = setup([refused(429, "rate_limited"), queued]);
    await sendOnce(machine);
    await sendOnce(machine);
    expect(calls.map((call) => call.messageId)).toEqual(["id-1", "id-1"]);
  });

  it("only offers Try again for a network failure", async () => {
    const { machine, calls } = setup([refused(429, "rate_limited")]);
    await sendOnce(machine);
    await machine.tryAgain();
    expect(calls).toHaveLength(1);
  });

  it("drops a failure about old text when the person edits", async () => {
    const { machine } = setup([refused(503)]);
    await sendOnce(machine);
    machine.setText("Changed my mind.");
    expect(machine.getState().failure).toBeNull();
  });

  it("keeps the no-permission failure while typing", async () => {
    const { machine } = setup([refused(403)]);
    await sendOnce(machine);
    machine.setText("More");
    expect(machine.getState().failure).toEqual({ kind: "forbidden" });
  });

  it("makes a new id when the id was taken by another send, and says an earlier version was sent", async () => {
    const { machine, calls } = setup([refused(409, "message_id_in_use"), queued]);
    await sendOnce(machine);
    expect(machine.getState()).toMatchObject({
      failure: { kind: "already_sent" },
      text: "Thursday at 2pm is booked.",
      messageId: null,
    });
    await sendOnce(machine);
    expect(calls.map((call) => call.messageId)).toEqual(["id-1", "id-2"]);
  });

  it("keeps the already-sent warning while the person types, unlike other failures", async () => {
    const { machine } = setup([refused(409, "message_id_in_use")]);
    await sendOnce(machine);
    machine.setText("A different answer.");
    expect(machine.getState().failure).toEqual({ kind: "already_sent" });
  });

  describe("the thread changed", () => {
    it("opens the conflict with the newest message and keeps the text", async () => {
      const { machine } = setup([refused(409, "thread_changed", { newestMessageId: "new-9" })]);
      await sendOnce(machine);
      expect(machine.getState()).toMatchObject({
        phase: "conflict",
        conflict: { newestMessageId: "new-9" },
        text: "Thursday at 2pm is booked.",
        failure: null,
      });
    });

    it("Send anyway sends the same id against the newest message", async () => {
      const { machine, calls } = setup([
        refused(409, "thread_changed", { newestMessageId: "new-9" }),
        queued,
      ]);
      await sendOnce(machine);
      await machine.sendAnyway();
      expect(calls).toEqual([
        { messageId: "id-1", lastSeenMessageId: "seen-1", body: "Thursday at 2pm is booked." },
        { messageId: "id-1", lastSeenMessageId: "new-9", body: "Thursday at 2pm is booked." },
      ]);
      expect(machine.getState().queuedMessageId).toBe("m-1");
    });

    it("Keep editing goes back to the text, which stays", async () => {
      const { machine, calls } = setup([refused(409, "thread_changed", { newestMessageId: "n" })]);
      await sendOnce(machine);
      machine.keepEditing();
      expect(machine.getState()).toMatchObject({
        phase: "editing",
        conflict: null,
        text: "Thursday at 2pm is booked.",
      });
      expect(calls).toHaveLength(1);
    });

    it("names no newest message when the API gave none (an empty thread)", async () => {
      const { machine } = setup([refused(409, "thread_changed", { newestMessageId: null })]);
      await sendOnce(machine);
      expect(machine.getState().conflict).toEqual({ newestMessageId: null });
    });
  });

  it("tells listeners about every change", async () => {
    const { machine } = setup([queued]);
    const seen: string[] = [];
    const stop = machine.subscribe(() => seen.push(machine.getState().phase));
    await sendOnce(machine);
    stop();
    expect(seen).toEqual(["confirming", "sending", "editing"]);
  });
});

describe("classifyReplyFailure", () => {
  it("treats a 409 reply_not_retryable as a reply that can't be sent again", () => {
    expect(
      classifyReplyFailure({
        ok: false,
        error: "x",
        status: 409,
        errorCode: "reply_not_retryable",
      }),
    ).toEqual({ kind: "retry_not_allowed" });
  });

  it("treats a 409 it does not know as other, not as a closed enquiry", () => {
    expect(classifyReplyFailure({ ok: false, error: "x", status: 409, errorCode: "odd" })).toEqual({
      kind: "other",
    });
  });

  it("waits for beforeSend before the call goes out, each time", async () => {
    const order: string[] = [];
    const machine = createReplySendMachine(
      {
        send: async () => {
          order.push("send");
          return queued;
        },
        newMessageId: () => "id-1",
        lastSeenMessageId: () => null,
        beforeSend: async () => {
          await Promise.resolve();
          order.push("before");
        },
      },
      "Hello",
    );
    await sendOnce(machine);
    expect(order).toEqual(["before", "send"]);
  });

  it("answers a refusal learned elsewhere as a refused send, closing the dialog", () => {
    const { machine } = setup([]);
    machine.requestSend();
    machine.refuse({ kind: "closed" });
    expect(machine.getState()).toMatchObject({ phase: "editing", failure: { kind: "closed" } });
    expect(machine.getState().text).toBe("Thursday at 2pm is booked.");
  });
});
