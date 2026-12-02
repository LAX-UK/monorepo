"use client";

import {
  type ReactNode,
  type RefObject,
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  LotQuickLookLiveOptions,
  LotQuickLookOpenOptions,
  LotQuickLookSession,
  LotQuickLookVM,
} from "./types";

type LotQuickLookContextValue = {
  session: LotQuickLookSession | null;
  open: boolean;
  openQuickLook: (
    vm: LotQuickLookVM,
    options: LotQuickLookOpenOptions,
    returnFocusRef?: RefObject<HTMLElement | null>,
  ) => void;
  closeQuickLook: () => void;
  setDeckIndex: (index: number) => void;
  /**
   * Hands an open quick look what its opener learned since (the viewer read arriving, sign-in,
   * saved lots), so its action and Watch follow. Compared by value, so re-renders do nothing.
   */
  syncOptions: (lotId: string, live: LotQuickLookLiveOptions) => void;
  /**
   * Lots saved or unsaved from the quick look this visit (lot id to watching). The opener's saved
   * list was read before; these say what the viewer has done since, so a lot shows its real state
   * when the deck comes back to it.
   */
  watchChanges: ReadonlyMap<string, boolean>;
  recordWatching: (lotId: string, watching: boolean) => void;
  returnFocusRef: RefObject<HTMLElement | null>;
};

const LotQuickLookContext = createContext<LotQuickLookContextValue | null>(null);

function resolveDeckVm(
  options: LotQuickLookOpenOptions,
  deckIndex: number,
  fallback: LotQuickLookVM,
): LotQuickLookVM {
  const deck = options.deck;
  if (!deck?.length) return fallback;
  const clamped = Math.max(0, Math.min(deckIndex, deck.length - 1));
  return deck[clamped] ?? fallback;
}

function sameViewer(
  a: LotQuickLookOpenOptions["bidViewer"],
  b: LotQuickLookOpenOptions["bidViewer"],
): boolean {
  if (a == null || b == null) return a === b;
  return (
    a.signedIn === b.signedIn &&
    a.register?.href === b.register?.href &&
    a.register?.label === b.register?.label
  );
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

/**
 * The opener re-renders often and rebuilds these each time; only a change in what they say (the
 * viewer read answering, a sign-in, a lot saved, the viewer losing or gaining the right to take
 * part) updates the open quick look.
 */
function sameLiveOptions(prev: LotQuickLookOpenOptions, live: LotQuickLookLiveOptions): boolean {
  return (
    // An opener with no viewer read leaves the quick look's own viewer as it is.
    (live.bidViewer === undefined || sameViewer(prev.bidViewer, live.bidViewer)) &&
    // Likewise an opener that does not say whether the viewer may take part.
    (live.bidOffered === undefined || prev.bidOffered === live.bidOffered) &&
    prev.isAuthenticated === live.isAuthenticated &&
    sameIds(prev.watchedLotIds, live.watchedLotIds)
  );
}

/** The opener's saved lots, with what the viewer saved or unsaved from the quick look since. */
export function watchedLotIdsWithChanges(
  watchedLotIds: readonly string[],
  changes: ReadonlyMap<string, boolean>,
): readonly string[] {
  if (changes.size === 0) return watchedLotIds;
  const ids = new Set(watchedLotIds);
  for (const [lotId, watching] of changes) {
    if (watching) ids.add(lotId);
    else ids.delete(lotId);
  }
  return [...ids];
}

export function LotQuickLookProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [session, setSession] = useState<LotQuickLookSession | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const [watchChanges, setWatchChanges] = useState<ReadonlyMap<string, boolean>>(() => new Map());

  const openQuickLook = useCallback(
    (
      vm: LotQuickLookVM,
      options: LotQuickLookOpenOptions,
      triggerRef?: RefObject<HTMLElement | null>,
    ) => {
      returnFocusRef.current = triggerRef?.current ?? null;
      const deckIndex = options.deckIndex ?? 0;
      setSession({
        vm: resolveDeckVm(options, deckIndex, vm),
        options,
        deckIndex,
      });
      setOpen(true);
    },
    [],
  );

  const closeQuickLook = useCallback(() => {
    setOpen(false);
  }, []);

  const setDeckIndex = useCallback((index: number) => {
    setSession((prev) => {
      if (!prev) return prev;
      const vm = resolveDeckVm(prev.options, index, prev.vm);
      return { ...prev, deckIndex: index, vm };
    });
  }, []);

  const syncOptions = useCallback((lotId: string, live: LotQuickLookLiveOptions) => {
    setSession((prev) => {
      if (!prev || prev.vm.id !== lotId || sameLiveOptions(prev.options, live)) return prev;
      return { ...prev, options: { ...prev.options, ...live } };
    });
  }, []);

  const recordWatching = useCallback((lotId: string, watching: boolean) => {
    setWatchChanges((prev) =>
      prev.get(lotId) === watching ? prev : new Map(prev).set(lotId, watching),
    );
  }, []);

  const value = useMemo(
    () => ({
      session,
      open,
      openQuickLook,
      closeQuickLook,
      setDeckIndex,
      syncOptions,
      watchChanges,
      recordWatching,
      returnFocusRef,
    }),
    [
      session,
      open,
      openQuickLook,
      closeQuickLook,
      setDeckIndex,
      syncOptions,
      watchChanges,
      recordWatching,
    ],
  );

  return <LotQuickLookContext.Provider value={value}>{children}</LotQuickLookContext.Provider>;
}

export function useLotQuickLook(): LotQuickLookContextValue {
  const ctx = useContext(LotQuickLookContext);
  if (!ctx) {
    throw new Error("useLotQuickLook must be used within LotQuickLookProvider");
  }
  return ctx;
}

/** Safe hook for optional provider (returns null outside marketing shell). */
export function useLotQuickLookOptional(): LotQuickLookContextValue | null {
  return useContext(LotQuickLookContext);
}
