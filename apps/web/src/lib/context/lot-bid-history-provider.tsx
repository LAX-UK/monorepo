"use client";

import { useLotBidHydrateQuery } from "@/hooks/lot-bid/use-lot-bid-hydrate-query";
import { useLotRealtime } from "@/hooks/use-lot-realtime";
import type { BidHistoryEntry } from "@/lib/bid/bid-history-entry";
import type { LotBidSnapshot } from "@/lib/bid/fetch-lot-bid-snapshot.client";
import {
  type OwnBidInput,
  reduceOnBidUpdate,
  reduceOnOwnBid,
} from "@/lib/bid/lot-bid-history-reducer";
import type { OwnBidEchoGuard } from "@/lib/bid/own-bid-echo-guard";
import { shouldSkipOwnBidEcho } from "@/lib/bid/own-bid-echo-guard";
import {
  LIVE_CONNECTIVITY_COPY,
  lotHydrateNoticeId,
} from "@/lib/connection/live-connectivity-copy";
import { useLiveConnectivityNoticeReporterOptional } from "@/lib/connection/live-connectivity-notice";
import { useOnlineLotLifecycle } from "@/lib/context/online-lot-lifecycle";
import {
  type LotBidHydrateData,
  fetchLotBidHydrate,
  isLiveLotBidHydrate,
  lotBidKeys,
  pendingLotBidHydrate,
} from "@/lib/data/queries/lot-bid";
import { heardIsNewer, readsAsExtended, reconcileEnd } from "@/lib/lot-page/reconcile-end";
import { lotWasSold } from "@/lib/lot/lot-outcome";
import { useQueryCacheState } from "@/lib/query/use-query-cache-state";
import { parseLotExtension } from "@/lib/realtime/lot-extension";
import { announceLotLead } from "@/lib/realtime/lot-lead-signal";
import { parseLotOpened } from "@/lib/realtime/lot-opened";
import { browserClockSync } from "@/lib/time/browser-clock-sync.client";
import type { BidUpdateEvent, LotEndedEvent } from "@auction/types";
import { useQueryClient } from "@tanstack/react-query";
import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

type LotBidHistoryContextValue = {
  /**
   * False until the first live (no-store) read lands. Until then nothing below is the lot's real
   * state: the page draws placeholders, starts no clock and keeps bidding shut (CO-7).
   */
  live: boolean;
  /** The lot's live status, close, winner and result, as last read or heard. */
  snapshot: LotBidSnapshot;
  entries: BidHistoryEntry[];
  currentPrice: string;
  leadingBidderId: string | null;
  /** Latest server-synced reserveMet from snapshot (undefined until first hydrate completes). */
  latestSnapshotReserveMet: boolean | undefined;
  /**
   * Goes up each time the server says the lot's public history reads differently without a new bid
   * (a bidder was given their paddle). Reads keyed by it are taken again.
   */
  historyEpoch: number;
  applyOwnBid: (bid: OwnBidInput) => void;
  setEndedWinner: (winnerId: string | null, currentPrice: string) => void;
  refreshFromServer: (opts?: { silent?: boolean }) => Promise<{
    ok: boolean;
    snapshot?: LotBidSnapshot;
  }>;
};

const LotBidHistoryContext = createContext<LotBidHistoryContextValue | null>(null);

type ProviderProps = {
  lotId: string;
  currentUserId?: string | null;
  children: ReactNode;
};

/** The frame that says the lot's public history reads differently now, though no bid arrived. */
export function isLotHistoryChanged(payload: unknown, lotId: string): boolean {
  if (!payload || typeof payload !== "object") return false;
  const frame = payload as { type?: unknown; lotId?: unknown };
  return frame.type === "lot_history_changed" && frame.lotId === lotId;
}

function hydrateDataToContext(
  data: LotBidHydrateData,
): Omit<
  LotBidHistoryContextValue,
  "applyOwnBid" | "setEndedWinner" | "refreshFromServer" | "historyEpoch"
> {
  return {
    live: isLiveLotBidHydrate(data),
    snapshot: data.snapshot,
    entries: data.entries,
    currentPrice: data.snapshot.currentPrice,
    leadingBidderId: data.leadingBidderId,
    latestSnapshotReserveMet: data.reserveMet,
  };
}

/**
 * Single source of truth for lot bid history and live price on the marketing page. It takes no
 * server state: the page is built from cached reads, so it starts from a placeholder and the
 * first no-store read (then the socket) fills it.
 */
export function LotBidHistoryProvider({ lotId, currentUserId = null, children }: ProviderProps) {
  const queryClient = useQueryClient();
  const onlineLifecycle = useOnlineLotLifecycle();
  const noticeReporter = useLiveConnectivityNoticeReporterOptional();
  const localOwnBidRef = useRef<OwnBidEchoGuard | null>(null);
  const ownBidEchoGuardRef = onlineLifecycle?.ownBidEchoGuardRef ?? localOwnBidRef;

  const initialHydrate = useMemo(() => pendingLotBidHydrate(), []);
  const [historyEpoch, setHistoryEpoch] = useState(0);

  const { refetch } = useLotBidHydrateQuery(lotId, {
    initialData: initialHydrate,
  });
  const hydrateData = useQueryCacheState(lotBidKeys.hydrate(lotId), initialHydrate);

  const patchHydrateCache = useCallback(
    (updater: (prev: LotBidHydrateData) => LotBidHydrateData) => {
      queryClient.setQueryData<LotBidHydrateData>(lotBidKeys.hydrate(lotId), (prev) =>
        updater(prev ?? initialHydrate),
      );
    },
    [queryClient, lotId, initialHydrate],
  );

  /**
   * The latest close this page has applied, and the server's stamp on what it came from (a read's
   * `asOf`, an event's `changedAt`). A read taken after staff moved the close wins over a cached
   * later close; one from before cannot undo it. Unstamped, a live lot's close only moves later.
   */
  const appliedEndRef = useRef<number | null>(null);
  const appliedAtRef = useRef<number | null>(null);
  const noteEnd = useCallback(
    (
      endMs: number,
      status: LotBidSnapshot["status"],
      opts: {
        source?: "snapshot" | "event";
        extendedUntil?: string | null;
        atMs?: number | null;
      } = {},
    ) => {
      const atMs = opts.atMs ?? null;
      const knownAtMs = appliedAtRef.current;
      if (atMs !== null && (knownAtMs === null || atMs > knownAtMs)) appliedAtRef.current = atMs;
      // The first close the page hears is the close, not an extension. A lot that a late bid had
      // already extended before this page loaded still reads as extended, from the first render.
      if (appliedEndRef.current === null) {
        appliedEndRef.current = endMs;
        if (readsAsExtended(endMs, opts.extendedUntil, status)) {
          onlineLifecycle?.seedExtended(endMs);
        } else {
          onlineLifecycle?.setLiveEndTimeMs(endMs);
        }
        return;
      }
      const newer = heardIsNewer(knownAtMs, atMs, opts.source ?? "snapshot");
      const result = reconcileEnd(appliedEndRef.current, endMs, status, newer);
      appliedEndRef.current = result.endMs;
      if (result.extension) {
        onlineLifecycle?.applyExtension({
          endTimeMs: result.endMs,
          addedMs: result.extension.addedMs,
        });
      } else {
        onlineLifecycle?.setLiveEndTimeMs(result.endMs);
      }
    },
    [onlineLifecycle],
  );

  const applyLifecycleFromSnapshot = useCallback(
    (snapshot: LotBidSnapshot) => {
      noteEnd(new Date(snapshot.endTime).getTime(), snapshot.status, {
        extendedUntil: snapshot.extendedUntil ?? null,
        atMs: snapshot.asOf ? Date.parse(snapshot.asOf) : null,
      });
      if (snapshot.status === "ended") {
        // An ended lot carries its result: the winner comes with the status, so the header
        // never reads a sold lot as "No sale" before a realtime event names the winner.
        onlineLifecycle?.setLiveLotEnded({
          winnerId: snapshot.winnerId ?? null,
          noSale: !lotWasSold(snapshot),
        });
      } else {
        onlineLifecycle?.setLiveLotStatus(snapshot.status);
      }
    },
    [onlineLifecycle, noteEnd],
  );

  const live = isLiveLotBidHydrate(hydrateData);
  const leading = Boolean(live && currentUserId && hydrateData.leadingBidderId === currentUserId);
  useEffect(() => {
    // Tells the header's outbid prompt where the bidder stands, so it clears when they lead.
    if (live && currentUserId) announceLotLead({ lotId, leading });
  }, [live, currentUserId, lotId, leading]);
  useEffect(() => {
    // The placeholder is not the lot's state: nothing is applied from it.
    if (!live) return;
    applyLifecycleFromSnapshot(hydrateData.snapshot);
  }, [live, hydrateData.snapshot, applyLifecycleFromSnapshot]);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible" && hydrateData.snapshot.status !== "ended") {
        void refetch();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [refetch, hydrateData.snapshot.status]);

  const applyOwnBid = useCallback(
    (bid: OwnBidInput) => {
      const bidderId = bid.bidderId ?? bid.placedByUserId ?? "";
      ownBidEchoGuardRef.current = {
        bidId: bid.id,
        amount: bid.amount,
        leadingBidderId: bidderId || null,
        at: Date.now(),
      };
      patchHydrateCache((prev) => {
        const nextState = reduceOnOwnBid(
          {
            entries: prev.entries,
            currentPrice: prev.snapshot.currentPrice,
            leadingBidderId: prev.leadingBidderId,
          },
          bid,
        );
        return {
          ...prev,
          entries: nextState.entries,
          leadingBidderId: nextState.leadingBidderId,
          snapshot: {
            ...prev.snapshot,
            currentPrice: nextState.currentPrice,
          },
        };
      });
    },
    [ownBidEchoGuardRef, patchHydrateCache],
  );

  const setEndedWinner = useCallback(
    (winnerId: string | null, currentPrice: string) => {
      patchHydrateCache((prev) => ({
        ...prev,
        leadingBidderId: winnerId,
        snapshot: {
          ...prev.snapshot,
          currentPrice,
          status: "ended",
          winnerId,
          hasWinner: winnerId != null,
        },
      }));
    },
    [patchHydrateCache],
  );

  const refreshFromServerNow = async (opts?: { silent?: boolean }): Promise<{
    ok: boolean;
    snapshot?: LotBidSnapshot;
  }> => {
    const noticeId = lotHydrateNoticeId(lotId);
    const hydrated = await fetchLotBidHydrate(lotId);
    if (!hydrated) {
      if (!opts?.silent) {
        noticeReporter?.reportNotice({
          id: noticeId,
          message: LIVE_CONNECTIVITY_COPY.lotHydrateFailed,
        });
      }
      return { ok: false };
    }

    applyLifecycleFromSnapshot(hydrated.snapshot);
    // The cache keeps the close the page settled on: a read from before a late bid must not
    // move it back, and one taken after staff moved the close forward does.
    const applied = appliedEndRef.current;
    queryClient.setQueryData(
      lotBidKeys.hydrate(lotId),
      applied !== null && applied !== new Date(hydrated.snapshot.endTime).getTime()
        ? { ...hydrated, snapshot: { ...hydrated.snapshot, endTime: new Date(applied) } }
        : hydrated,
    );
    noticeReporter?.clearNotice(noticeId);

    return { ok: true, snapshot: hydrated.snapshot };
  };

  /**
   * Always the latest read, behind one function that never changes: the effects that call it (the
   * "closing" back-off in `lot-time-effects`) must not restart each time the lifecycle moves.
   */
  const refreshRef = useRef(refreshFromServerNow);
  refreshRef.current = refreshFromServerNow;
  const refreshFromServer = useCallback(
    (opts?: { silent?: boolean }) => refreshRef.current(opts),
    [],
  );

  useLotRealtime(lotId, {
    onBidUpdate: (e: BidUpdateEvent) => {
      const skipPriceLeader = shouldSkipOwnBidEcho(
        e,
        ownBidEchoGuardRef.current,
        currentUserId ?? null,
      );
      patchHydrateCache((prev) => {
        const nextState = reduceOnBidUpdate(
          {
            entries: prev.entries,
            currentPrice: prev.snapshot.currentPrice,
            leadingBidderId: prev.leadingBidderId,
          },
          e,
          { skipPriceLeader },
        );
        return {
          ...prev,
          entries: nextState.entries,
          leadingBidderId: nextState.leadingBidderId,
          snapshot: skipPriceLeader
            ? prev.snapshot
            : {
                ...prev.snapshot,
                currentPrice: nextState.currentPrice,
              },
        };
      });
    },
    onLotEnded: (p) => {
      const ev = p as LotEndedEvent;
      // Everyone learns how the lot ended; only the winner's own frame names the buyer.
      const sold = ev.outcome === "sold" || ev.winnerId != null;
      // Whether this person led the lot as it closed, read before the patch clears the leader.
      const cached = queryClient.getQueryData<LotBidHydrateData>(lotBidKeys.hydrate(lotId));
      const wasLeading = Boolean(currentUserId && cached?.leadingBidderId === currentUserId);
      patchHydrateCache((prev) => ({
        ...prev,
        leadingBidderId: ev.winnerId ?? null,
        snapshot: {
          ...prev.snapshot,
          currentPrice: ev.currentPrice,
          status: "ended",
          winnerId: ev.winnerId ?? null,
          hasWinner: sold,
        },
      }));
      // A lot sold to the person leading it, on a frame that names nobody: the signed-in read
      // says whether it is theirs.
      if (sold && ev.winnerId == null && wasLeading) void refetch();
    },
    onLotExtended: (payload) => {
      const extension = parseLotExtension(payload);
      if (!extension) return;
      if (extension.serverNowMs !== null) {
        browserClockSync().observeServerNow(extension.serverNowMs);
      }
      // A close that did not move is one already applied (the event arrives under two names, back
      // to back, so this reads the ref, not the last render). An earlier one is the staff moving the
      // close forward, and an upcoming lot follows staff either way. Before the first live read the
      // page has no close to move; that read brings it.
      if (appliedEndRef.current === null) return;
      if (extension.endTimeMs === appliedEndRef.current) return;
      const status =
        queryClient.getQueryData<LotBidHydrateData>(lotBidKeys.hydrate(lotId))?.snapshot.status ??
        "active";
      noteEnd(extension.endTimeMs, status, {
        source: "event",
        atMs: extension.changedAtMs ?? null,
      });
      const endMs = appliedEndRef.current;
      patchHydrateCache((prev) => ({
        ...prev,
        snapshot: { ...prev.snapshot, endTime: new Date(endMs) },
      }));
    },
    onLotOpened: (payload) => {
      const opened = parseLotOpened(payload);
      if (opened?.serverNowMs != null) browserClockSync().observeServerNow(opened.serverNowMs);
      // Before the first live read the page has no state to move; that read brings it.
      if (appliedEndRef.current === null) return;
      const cached = queryClient.getQueryData<LotBidHydrateData>(lotBidKeys.hydrate(lotId));
      // Only an upcoming lot opens: one already open or ended is never moved back by this event.
      if (cached?.snapshot.status !== "scheduled") return;
      // An event from an older publisher names no close: one read, as for any missed event.
      if (!opened || opened.endTimeMs === null) {
        void refreshFromServer({ silent: true });
        return;
      }
      noteEnd(opened.endTimeMs, "scheduled", { source: "event", atMs: opened.openedAtMs });
      onlineLifecycle?.setLiveLotStatus("active");
      const endMs = appliedEndRef.current;
      patchHydrateCache((prev) => ({
        ...prev,
        snapshot: { ...prev.snapshot, status: "active", endTime: new Date(endMs) },
      }));
    },
    onLotEvent: (payload) => {
      if (isLotHistoryChanged(payload, lotId)) setHistoryEpoch((epoch) => epoch + 1);
    },
    onReconnect: () => {
      void refreshFromServer();
    },
  });

  const value = useMemo(
    (): LotBidHistoryContextValue => ({
      ...hydrateDataToContext(hydrateData),
      historyEpoch,
      applyOwnBid,
      setEndedWinner,
      refreshFromServer,
    }),
    [hydrateData, historyEpoch, applyOwnBid, setEndedWinner, refreshFromServer],
  );

  return <LotBidHistoryContext.Provider value={value}>{children}</LotBidHistoryContext.Provider>;
}

export function useLotBidHistory(): LotBidHistoryContextValue {
  const ctx = useContext(LotBidHistoryContext);
  if (!ctx) {
    throw new Error("useLotBidHistory must be used within LotBidHistoryProvider");
  }
  return ctx;
}

/** Optional accessor when provider may be absent (e.g. tests). */
export function useLotBidHistoryOptional(): LotBidHistoryContextValue | null {
  return useContext(LotBidHistoryContext);
}
