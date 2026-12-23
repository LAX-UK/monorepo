"use client";

import { useEffect, useSyncExternalStore } from "react";
import {
  type LaxThemeChoice,
  applyLaxThemeChoice,
  readLaxThemeChoice,
} from "./lax-theme-choice.js";
import { LAX_THEME_MEDIA_QUERY } from "./lax-theme.js";

const listeners = new Set<() => void>();

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Stores the choice, sets the page class and tells every mounted `useLaxThemeChoice`. */
export function setLaxThemeChoice(choice: LaxThemeChoice): void {
  applyLaxThemeChoice(choice);
  for (const notify of listeners) notify();
}

/**
 * While `active`, keeps `<html class="dark">` in step with the device, so "Match device"
 * follows the system the moment it changes rather than at the next page load.
 */
export function useFollowDeviceTheme(active: boolean): void {
  useEffect(() => {
    if (!active || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(LAX_THEME_MEDIA_QUERY);
    if (typeof query.addEventListener !== "function") return;
    const sync = () => document.documentElement.classList.toggle("dark", query.matches);
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, [active]);
}

/**
 * The stored choice (server and first client render read "system", then the real one, with no
 * state copy to fall out of step), and a setter. Follows the device while the choice is "system".
 */
export function useLaxThemeChoice(): readonly [LaxThemeChoice, (choice: LaxThemeChoice) => void] {
  const choice = useSyncExternalStore(subscribe, readLaxThemeChoice, () => "system" as const);
  useFollowDeviceTheme(choice === "system");
  return [choice, setLaxThemeChoice] as const;
}
