import {
  ACCOUNT_NOTICE_MAX_AGE_SEC,
  type TabAccountNotice,
  decodeAccountNotice,
  encodeAccountNotice,
  isTabAccountNotice,
} from "./account-notice";

/**
 * Where a tab keeps the notice about its own switch. Session storage belongs to one tab and
 * survives that tab's own page loads, which is exactly the life these notices need; the notice
 * cookie is shared by every tab, so another tab's page load could read or replace it there.
 * A notice lives as long as the cookie's did: one never shown within that time is dropped.
 */
const TAB_NOTICE_KEY = "lax.account-notice";
const MAX_AGE_MS = ACCOUNT_NOTICE_MAX_AGE_SEC * 1000;

type Stored = { notice: string; at: number };

/** Runs `use` on this tab's storage; blocked or full storage only means no notice. */
function withStorage<T>(use: (storage: Storage) => T, fallback: T): T {
  try {
    return use(window.sessionStorage);
  } catch {
    return fallback;
  }
}

function parse(raw: string | null): Stored | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<Stored>;
    return typeof value.notice === "string" && typeof value.at === "number"
      ? { notice: value.notice, at: value.at }
      : null;
  } catch {
    return null;
  }
}

/** Leaves a one-time notice for this tab's next render, replacing any notice already waiting. */
export function leaveTabAccountNotice(notice: TabAccountNotice): void {
  const stored: Stored = { notice: encodeAccountNotice(notice), at: Date.now() };
  withStorage((storage) => storage.setItem(TAB_NOTICE_KEY, JSON.stringify(stored)), undefined);
}

/** The notice waiting for this tab, if any and still fresh. */
export function readTabAccountNotice(): TabAccountNotice | null {
  const stored = withStorage((storage) => parse(storage.getItem(TAB_NOTICE_KEY)), null);
  if (!stored) return null;
  const age = Date.now() - stored.at;
  if (age < 0 || age > MAX_AGE_MS) return null;
  const notice = decodeAccountNotice(stored.notice);
  return isTabAccountNotice(notice) ? notice : null;
}

/** Clears this tab's notice once it has been shown, or when the person signs out. */
export function clearTabAccountNotice(): void {
  withStorage((storage) => storage.removeItem(TAB_NOTICE_KEY), undefined);
}
