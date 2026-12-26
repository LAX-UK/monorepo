"use client";

/*
 * The browser's half of the step-up's "Sign in again" (FBK-7, redirect and resume).
 *
 * - The loop guard: a stamp written just before the person leaves to sign in again. When the server
 *   still asks for a fresh sign-in soon after, the step-up shows "We could not confirm your
 *   sign-in" instead of sending them round the same loop.
 * - Drafts: a form can keep what was typed under a key, to be put back (never sent) on return.
 *
 * Both live in sessionStorage, so they stay in this tab and end with it. Storage that is blocked
 * or full is ignored: the step-up still works, it just cannot remember.
 */

const REAUTH_LOOP_GUARD_KEY = "lax-admin:step-up-reauth-at";
const DRAFT_PREFIX = "lax-admin:step-up-draft:";

/**
 * How long a stamp or a draft counts. It matches the sign-in's own pending cookie (600 s), so a
 * slow sign-in with a code still counts, and stays well inside the 15-minute step-up window.
 */
export const STEP_UP_RETURN_WINDOW_MS = 10 * 60 * 1000;

/** Where a step-up sends staff to sign in afresh, coming back to this page (and its query). */
export function signInAgainHref(pathname: string | null, search = ""): string {
  const returnTo = `${pathname || "/"}${search && search !== "?" ? search : ""}`;
  return `/api/auth/login?reauth=1&returnTo=${encodeURIComponent(returnTo)}`;
}

/**
 * Notes the attempt and leaves for the fresh sign-in, returning to this page; `search` is the
 * query to come back to when it is not the one the page has now.
 */
export function startStepUpReauth(pathname: string | null, search?: string): void {
  try {
    sessionStorage.setItem(REAUTH_LOOP_GUARD_KEY, String(Date.now()));
  } catch {
    /* storage blocked: the guard simply does not apply */
  }
  window.location.assign(signInAgainHref(pathname, search ?? window.location.search));
}

/** True when a fresh sign-in ran in this tab moments ago. */
export function recentStepUpReauth(nowMs = Date.now()): boolean {
  try {
    const at = Number.parseInt(sessionStorage.getItem(REAUTH_LOOP_GUARD_KEY) ?? "", 10);
    return Number.isFinite(at) && nowMs - at >= 0 && nowMs - at < STEP_UP_RETURN_WINDOW_MS;
  } catch {
    return false;
  }
}

/** Forgets the stamp once a step-up action has gone through. */
export function clearStepUpReauth(): void {
  try {
    sessionStorage.removeItem(REAUTH_LOOP_GUARD_KEY);
  } catch {
    /* ignore */
  }
}

/** Keeps a form's draft for the return from signing in again. */
export function keepStepUpDraft(key: string, draft: unknown): void {
  try {
    sessionStorage.setItem(`${DRAFT_PREFIX}${key}`, JSON.stringify({ at: Date.now(), draft }));
  } catch {
    /* ignore */
  }
}

/** Takes a kept draft back (once: it is removed), or null when there is none or it is old. */
export function takeStepUpDraft(key: string, nowMs = Date.now()): unknown {
  try {
    const raw = sessionStorage.getItem(`${DRAFT_PREFIX}${key}`);
    if (raw === null) return null;
    sessionStorage.removeItem(`${DRAFT_PREFIX}${key}`);
    const kept = JSON.parse(raw) as { at?: unknown; draft?: unknown };
    if (typeof kept.at !== "number" || nowMs - kept.at < 0) return null;
    return nowMs - kept.at < STEP_UP_RETURN_WINDOW_MS ? (kept.draft ?? null) : null;
  } catch {
    return null;
  }
}
