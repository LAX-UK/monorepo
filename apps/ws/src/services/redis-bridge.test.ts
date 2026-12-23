import { EventEmitter } from "node:events";
import type { Redis } from "ioredis";
import type { Server, Socket } from "socket.io";
import { describe, expect, it, vi } from "vitest";
import {
  bindSocketIdentity,
  bridgeRedisToSockets,
  disconnectRevokedSockets,
} from "./redis-bridge.js";

describe("Redis socket revocation bridge", () => {
  it("binds authenticated sockets to subject and sid rooms", async () => {
    const join = vi.fn().mockResolvedValue(undefined);
    await bindSocketIdentity({ join } as unknown as Socket, {
      subject: "user-1",
      sid: "sid-1",
    });
    expect(join).toHaveBeenCalledWith(["identity:subject:user-1", "identity:sid:sid-1"]);
  });

  it("disconnects sid matches before the broader subject", () => {
    const disconnectSockets = vi.fn();
    const io = {
      in: vi.fn(() => ({ disconnectSockets })),
    } as unknown as Server;
    disconnectRevokedSockets(io, {
      version: 1,
      subject: "user-1",
      sid: "sid-1",
      reason: "session_revoked",
    });
    expect(io.in).toHaveBeenCalledWith("identity:sid:sid-1");
    expect(disconnectSockets).toHaveBeenCalledWith(true);
  });

  it("disconnects every subject socket for subject-only events and ignores invalid messages", () => {
    let onMessage: ((pattern: string, channel: string, message: string) => void) | undefined;
    const sub = {
      psubscribe: vi.fn().mockResolvedValue(1),
      on: vi.fn(
        (_event: string, handler: (pattern: string, channel: string, message: string) => void) => {
          onMessage = handler;
        },
      ),
    } as unknown as Redis;
    const disconnectSockets = vi.fn();
    const io = {
      in: vi.fn(() => ({ disconnectSockets })),
    } as unknown as Server;
    bridgeRedisToSockets(io, sub);

    onMessage?.(
      "identity:socket-revocation:v1",
      "identity:socket-revocation:v1",
      JSON.stringify({
        version: 1,
        subject: "user-1",
        reason: "credential_change",
      }),
    );
    expect(io.in).toHaveBeenCalledWith("identity:subject:user-1");
    expect(disconnectSockets).toHaveBeenCalledWith(true);

    vi.clearAllMocks();
    onMessage?.(
      "identity:socket-revocation:v1",
      "identity:socket-revocation:v1",
      JSON.stringify({ version: 2, subject: "user-1", reason: "credential_change" }),
    );
    onMessage?.("identity:socket-revocation:v1", "identity:socket-revocation:v1", "{");
    expect(io.in).not.toHaveBeenCalled();
  });
});

const LOT_EVENTS_PATTERN = "lot:*:events";

type MockServer = {
  to: ReturnType<typeof vi.fn>;
};

function createMockIo(): MockServer {
  const emit = vi.fn();
  const to = vi.fn().mockReturnValue({ emit });
  return { to };
}

function createMockSub(): Redis & EventEmitter {
  const sub = new EventEmitter() as Redis & EventEmitter;
  sub.psubscribe = vi.fn().mockResolvedValue(undefined);
  return sub;
}

const lotEnded = {
  type: "lot_ended",
  lotId: "lot-1",
  winnerId: "winner-secret",
  bidId: "bid-secret",
  currentPrice: "900.00",
  status: "ended",
  outcome: "sold",
  hadBids: true,
  // A careless publisher that hands over more than the contract lists:
  buyerLegalEntityId: "account-secret",
};

describe("bridgeRedisToSockets", () => {
  it("emits lotExtended for lot_extended events", () => {
    const io = createMockIo();
    const sub = createMockSub();
    bridgeRedisToSockets(io as never, sub);

    const payload = JSON.stringify({
      type: "lot_extended",
      lotId: "lot-1",
      newEndTime: "2026-06-01T12:00:00.000Z",
    });

    sub.emit("pmessage", LOT_EVENTS_PATTERN, "lot:lot-1:events", payload);

    expect(io.to.mock.results[0]?.value.emit).toHaveBeenCalledWith(
      "lotExtended",
      expect.objectContaining({ newEndTime: "2026-06-01T12:00:00.000Z" }),
    );
  });

  it("emits displayControl to the display room, not the saleroom room", () => {
    const io = createMockIo();
    const sub = createMockSub();
    bridgeRedisToSockets(io as never, sub);

    const payload = JSON.stringify({
      kind: "fair_warning",
      emittedAt: "2026-06-01T12:00:00.000Z",
      saleId: "sale-abc",
    });

    sub.emit("pmessage", "sale:*:display", "sale:sale-abc:display", payload);

    expect(io.to).toHaveBeenCalledWith("display:sale-abc");
    expect(io.to).not.toHaveBeenCalledWith("sale:sale-abc");
    expect(io.to.mock.results[0]?.value.emit).toHaveBeenCalledWith(
      "displayControl",
      expect.objectContaining({ kind: "fair_warning" }),
    );
  });

  it("sends lot.extended to the lot room with the new close", () => {
    const io = createMockIo();
    const sub = createMockSub();
    bridgeRedisToSockets(io as never, sub);

    sub.emit(
      "pmessage",
      LOT_EVENTS_PATTERN,
      "lot:lot-1:events",
      JSON.stringify({
        type: "lot_extended",
        lotId: "lot-1",
        newEndTime: "2026-06-01T12:02:00.000Z",
      }),
    );

    const calls = io.to.mock.results.flatMap((r) => r.value.emit.mock.calls);
    expect(calls).toContainEqual([
      "lot.extended",
      expect.objectContaining({ lotId: "lot-1", extendedUntil: "2026-06-01T12:02:00.000Z" }),
    ]);
  });

  it("sends lot.opened to the lot room, naming only the lot", () => {
    const io = createMockIo();
    const sub = createMockSub();
    bridgeRedisToSockets(io as never, sub);

    sub.emit(
      "pmessage",
      LOT_EVENTS_PATTERN,
      "lot:lot-1:events",
      JSON.stringify({ type: "lot_opened", lotId: "lot-1", openedAt: "2026-06-01T12:00:00.000Z" }),
    );

    expect(io.to).toHaveBeenCalledWith("lot:lot-1");
    const calls = io.to.mock.results.flatMap((r) => r.value.emit.mock.calls);
    expect(calls).toContainEqual([
      "lot.opened",
      { lotId: "lot-1", serverNow: expect.any(String), openedAt: "2026-06-01T12:00:00.000Z" },
    ]);
    // Nothing listens for it under the generic name.
    expect(calls.map(([event]) => event)).toEqual(["lot.opened"]);
  });

  it("sends lot.closed with the result but never the winner", () => {
    const { io, sent } = createRoomIo([]);
    const sub = createMockSub();
    bridgeRedisToSockets(io as never, sub);

    sub.emit("pmessage", LOT_EVENTS_PATTERN, "lot:lot-1:events", JSON.stringify(lotEnded));

    const closed = sent.find((e) => e.event === "lot.closed");
    expect(closed?.payload).toMatchObject({
      lotId: "lot-1",
      result: { outcome: "sold", hammerPrice: "900.00" },
    });
    expect(JSON.stringify(closed)).not.toContain("winner-secret");
  });

  it("sends viewer.outbid only to the displaced bidder's own room", () => {
    const { io, sent } = createRoomIo([]);
    const sub = createMockSub();
    bridgeRedisToSockets(io as never, sub);

    sub.emit(
      "pmessage",
      LOT_EVENTS_PATTERN,
      "lot:lot-1:events",
      JSON.stringify({
        type: "bid_placed",
        lotId: "lot-1",
        currentPrice: "150.00",
        nextBidAmount: "160.00",
        outbidUserId: "prev-winner",
        bid: { id: "b1", bidderId: "u2", amount: "150.00" },
      }),
    );

    const outbid = sent.filter((e) => e.event === "viewer.outbid");
    expect(outbid).toHaveLength(1);
    expect(outbid[0]).toMatchObject({
      to: "user:prev-winner",
      payload: { lotId: "lot-1", nextBidAmount: "160.00" },
    });
  });
});

describe("proxy_cancelled", () => {
  it("goes only to the bidder's own room, never the lot room", () => {
    const { io, sent } = createRoomIo([]);
    const sub = createMockSub();
    bridgeRedisToSockets(io as never, sub);

    sub.emit(
      "pmessage",
      LOT_EVENTS_PATTERN,
      "lot:lot-1:events",
      JSON.stringify({
        type: "proxy_cancelled",
        lotId: "lot-1",
        bidderUserId: "user-9",
        reason: "account_suspended",
      }),
    );

    expect(sent.map((e) => e.to)).toEqual(["user:user-9"]);
    expect(sent[0]?.payload).toMatchObject({ type: "proxy_cancelled", lotId: "lot-1" });
  });
});

type Sent = { to: string; except?: readonly string[]; event: string; payload: unknown };
type FakeSocket = { id: string; data: { userId?: string; canSeeBidders?: boolean } };

/** An io with one lot room of `sockets`, recording what each room or socket was sent. */
function createRoomIo(sockets: FakeSocket[], room = "lot:lot-1") {
  const sent: Sent[] = [];
  const byId = new Map(
    sockets.map((s) => [
      s.id,
      {
        ...s,
        emit: (event: string, payload: unknown) => sent.push({ to: s.id, event, payload }),
      },
    ]),
  );
  const io = {
    to: vi.fn((to: string) => ({
      emit: (event: string, payload: unknown) => sent.push({ to, event, payload }),
      except: (except: readonly string[]) => ({
        emit: (event: string, payload: unknown) => sent.push({ to, except, event, payload }),
      }),
    })),
    in: vi.fn(() => ({ fetchSockets: vi.fn().mockResolvedValue([]) })),
    sockets: {
      adapter: { rooms: new Map([[room, new Set(sockets.map((s) => s.id))]]) },
      sockets: byId,
    },
  };
  return { io, sent };
}

/** What the API publishes when B's bid is answered by A's proxy: A leads, B is displaced. */
const proxyAnswer = {
  type: "bid_placed",
  lotId: "lot-1",
  currentPrice: "120.00",
  nextBidAmount: "130.00",
  outbidUserId: "user-b",
  bidCount: 3,
  bid: {
    id: "bid-a2",
    amount: "120.00",
    placedByUserId: "user-a",
    bidderRef: "ref-a",
    isAutoBid: true,
    autoBidStepAmount: "10.00",
    placedVia: "web",
    // An older or careless publisher that hands over the whole row:
    maxAutoBidAmount: "500.00",
    buyerLegalEntityId: "le-a",
    clerkUserId: "clerk-1",
    telephoneBookingId: "tb-1",
  },
};

const PRIVATE = ["500.00", "le-a", "clerk-1", "tb-1", "maxAutoBidAmount", "buyerLegalEntityId"];

function bidUpdates(sent: Sent[]) {
  return sent.filter((e) => e.event === "bidUpdate");
}

describe("bidUpdate frame per viewer", () => {
  const viewers: FakeSocket[] = [
    { id: "s-anon", data: {} },
    { id: "s-other", data: { userId: "user-c" } },
    { id: "s-leader", data: { userId: "user-a" } },
    { id: "s-outbid", data: { userId: "user-b" } },
    { id: "s-staff", data: { userId: "clerk-9", canSeeBidders: true } },
  ];

  function run() {
    const { io, sent } = createRoomIo(viewers);
    const sub = createMockSub();
    bridgeRedisToSockets(io as never, sub);
    sub.emit("pmessage", LOT_EVENTS_PATTERN, "lot:lot-1:events", JSON.stringify(proxyAnswer));
    return bidUpdates(sent);
  }

  it("sends the room an anonymous frame, without the maximum, accounts or user ids", () => {
    const room = run().filter((e) => e.to === "lot:lot-1");
    expect(room).toHaveLength(1);
    // Everyone who gets their own frame is left out of the room broadcast.
    expect(room[0]?.except).toEqual(["s-leader", "s-outbid", "s-staff"]);
    expect(room[0]?.payload).toStrictEqual({
      type: "bid_placed",
      lotId: "lot-1",
      bid: {
        id: "bid-a2",
        amount: "120.00",
        bidderId: "ref-a",
        bidderRef: "ref-a",
        isViewerOwn: false,
        isAutoBid: true,
        placedVia: "web",
      },
      currentPrice: "120.00",
      nextBidAmount: "130.00",
      bidCount: 3,
    });
    const text = JSON.stringify(room[0]?.payload);
    for (const secret of [...PRIVATE, "user-a", "user-b", "10.00"]) {
      expect(text).not.toContain(secret);
    }
  });

  it("gives no separate frame to an anonymous viewer or another signed-in bidder", () => {
    const direct = run().map((e) => e.to);
    expect(direct).not.toContain("s-anon");
    expect(direct).not.toContain("s-other");
  });

  it("tells the leading bidder the bid is theirs, with their own step but never their maximum", () => {
    const own = run().find((e) => e.to === "s-leader");
    expect(own?.payload).toMatchObject({
      bid: {
        bidderId: "user-a",
        placedByUserId: "user-a",
        isViewerOwn: true,
        autoBidStepAmount: "10.00",
      },
    });
    expect(own?.payload).not.toHaveProperty("outbidUserId");
    const text = JSON.stringify(own?.payload);
    for (const secret of [...PRIVATE, "user-b"]) expect(text).not.toContain(secret);
  });

  it("tells the displaced bidder they were outbid, without naming the leader", () => {
    const outbid = run().find((e) => e.to === "s-outbid");
    expect(outbid?.payload).toMatchObject({
      outbidUserId: "user-b",
      bid: { bidderId: "ref-a", isViewerOwn: false },
    });
    const text = JSON.stringify(outbid?.payload);
    for (const secret of [...PRIVATE, "user-a", "10.00"]) expect(text).not.toContain(secret);
  });

  it("gives staff who run sales the bidder, but still nothing the contract does not list", () => {
    const staff = run().find((e) => e.to === "s-staff");
    expect(staff?.payload).toMatchObject({
      outbidUserId: "user-b",
      bid: { placedByUserId: "user-a", autoBidStepAmount: "10.00" },
    });
    const text = JSON.stringify(staff?.payload);
    for (const secret of PRIVATE) expect(text).not.toContain(secret);
  });

  it("drops a bid message that does not match the contract instead of forwarding it", () => {
    const { io, sent } = createRoomIo(viewers);
    const sub = createMockSub();
    bridgeRedisToSockets(io as never, sub);
    sub.emit(
      "pmessage",
      LOT_EVENTS_PATTERN,
      "lot:lot-1:events",
      JSON.stringify({ ...proxyAnswer, currentPrice: 120 }),
    );
    expect(sent).toEqual([]);
  });

  it("still sends the anonymous frame to the whole room when nobody is concerned", () => {
    const { io, sent } = createRoomIo([{ id: "s-anon", data: {} }]);
    const sub = createMockSub();
    bridgeRedisToSockets(io as never, sub);
    sub.emit("pmessage", LOT_EVENTS_PATTERN, "lot:lot-1:events", JSON.stringify(proxyAnswer));
    const updates = bidUpdates(sent);
    expect(updates).toHaveLength(1);
    expect(updates[0]?.to).toBe("lot:lot-1");
    expect(updates[0]).not.toHaveProperty("except");
  });
});

describe("lotEnded frame per viewer", () => {
  const viewers: FakeSocket[] = [
    { id: "s-anon", data: {} },
    { id: "s-other", data: { userId: "user-c" } },
    { id: "s-winner", data: { userId: "winner-secret" } },
    { id: "s-staff", data: { userId: "clerk-9", canSeeBidders: true } },
  ];

  function run(message: unknown = lotEnded) {
    const { io, sent } = createRoomIo(viewers);
    const sub = createMockSub();
    bridgeRedisToSockets(io as never, sub);
    sub.emit("pmessage", LOT_EVENTS_PATTERN, "lot:lot-1:events", JSON.stringify(message));
    return sent.filter((e) => e.event === "lotEnded");
  }

  it("sends the room a frame that says how the lot ended and names nobody", () => {
    const room = run().filter((e) => e.to === "lot:lot-1");
    expect(room).toHaveLength(1);
    expect(room[0]?.except).toEqual(["s-winner", "s-staff"]);
    expect(room[0]?.payload).toStrictEqual({
      type: "lot_ended",
      lotId: "lot-1",
      winnerId: "unnamed",
      bidId: "unnamed",
      currentPrice: "900.00",
      status: "ended",
      outcome: "sold",
      hadBids: true,
    });
    const text = JSON.stringify(room[0]?.payload);
    for (const secret of ["winner-secret", "bid-secret", "account-secret"]) {
      expect(text).not.toContain(secret);
    }
  });

  it("tells the winner their own win, and staff who run sales, one socket each", () => {
    const own = run().filter((e) => e.to !== "lot:lot-1");
    expect(own.map((e) => e.to).sort()).toEqual(["s-staff", "s-winner"]);
    for (const frame of own) {
      expect(frame.payload).toMatchObject({ winnerId: "winner-secret", bidId: "bid-secret" });
      expect(JSON.stringify(frame.payload)).not.toContain("account-secret");
    }
  });

  it("gives no separate frame to anyone else, signed in or not", () => {
    expect(run().map((e) => e.to)).not.toContain("s-anon");
    expect(run().map((e) => e.to)).not.toContain("s-other");
  });

  it("sends an unsold lot to the whole room alike", () => {
    const frames = run({ ...lotEnded, winnerId: null, bidId: null, outcome: "no_sale" });
    expect(frames.every((e) => !JSON.stringify(e.payload).includes("secret"))).toBe(true);
    expect(frames.every((e) => !JSON.stringify(e.payload).includes("unnamed"))).toBe(true);
  });

  it("drops a message that does not match the contract instead of forwarding it", () => {
    expect(run({ type: "lot_surprise", lotId: "lot-1", winnerId: "winner-secret" })).toEqual([]);
  });
});

describe("saleroomEvent frame", () => {
  it("says how a lot was hammered but never who won it", () => {
    const { io, sent } = createRoomIo([], "sale:sale-1");
    const sub = createMockSub();
    bridgeRedisToSockets(io as never, sub);
    sub.emit(
      "pmessage",
      "sale:*:saleroom",
      "sale:sale-1:saleroom",
      JSON.stringify({
        kind: "hammer",
        saleId: "sale-1",
        lotId: "lot-1",
        lotStatus: "ended",
        lotOutcome: "sold",
        winnerId: "winner-secret",
        actorUserId: "clerk-secret",
        nextLotId: "lot-2",
      }),
    );
    const frame = sent.find((e) => e.event === "saleroomEvent");
    expect(frame?.to).toBe("sale:sale-1");
    expect(frame?.payload).toStrictEqual({
      kind: "hammer",
      saleId: "sale-1",
      lotId: "lot-1",
      lotStatus: "ended",
      lotOutcome: "sold",
      nextLotId: "lot-2",
    });
  });

  it("drops a message that is not a saleroom event", () => {
    const { io, sent } = createRoomIo([], "sale:sale-1");
    const sub = createMockSub();
    bridgeRedisToSockets(io as never, sub);
    sub.emit("pmessage", "sale:*:saleroom", "sale:sale-1:saleroom", "not json at all");
    expect(sent).toEqual([]);
  });
});

describe("lot_history_changed frame", () => {
  const viewers: FakeSocket[] = [
    { id: "s-anon", data: {} },
    { id: "s-user", data: { userId: "user-c" } },
  ];

  it("reaches the whole lot room as a plain lotEvent with only its type and lot", () => {
    const { io, sent } = createRoomIo(viewers);
    const sub = createMockSub();
    bridgeRedisToSockets(io as never, sub);
    sub.emit(
      "pmessage",
      LOT_EVENTS_PATTERN,
      "lot:lot-1:events",
      JSON.stringify({ type: "lot_history_changed", lotId: "lot-1", extra: "secret" }),
    );
    const frames = sent.filter((e) => e.event === "lotEvent");
    expect(frames).toHaveLength(1);
    expect(frames[0]?.to).toBe("lot:lot-1");
    expect(frames[0]?.except).toBeUndefined();
    expect(frames[0]?.payload).toStrictEqual({ type: "lot_history_changed", lotId: "lot-1" });
  });
});
