import {
  SOCKET_REVOCATION_CHANNEL_V1,
  type SocketRevocationPayloadV1,
  parseSocketRevocationPayloadV1,
} from "@auction/identity-contracts";
import { captureBackgroundError } from "@auction/observability";
import {
  type LotRealtimeBidPlacedPublic,
  type LotRealtimeLotEnded,
  bidOwnerUserId,
  bidPlacedFrameForViewer,
  lotEndedFrameForViewer,
  lotLiveDeliveries,
  mayLearnLotWinner,
  parseLotRealtimeRedisMessage,
} from "@auction/validators";
import type { Redis } from "ioredis";
import type { Server, Socket } from "socket.io";

const MAX_REDIS_MESSAGE_BYTES = 32 * 1024;

function subjectRoom(subject: string): string {
  return `identity:subject:${subject}`;
}

function sidRoom(sid: string): string {
  return `identity:sid:${sid}`;
}

export async function bindSocketIdentity(
  socket: Pick<Socket, "join">,
  identity: { subject: string; sid?: string },
): Promise<void> {
  await socket.join([
    subjectRoom(identity.subject),
    ...(identity.sid ? [sidRoom(identity.sid)] : []),
  ]);
}

export function disconnectRevokedSockets(io: Server, payload: SocketRevocationPayloadV1): void {
  if (payload.sid) {
    io.in(sidRoom(payload.sid)).disconnectSockets(true);
    return;
  }
  if (payload.subject) {
    io.in(subjectRoom(payload.subject)).disconnectSockets(true);
  }
}

type ChannelRouter = {
  pattern: string;
  resolveRoom: (channel: string) => string | null;
  emit: (io: Server, room: string, parsed: Record<string, unknown>) => void;
};

function parseJsonMessage(message: string): Record<string, unknown> | null {
  if (message.length > MAX_REDIS_MESSAGE_BYTES) return null;
  try {
    const parsed = JSON.parse(message) as unknown;
    if (typeof parsed !== "object" || parsed === null) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * The lot page's own events (`lot.extended`, `lot.closed`, `viewer.outbid`), sent alongside the
 * price and state events older clients already listen for. An outbid notice goes only to the
 * displaced bidder's personal room.
 */
function deliverLotLiveEvents(
  io: Server,
  lotRoom: string,
  message: unknown,
  now = new Date(),
): void {
  const parsed = parseLotRealtimeRedisMessage(message);
  if (!parsed) return;
  for (const delivery of lotLiveDeliveries(parsed, now)) {
    const target = delivery.audience === "user" ? `user:${delivery.userId}` : lotRoom;
    io.to(target).emit(delivery.event, delivery.payload);
  }
}

/**
 * A public `bid_placed` as each socket in the lot room may see it. The room gets the anonymous
 * frame (amount, channel, per-lot bidder reference); the bidder's own sockets, the displaced
 * bidder's and staff who may see bidders get theirs one by one. The frame is never the published
 * message as is: whatever a publisher puts on the channel, only {@link bidPlacedFrameForViewer}'s
 * fields reach a browser.
 *
 * The tailored sockets are read from this node's room membership. The gateway runs one node with
 * the in-memory adapter; with a cluster adapter, remote sockets would get the anonymous frame.
 */
function emitBidPlaced(io: Server, room: string, message: LotRealtimeBidPlacedPublic): void {
  const owner = bidOwnerUserId(message.bid);
  const tailored: string[] = [];
  const members = io.sockets.adapter.rooms.get(room);
  for (const socketId of members ?? []) {
    const socket = io.sockets.sockets.get(socketId);
    if (!socket) continue;
    const { userId, canSeeBidders } = socket.data;
    const concerned = Boolean(userId && (userId === owner || userId === message.outbidUserId));
    if (!canSeeBidders && !concerned) continue;
    tailored.push(socketId);
    socket.emit(
      "bidUpdate",
      bidPlacedFrameForViewer(message, { userId, canSeeBidders: canSeeBidders === true }),
    );
  }
  const anonymous = bidPlacedFrameForViewer(message, { canSeeBidders: false });
  const target = tailored.length > 0 ? io.to(room).except(tailored) : io.to(room);
  target.emit("bidUpdate", anonymous);
}

/**
 * A `lot_ended` as each socket in the lot room may see it. The room gets the frame without the
 * winner or the winning bid, since signed-out visitors join it; the winner's own sockets and staff
 * who run sales get the full message one by one. The winner learns of the win here, and from the
 * lot read, which names them as the buyer.
 *
 * The tailored sockets are read from this node's room membership, as for {@link emitBidPlaced}.
 */
function emitLotEnded(io: Server, room: string, message: LotRealtimeLotEnded): void {
  const tailored: string[] = [];
  for (const socketId of io.sockets.adapter.rooms.get(room) ?? []) {
    const socket = io.sockets.sockets.get(socketId);
    if (!socket) continue;
    const viewer = {
      userId: socket.data.userId,
      canSeeBidders: socket.data.canSeeBidders === true,
    };
    if (!mayLearnLotWinner(message, viewer)) continue;
    tailored.push(socketId);
    socket.emit("lotEnded", lotEndedFrameForViewer(message, viewer));
  }
  const anonymous = lotEndedFrameForViewer(message, { canSeeBidders: false });
  const target = tailored.length > 0 ? io.to(room).except(tailored) : io.to(room);
  target.emit("lotEnded", anonymous);
}

/** The fields of a saleroom event a browser may receive (`SaleroomRealtimePayload`). */
const SALEROOM_FRAME_FIELDS = [
  "kind",
  "saleId",
  "emittedAt",
  "lotId",
  "nextLotId",
  "lotStatus",
  "lotOutcome",
  "clearedFromBlock",
] as const;

function saleroomFrame(message: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    SALEROOM_FRAME_FIELDS.filter((field) => field in message).map((field) => [
      field,
      message[field],
    ]),
  );
}

const channelRouters: ChannelRouter[] = [
  {
    pattern: "user:*:notifications",
    resolveRoom: (channel) => {
      const userMatch = /^user:(.+):notifications$/.exec(channel);
      return userMatch ? `user:${userMatch[1]}` : null;
    },
    emit: (io, room, parsed) => {
      io.to(room).emit("userNotification", parsed);
    },
  },
  {
    pattern: "sale:*:saleroom",
    resolveRoom: (channel) => {
      const saleRoomMatch = /^sale:(.+):saleroom$/.exec(channel);
      return saleRoomMatch ? `sale:${saleRoomMatch[1]}` : null;
    },
    emit: (io, room, parsed) => {
      // The room is open to signed-out visitors: a hammer says how the lot ended, never who won.
      // Only the fields of `SaleroomRealtimePayload` reach a browser, and only for a message of a
      // known kind.
      if (typeof parsed.kind !== "string") return;
      io.to(room).emit("saleroomEvent", saleroomFrame(parsed));
    },
  },
  {
    pattern: "sale:*:display",
    resolveRoom: (channel) => {
      const displayMatch = /^sale:(.+):display$/.exec(channel);
      return displayMatch ? `display:${displayMatch[1]}` : null;
    },
    emit: (io, room, parsed) => {
      io.to(room).emit("displayControl", parsed);
    },
  },
  {
    pattern: "lot:*:events",
    resolveRoom: (channel) => {
      const match = /^lot:(.+):events$/.exec(channel);
      return match ? `lot:${match[1]}` : null;
    },
    emit: (io, room, parsed) => {
      const message = parseLotRealtimeRedisMessage(parsed);
      if (parsed.type === "bid_placed") {
        // A bid message that does not match the contract is dropped, never forwarded as it came.
        if (!message || message.type !== "bid_placed") return;
        if (!("sealed" in message)) {
          deliverLotLiveEvents(io, room, message);
          emitBidPlaced(io, room, message);
          return;
        }
      }
      // Only a message that matches the contract is forwarded, and only as the contract's fields:
      // a payload the contract does not know could carry anything, so it is dropped.
      if (!message) return;
      const payload = message as Record<string, unknown>;
      if (payload.type === "bid_placed" && payload.sealed === true) {
        void io
          .in(room)
          .fetchSockets()
          .then((socks) => {
            for (const s of socks) {
              if (s.data.isAdmin) s.emit("bidUpdate", payload);
            }
          })
          .catch((err: unknown) => {
            console.error("sealed bid fan-out", err);
            captureBackgroundError("ws-redis-bridge", err, {
              tags: { phase: "sealed-bid-fanout" },
            });
          });
        return;
      }
      deliverLotLiveEvents(io, room, message);
      switch (message.type) {
        case "proxy_cancelled":
          // About one account's own maximum (a suspension can be the reason): only that bidder's
          // sockets hear it, never everyone watching the lot.
          io.to(`user:${message.bidderUserId}`).emit("lotEvent", message);
          return;
        case "lot_extended":
          io.to(room).emit("lotExtended", message);
          return;
        case "lot_ended":
          emitLotEnded(io, room, message);
          return;
        case "lot_history_changed":
          // Names only the lot: an open page reads the history again, so everyone may hear it.
          io.to(room).emit("lotEvent", message);
          return;
        default:
          // `lot_opened` is delivered above as `lot.opened`; no other client listens for it.
          return;
      }
    },
  },
];

/** Subscribes to Redis pub/sub channels published by the API and broadcasts JSON payloads to matching Socket.IO rooms. */
export function bridgeRedisToSockets(io: Server, sub: Redis): void {
  const patterns = [
    SOCKET_REVOCATION_CHANNEL_V1,
    ...channelRouters.map((router) => router.pattern),
  ];
  void sub.psubscribe(...patterns).catch((err: unknown) => {
    console.error("Redis psubscribe error", err);
    captureBackgroundError("ws-redis-bridge", err, { tags: { phase: "psubscribe" } });
  });

  sub.on("pmessage", (_pattern, channel, message) => {
    if (channel === SOCKET_REVOCATION_CHANNEL_V1) {
      const parsed = parseJsonMessage(message);
      const revocation = parsed ? parseSocketRevocationPayloadV1(parsed) : null;
      if (revocation) disconnectRevokedSockets(io, revocation);
      return;
    }
    for (const router of channelRouters) {
      const room = router.resolveRoom(channel);
      if (!room) continue;
      const parsed = parseJsonMessage(message);
      if (parsed) {
        router.emit(io, room, parsed);
      } else {
        router.emit(io, room, { raw: message });
      }
      return;
    }
  });
}
