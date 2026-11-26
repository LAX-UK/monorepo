import {
  type TabAccountNotice,
  decodeAccountNotice,
  encodeAccountNotice,
  isTabAccountNotice,
} from "./account-notice";

/**
 * Where a tab keeps the notice about its own switch. Session storage belongs to one tab and
 * survives that tab's own page loads, which is exactly the life these notices need; the notice
 * cookie is shared by every tab, so another tab's page load could read or replace it there.
 */
const TAB_NOTICE_KEY = "lax.account-notice";

/** Runs `use` on this tab's storage; blocked or full storage only means no notice. */
function withStorage<T>(use: (storage: Storage) => T, fallback: T): T {
  try {
    return use(window.sessionStorage);
  } catch {
    return fallback;
  }
}

/** Leaves a one-time notice for this tab's next render, replacing any notice already waiting. */
export function leaveTabAccountNotice(notice: TabAccountNotice): void {
  withStorage((storage) => storage.setItem(TAB_NOTICE_KEY, encodeAccountNotice(notice)), undefined);
}

/** The notice waiting for this tab, if any. */
export function readTabAccountNotice(): TabAccountNotice | null {
  const notice = withStorage(
    (storage) => decodeAccountNotice(storage.getItem(TAB_NOTICE_KEY)),
    null,
  );
  return isTabAccountNotice(notice) ? notice : null;
}

/** Clears this tab's notice once it has been shown, so it never repeats. */
export function clearTabAccountNotice(): void {
  withStorage((storage) => storage.removeItem(TAB_NOTICE_KEY), undefined);
}
