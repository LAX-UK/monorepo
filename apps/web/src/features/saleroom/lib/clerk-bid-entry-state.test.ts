import {
  type ClerkBidCheckState,
  type ClerkBidEntryState,
  type ClerkBidLimitRefusalState,
  initialClerkBidEntryState,
  reduceClerkBidEntry,
} from "@/features/saleroom/lib/clerk-bid-entry-state";
import { describe, expect, it } from "vitest";

const check = (channel: "paddle" | "telephone", lotId = "lot-1"): ClerkBidCheckState => ({
  channel,
  lotId,
  bidder: "Paddle 142",
  amount: 56000,
  check: {
    amount: "56000.00",
    reference: "5000.00",
    referenceKind: "estimate_high",
    token: null,
    expired: false,
  } as ClerkBidCheckState["check"],
});

const refusal = (channel: "paddle" | "telephone", lotId = "lot-1"): ClerkBidLimitRefusalState => ({
  channel,
  lotId,
  bidder: "Paddle 142",
  amount: 6000,
  message: "No.",
});

const start = () => initialClerkBidEntryState("lot-1");
const run = (
  state: ClerkBidEntryState,
  ...actions: Parameters<typeof reduceClerkBidEntry>[1][]
): ClerkBidEntryState => actions.reduce(reduceClerkBidEntry, state);

describe("reduceClerkBidEntry", () => {
  it("keeps a key for each channel apart", () => {
    const state = run(
      start(),
      { type: "keyed", channel: "paddle", lotId: "lot-1", key: "paddle-key" },
      { type: "keyed", channel: "telephone", lotId: "lot-1", key: "phone-key" },
    );
    expect(state.paddle.key).toBe("paddle-key");
    expect(state.telephone.key).toBe("phone-key");
  });

  it("keeps the first key of an attempt", () => {
    const state = run(
      start(),
      { type: "keyed", channel: "paddle", lotId: "lot-1", key: "first" },
      { type: "keyed", channel: "paddle", lotId: "lot-1", key: "second" },
    );
    expect(state.paddle.key).toBe("first");
  });

  it("ends only the changed channel's attempt, check and refusal", () => {
    const state = run(
      start(),
      { type: "keyed", channel: "paddle", lotId: "lot-1", key: "p" },
      { type: "keyed", channel: "telephone", lotId: "lot-1", key: "t" },
      { type: "asked_check_before_send", check: check("paddle") },
      { type: "entry_changed", channel: "telephone" },
    );
    expect(state.check?.channel).toBe("paddle");
    expect(state.paddle.key).toBe("p");
    expect(state.telephone.key).toBeNull();
    const changed = reduceClerkBidEntry(state, { type: "entry_changed", channel: "paddle" });
    expect(changed.check).toBeNull();
    expect(changed.paddle).toEqual({ attempt: 1, key: null });
  });

  it("shows the check before sending without changing the attempt, so a repeat press keeps its key", () => {
    const state = run(
      start(),
      { type: "keyed", channel: "paddle", lotId: "lot-1", key: "p" },
      { type: "asked_check_before_send", check: check("paddle") },
    );
    expect(state.paddle).toEqual({ attempt: 0, key: "p" });
  });

  it("starts a new attempt when the server asks for the check, a definite answer", () => {
    const state = run(
      start(),
      { type: "keyed", channel: "paddle", lotId: "lot-1", key: "p" },
      { type: "asked_check", check: check("paddle") },
    );
    expect(state.check).not.toBeNull();
    expect(state.paddle).toEqual({ attempt: 1, key: null });
  });

  it("clears the check and refusal when a send starts", () => {
    const state = run(
      start(),
      { type: "refused", refusal: refusal("paddle") },
      { type: "asked_check_before_send", check: check("paddle") },
      { type: "send_started", channel: "paddle", lotId: "lot-1" },
    );
    expect(state.check).toBeNull();
    expect(state.limitRefusal).toBeNull();
  });

  it("starts a new attempt once a bid is placed or refused", () => {
    const keyed = run(start(), { type: "keyed", channel: "paddle", lotId: "lot-1", key: "p" });
    expect(
      reduceClerkBidEntry(keyed, { type: "placed", channel: "paddle", lotId: "lot-1" }).paddle.key,
    ).toBeNull();
    const refused = reduceClerkBidEntry(keyed, { type: "refused", refusal: refusal("paddle") });
    expect(refused.paddle.key).toBeNull();
    expect(refused.limitRefusal).toMatchObject({ channel: "paddle" });
  });

  it("drops everything about the old lot when the lot changes", () => {
    const state = run(
      start(),
      { type: "keyed", channel: "paddle", lotId: "lot-1", key: "p" },
      { type: "asked_check_before_send", check: check("paddle") },
      { type: "lot_changed", lotId: "lot-2" },
    );
    expect(state).toMatchObject({ lotId: "lot-2", check: null, limitRefusal: null });
    expect(state.paddle.key).toBeNull();
    expect(state.telephone.key).toBeNull();
  });

  it("ignores an answer about another lot", () => {
    const state = run(start(), { type: "lot_changed", lotId: "lot-2" });
    expect(run(state, { type: "asked_check", check: check("paddle", "lot-1") })).toBe(state);
    expect(run(state, { type: "asked_check_before_send", check: check("paddle", "lot-1") })).toBe(
      state,
    );
    expect(run(state, { type: "refused", refusal: refusal("paddle", "lot-1") })).toBe(state);
    expect(run(state, { type: "placed", channel: "paddle", lotId: "lot-1" })).toBe(state);
    expect(run(state, { type: "keyed", channel: "paddle", lotId: "lot-1", key: "old" })).toBe(
      state,
    );
    expect(run(state, { type: "send_started", channel: "paddle", lotId: "lot-1" })).toBe(state);
  });

  it("does nothing when the lot is the same", () => {
    const state = start();
    expect(reduceClerkBidEntry(state, { type: "lot_changed", lotId: "lot-1" })).toBe(state);
  });
});
