"use client";

import { HomeLotGrid } from "@/components/sections/home/sections/home-lot-grid";
import { useAppSession } from "@/lib/auth/use-app-session";
import type { ForYouRow } from "@/lib/home-sections/for-you";
import { fetchForYouRow } from "@/lib/home-sections/for-you.client";
import { bidSettingsHref } from "@/lib/navigation/settings-links";
import {
  FOR_YOU_RESERVED_HEIGHT,
  MarketingForYouRow,
  forYouHeading,
} from "@auction/marketing-ui/marketing-for-you-row";
import { useEffect, useLayoutEffect, useState } from "react";

const WILL_SHOW_KEY = "bid:for-you:will-show";

function readWillShow(): boolean {
  try {
    return window.localStorage.getItem(WILL_SHOW_KEY) === "1";
  } catch {
    return false;
  }
}

function rememberWillShow(show: boolean): void {
  try {
    window.localStorage.setItem(WILL_SHOW_KEY, show ? "1" : "0");
  } catch {
    // Storage may be blocked; the row then simply appears when it loads.
  }
}

type Load = { status: "idle" } | { status: "loaded"; row: ForYouRow | null };

/**
 * The "For you" row (spec H11). It lives outside the cached page: a signed-out visitor fetches
 * nothing and sees nothing (the page is identical to before, with no space kept), and a signed-in
 * buyer without a qualifying interest gets nothing either. Room is kept while loading only for a
 * browser whose last answer was a row, so visitors and buyers without a row never see a gap.
 */
export function HomeForYou({ watchedLotIds }: { watchedLotIds: readonly string[] }) {
  const { user, pending } = useAppSession();
  const userId = user?.id ?? null;
  const [load, setLoad] = useState<Load>({ status: "idle" });
  // Whether this browser's last answer was a row: only then is room kept while it loads.
  const [expectRow, setExpectRow] = useState(false);

  useLayoutEffect(() => {
    setExpectRow(Boolean(userId) && readWillShow());
  }, [userId]);

  useEffect(() => {
    if (pending || !userId) {
      setLoad({ status: "idle" });
      return;
    }
    const controller = new AbortController();
    (async () => {
      try {
        const row = await fetchForYouRow(controller.signal);
        rememberWillShow(Boolean(row));
        setLoad({ status: "loaded", row });
      } catch {
        if (!controller.signal.aborted) setLoad({ status: "loaded", row: null });
      }
    })();
    return () => controller.abort();
  }, [pending, userId]);

  if (!userId) return null;
  if (load.status !== "loaded") {
    return expectRow ? (
      <div aria-hidden data-home-section="forYou" className={FOR_YOU_RESERVED_HEIGHT} />
    ) : null;
  }
  if (!load.row) return null;
  const { department, lots } = load.row;
  return (
    <div data-home-section="forYou" data-testid="home-for-you">
      <MarketingForYouRow
        department={department}
        changeInterestsHref={bidSettingsHref("interests")}
      >
        <HomeLotGrid
          lots={lots}
          label={forYouHeading(department)}
          watch={{ isAuthenticated: true, watchedLotIds }}
        />
      </MarketingForYouRow>
    </div>
  );
}
