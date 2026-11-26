/** The lot opened for bidding (the page-level `lot.opened` event). */
export type LotOpened = {
  /** The lot's close, in epoch milliseconds, when the publisher said. */
  endTimeMs: number | null;
  /** The server's clock when it made the event, when it said. */
  serverNowMs: number | null;
  /** When the lot was made active, when the publisher said. */
  openedAtMs: number | null;
};

function msOf(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

/** Reads a `lot.opened` payload; `null` when it is not an object. */
export function parseLotOpened(payload: unknown): LotOpened | null {
  if (typeof payload !== "object" || payload === null) return null;
  const o = payload as Record<string, unknown>;
  return {
    endTimeMs: msOf(o.endTime),
    serverNowMs: msOf(o.serverNow),
    openedAtMs: msOf(o.openedAt),
  };
}
