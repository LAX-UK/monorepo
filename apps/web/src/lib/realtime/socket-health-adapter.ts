import type { ConnectionStatus, RealtimeHealthPort } from "@/lib/realtime/contracts";
import { getSocket } from "@/lib/socket";
import { browserClockSync } from "@/lib/time/browser-clock-sync.client";

const RTT_EMA_ALPHA = 0.3;
const DEFAULT_PROBE_MS = 5000;
const ACK_TIMEOUT_MS = 2000;
/** Samples further apart than this many probe intervals start the average again. */
const STALE_SAMPLE_INTERVALS = 3;

let singleton: RealtimeHealthPort | null = null;

function parseProbeIntervalMs(): number {
  const raw = process.env.NEXT_PUBLIC_WS_LATENCY_PROBE_MS;
  if (!raw) return DEFAULT_PROBE_MS;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n >= 2000 && n <= 60_000 ? n : DEFAULT_PROBE_MS;
}

function createSocketHealthAdapterImpl(): RealtimeHealthPort {
  const socket = getSocket();
  // The connection came back after a break: measure the server's clock again.
  socket.io.on("reconnect", () => browserClockSync().notifyReconnected());
  // A reconnect after a server close (expired credentials) is not a Manager reconnect, so the
  // event above never fires for it.
  let serverClosed = false;
  socket.on("disconnect", (reason) => {
    serverClosed = reason === "io server disconnect";
  });
  socket.on("connect", () => {
    if (!serverClosed) return;
    serverClosed = false;
    browserClockSync().notifyReconnected();
  });
  const listeners = new Set<(s: ConnectionStatus) => void>();

  let status: ConnectionStatus = {
    state: socket.connected ? "online" : "connecting",
    rttMs: null,
    lastSampleAt: null,
    lastBidPropagationMs: null,
  };

  /** Client clock ahead of server by this many ms (estimate from last probe). */
  let clientAheadMs = 0;
  let rttEmaMs: number | null = null;
  /**
   * Counts connections. A probe belongs to the connection it was sent on: when the socket drops
   * and comes back (a sign-in reconnects it with the new session) a late answer, or a missing
   * one, says nothing about the new connection.
   */
  let connectionEpoch = 0;
  let activeLotId: string | null = null;

  let probeIntervalId: ReturnType<typeof setInterval> | null = null;
  let visibilityHandler: (() => void) | null = null;

  function emit() {
    for (const l of listeners) l({ ...status });
  }

  function setState(partial: Partial<ConnectionStatus>) {
    status = { ...status, ...partial };
    emit();
  }

  function onBidUpdate(payload: unknown) {
    if (!payload || typeof payload !== "object") return;
    const o = payload as Record<string, unknown>;
    const lotId =
      typeof o.lotId === "string" ? o.lotId : typeof o.auctionId === "string" ? o.auctionId : null;
    if (!lotId || !activeLotId || lotId !== activeLotId) return;
    const emittedAt = o.emittedAt;
    if (typeof emittedAt !== "number" || !Number.isFinite(emittedAt)) return;
    const raw = Date.now() - emittedAt;
    const corrected = Math.max(0, raw - clientAheadMs);
    setState({ lastBidPropagationMs: corrected });
  }

  /** A new connection measures from scratch: nothing smoothed on the old one carries over. */
  function startConnection() {
    connectionEpoch += 1;
    rttEmaMs = null;
    clientAheadMs = 0;
    status = { ...status, rttMs: null, lastSampleAt: null };
  }

  function runProbe() {
    if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
    if (!socket.connected) return;

    const clientSentAt = Date.now();
    const t0 = performance.now();
    const epoch = connectionEpoch;

    socket
      .timeout(ACK_TIMEOUT_MS)
      .emit("latencyProbe", { clientNow: clientSentAt }, (err: unknown, ack: unknown) => {
        const t1 = performance.now();
        if (epoch !== connectionEpoch) return;
        if (err) {
          setState({ state: "offline", lastSampleAt: Date.now() });
          return;
        }
        const rttMs = t1 - t0;
        // An average is only worth keeping while it is recent: after a long gap between samples
        // (a hidden tab sends none) the old figure describes a connection that is gone.
        const stale =
          status.lastSampleAt != null &&
          Date.now() - status.lastSampleAt > STALE_SAMPLE_INTERVALS * parseProbeIntervalMs();
        rttEmaMs =
          rttEmaMs == null || stale
            ? rttMs
            : RTT_EMA_ALPHA * rttMs + (1 - RTT_EMA_ALPHA) * rttEmaMs;

        const ackObj = ack as { ok?: boolean; serverNow?: number } | null;
        const serverNow =
          ackObj && typeof ackObj.serverNow === "number" && Number.isFinite(ackObj.serverNow)
            ? ackObj.serverNow
            : null;

        if (serverNow != null) {
          const midpointClientWall = clientSentAt + rttMs / 2;
          clientAheadMs = midpointClientWall - serverNow;
          // The shared countdown clock checks itself against any server time we hear.
          browserClockSync().observeServerNow(serverNow + rttMs / 2);
        }

        setState({
          state: "online",
          rttMs: rttEmaMs,
          lastSampleAt: Date.now(),
        });
      });
  }

  function startProbes() {
    if (probeIntervalId != null) return;
    const ms = parseProbeIntervalMs();
    probeIntervalId = setInterval(runProbe, ms);
    void runProbe();
  }

  function stopProbes() {
    if (probeIntervalId != null) {
      clearInterval(probeIntervalId);
      probeIntervalId = null;
    }
  }

  socket.on("connect", () => {
    startConnection();
    setState({ state: "online" });
    startProbes();
  });

  socket.on("disconnect", () => {
    stopProbes();
    startConnection();
    setState({ state: "offline" });
  });

  socket.io?.on("reconnect_attempt", () => {
    setState({ state: "connecting" });
  });

  socket.on("bidUpdate", onBidUpdate);

  if (typeof document !== "undefined") {
    visibilityHandler = () => {
      if (document.visibilityState === "visible" && socket.connected) void runProbe();
    };
    document.addEventListener("visibilitychange", visibilityHandler);
  }

  if (socket.connected) startProbes();

  return {
    subscribe(listener) {
      listeners.add(listener);
      listener({ ...status });
      return () => {
        listeners.delete(listener);
      };
    },
    probe() {
      void runProbe();
    },
    setBidPropagationLotId(lotId) {
      activeLotId = lotId;
    },
  };
}

/** Shared health port bound to the singleton Socket.IO client. */
export function createSocketHealthAdapter(): RealtimeHealthPort {
  if (!singleton) singleton = createSocketHealthAdapterImpl();
  return singleton;
}

/** Clears singleton so the next `createSocketHealthAdapter()` attaches a fresh listener graph (Vitest). */
export function resetSocketHealthAdapterForTests(): void {
  singleton = null;
}
