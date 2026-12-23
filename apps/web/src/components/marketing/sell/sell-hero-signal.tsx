"use client";

import { bidHeroPresence } from "@/lib/layout/bid-hero-presence";
import { useLayoutEffect } from "react";

/**
 * Tells the header a cover photograph starts under it. The same few lines as Home's signal, kept
 * here on purpose: a module imported by Home and by the selling pages is no longer folded into
 * Home's cover by the bundler, and Home's JavaScript grows by the module's wrapper.
 */
export function SellHeroSignal() {
  useLayoutEffect(() => bidHeroPresence.register(), []);
  return null;
}
