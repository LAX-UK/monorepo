"use client";

import {
  HOME_REFRESH_TICK_MS,
  refreshDueOnFocus,
  refreshDueOnTick,
} from "@/lib/admin/home/home-refresh-plan";
import type { RefreshHomeBlock } from "@/lib/admin/home/home-refresh-result";
import type { HomeUrlState } from "@/lib/admin/home/home-url-state";
import { useRouter } from "next/navigation";
import type * as React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { HomeRefreshProvider } from "./home-refresh-context";

/** A refresh quicker than this is not worth a word in the caption. */
const SLOW_AFTER_MS = 1000;

type Refreshed = { base: React.ReactNode; node: React.ReactNode };

/**
 * One block of Home keeping itself fresh (H25). It asks the server to draw the block again every
 * `everyMs` while the tab is visible, and when the tab comes back after a moment away; nothing
 * runs while the tab is hidden. The new figures replace the old in place, so nothing is drawn as a
 * skeleton and nothing moves; a failed refresh keeps what is on screen and the caption says so.
 * One timer per block, cleared when the block goes away.
 */
export function HomeRefreshZone({
  blockId,
  state,
  everyMs,
  nowMs,
  refresh,
  children,
}: {
  blockId: string;
  state: HomeUrlState;
  everyMs: number;
  /** The server's clock when the page was drawn, so the first render matches the server's. */
  nowMs: number;
  refresh: RefreshHomeBlock;
  /** The block as the page drew it. */
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [fresh, setFresh] = useState<Refreshed | null>(null);
  const [now, setNow] = useState(nowMs);
  const [failed, setFailed] = useState(false);
  const [slow, setSlow] = useState(false);
  const lastAt = useRef<number | null>(null);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  // What the page last drew: a navigation (a new period) hands the zone new children, and a
  // refresh that began for the old ones must not land on the new.
  const base = useRef(children);
  base.current = children;

  const run = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    const asked = base.current;
    const slowTimer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    try {
      const result = await refresh(blockId, state);
      if (!mounted.current || asked !== base.current) return;
      lastAt.current = Date.now();
      if (result.status === "ready") {
        setFresh({ base: asked, node: result.node });
        setFailed(false);
      } else if (result.status === "failed") {
        setFailed(true);
      } else if (result.status === "signedOut") {
        router.refresh();
      }
    } catch {
      if (mounted.current && asked === base.current) {
        lastAt.current = Date.now();
        setFailed(true);
      }
    } finally {
      clearTimeout(slowTimer);
      inFlight.current = false;
      if (mounted.current) setSlow(false);
    }
  }, [blockId, refresh, router, state]);

  useEffect(() => {
    mounted.current = true;
    lastAt.current ??= Date.now();
    let timer: ReturnType<typeof setInterval> | undefined;
    const stop = () => {
      if (timer !== undefined) clearInterval(timer);
      timer = undefined;
    };
    const onTick = () => {
      const at = Date.now();
      setNow(at);
      if (refreshDueOnTick(everyMs, lastAt.current ?? at, at)) void run();
    };
    const start = () => {
      timer ??= setInterval(onTick, HOME_REFRESH_TICK_MS);
    };
    // Hidden: stop the timer. Visible again: look at once, then carry on.
    const onAttention = () => {
      if (document.hidden) {
        stop();
        return;
      }
      const at = Date.now();
      setNow(at);
      if (refreshDueOnFocus(lastAt.current ?? at, at)) void run();
      start();
    };
    if (!document.hidden) start();
    document.addEventListener("visibilitychange", onAttention);
    window.addEventListener("focus", onAttention);
    return () => {
      mounted.current = false;
      stop();
      document.removeEventListener("visibilitychange", onAttention);
      window.removeEventListener("focus", onAttention);
    };
  }, [everyMs, run]);

  const value = useMemo(
    () => ({ now, failed, slow, retry: () => void run() }),
    [now, failed, slow, run],
  );
  const shown = fresh && fresh.base === children ? fresh.node : children;

  return <HomeRefreshProvider value={value}>{shown}</HomeRefreshProvider>;
}
