import { safeRelativeReturnPath } from "@auction/identity-rp/safe-return-path";

const BLOCKED_PREFIXES = [
  "/login",
  "/register",
  "/account-suspended",
  "/forgot-password",
  "/reset-password",
  "/auth/",
];

/** Same-origin relative paths only. Blocks open redirects (`//evil`, `https:`, `\`, `/api`, etc.).
 * The shared return-path check rejects URL-encoded variants (e.g. `/%2F%2Fevil.com` → `///evil.com`),
 * control characters, raw or encoded, and anything a URL parser would resolve to another origin.
 * On top of that, a `next` must not point at the API or loop back into the auth pages.
 */
export function isSafeNextPath(next: string | null | undefined): boolean {
  if (!next || safeRelativeReturnPath(next) !== next) return false;
  const pathOnly = next.split("?")[0] ?? next;
  if (pathOnly.startsWith("/api")) return false;
  if (pathOnly.startsWith("/admin/api")) return false;
  return !BLOCKED_PREFIXES.some(
    (prefix) => pathOnly === prefix.replace(/\/$/, "") || pathOnly.startsWith(prefix),
  );
}
