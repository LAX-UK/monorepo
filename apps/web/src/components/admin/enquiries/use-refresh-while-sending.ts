"use client";

import {
  awaitingOutboxKey,
  nextRefreshDelay,
} from "@/lib/admin/enquiries/enquiry-reply-refresh-schedule";
import type { EnquiryStaffReply } from "@/lib/data/http/admin-enquiries.schema";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";

/**
 * Re-reads the page while a staff reply is still Sending, so the status moves on by itself once
 * the outbox has sent the email. The schedule is `nextRefreshDelay`; it stops when nothing is
 * Sending, after the cap, and on unmount. It waits while the tab is hidden, and never starts a
 * refresh while the last one is still on its way.
 */
export function useRefreshWhileSending(staffReplies: readonly EnquiryStaffReply[]) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  const waitingKey = awaitingOutboxKey(staffReplies);

  // biome-ignore lint/correctness/useExhaustiveDependencies: router is stable; the window restarts only when the waiting set changes
  useEffect(() => {
    if (!waitingKey) return;
    const startedAt = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;

    const stop = () => {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    };
    const schedule = () => {
      stop();
      if (document.visibilityState === "hidden") return;
      const delay = nextRefreshDelay(Date.now() - startedAt);
      if (delay === null) return;
      timer = setTimeout(tick, delay);
    };
    const tick = () => {
      if (!pendingRef.current) startTransition(() => router.refresh());
      schedule();
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") return stop();
      if (nextRefreshDelay(Date.now() - startedAt) !== null) tick();
    };

    schedule();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [waitingKey]);
}
