"use client";

import { type LotLifecycleKind, moneyGt } from "@auction/domain";
import { useEffect, useRef } from "react";

/**
 * The price block, the current bid in it and the value of the closing-time fact (the one with the
 * clock). The cue finds its targets by the price block's aria-label and the figure's type class
 * (`text-lax-28`), not by a prop or a ref, so a change to either markup silently ends the cue.
 * use-lot-feedback.test.tsx renders the real LotPriceBlockView to guard that coupling.
 */
const BLOCK = '[aria-label="Price and bidding"]';
const BID = `${BLOCK} .text-lax-28`;
const CLOCK_VALUE = `${BLOCK} dt:has(svg) + dd`;

/** A late bid marks the closing time at most once in this long, however fast extensions come. */
const CLOCK_MIN_GAP_MS = 5000;

/** The lifecycles of a lot that closes on a clock, the only ones whose new bid gets a cue. */
const TIMED: ReadonlySet<LotLifecycleKind> = new Set(["live", "extended", "closing"]);

/**
 * Starts a tint on the element. Its attribute switches between 1 and 2 with each start, and
 * lot-feedback.css runs one animation for 1 and an identical one under another name for 2, so a
 * second start restarts the fade without a timer or a new element. The tint itself is CSS
 * (opacity over the highlight token) and is off under reduced motion.
 */
function tint(selector: string, attribute: string): void {
  const el = document.querySelector(selector);
  if (el) el.setAttribute(attribute, el.getAttribute(attribute) === "1" ? "2" : "1");
}

/**
 * The lot page's two quiet cues, after the page has the lot's real state. The first reading is
 * only a baseline, so loading the page never marks anything.
 *
 * - A new, higher bid from someone else on a timed lot tints the current bid. Never the viewer's
 *   own bid (they lead), never a lower price, and never a lot that is not timed. The baseline
 *   follows every reading, so a retraction then a bid back up tints only the part above the new low.
 * - A late bid that moves the close tints the closing time.
 *
 * It lives in the lazy time effects, so none of it is in the page's first JavaScript. It sets an
 * attribute on elements the page already draws and never changes their text: the live region and
 * the figure itself stay the source of truth.
 */
export function useLotFeedback(input: {
  live: boolean;
  lifecycle: LotLifecycleKind;
  price: string;
  /** The viewer is the one leading the lot. */
  leading: boolean;
  extensions: number;
}): void {
  const { live, lifecycle, price, leading, extensions } = input;
  const lastPrice = useRef<string | null>(null);
  const lastExtensions = useRef<number | null>(null);
  const lastClockAt = useRef(Number.NEGATIVE_INFINITY);
  const timed = TIMED.has(lifecycle);

  useEffect(() => {
    if (!live) return;
    const before = lastPrice.current;
    lastPrice.current = price;
    // Only a strictly higher price is a new high bid: a staff retraction, or a refresh that
    // returns a lower price, never tints. Compared as money, so "7250" and "7250.00" are equal.
    if (before !== null && moneyGt(price, before) && timed && !leading) tint(BID, "data-bid-tint");
  }, [live, price, timed, leading]);

  useEffect(() => {
    if (!live) return;
    const before = lastExtensions.current;
    lastExtensions.current = extensions;
    if (before === null || extensions <= before) return;
    const now = Date.now();
    if (now - lastClockAt.current < CLOCK_MIN_GAP_MS) return;
    lastClockAt.current = now;
    tint(CLOCK_VALUE, "data-clock-tint");
  }, [live, extensions]);
}
