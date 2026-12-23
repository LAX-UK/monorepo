import { ACCOUNT_NOTICE_COOKIE } from "./account-notice";

/**
 * Clears the notice the server left in the cookie once it has been shown, so it never repeats.
 * Notices about a tab's own switch are kept in that tab instead (`account-notice-tab.client.ts`).
 */
export function clearAccountNotice(): void {
  document.cookie = `${ACCOUNT_NOTICE_COOKIE}=; path=/; max-age=0; SameSite=Lax`;
}
