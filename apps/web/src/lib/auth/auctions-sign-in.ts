import type { AuctionsSignInMissingDetail } from "@auction/validators";

/** Bid page the auth service forwards LAX Auctions sign-in to. */
export const AUCTIONS_SIGN_IN_PATH = "/auctions-sign-in";

const MAX_PARAM_LENGTH = 2048;

/** Values LAX Auctions sent with its sign-in request, passed to the API unchanged. */
export type AuctionsSignInParams = {
  tenantId: string;
  redirectUrl: string;
  returnUrl: string;
};

/** What the API says to do next. */
export type AuctionsSignInStep =
  | { status: "ready"; location: string }
  | { status: "details_required"; missing: AuctionsSignInMissingDetail[]; emailUnusable: boolean }
  | { status: "unavailable"; reason: UnavailableReason }
  | { status: "invalid" }
  | { status: "off" }
  | { status: "error" };

function readParam(value: string | string[] | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= MAX_PARAM_LENGTH ? trimmed : null;
}

export function readAuctionsSignInParams(
  search: Record<string, string | string[] | undefined>,
): AuctionsSignInParams | null {
  const tenantId = readParam(search.tenantId);
  const redirectUrl = readParam(search.redirectUrl);
  const returnUrl = readParam(search.returnUrl);
  if (!tenantId || !redirectUrl || !returnUrl) return null;
  return { tenantId, redirectUrl, returnUrl };
}

/** Same-site path for `/login?next=` so sign-in comes back here. */
export function auctionsSignInPath(params: AuctionsSignInParams): string {
  return `${AUCTIONS_SIGN_IN_PATH}?${new URLSearchParams(params).toString()}`;
}

type UnavailableReason = "suspended" | "deletion_requested" | "not_found" | "email_unverified";

const UNAVAILABLE_REASONS = new Set<string>([
  "suspended",
  "deletion_requested",
  "not_found",
  "email_unverified",
]);

/** Reads `POST /users/me/auctions-sign-in`'s answer. Anything unexpected is an error. */
export function parseAuctionsSignInStep(status: number, body: unknown): AuctionsSignInStep {
  const record = (body ?? {}) as { data?: Record<string, unknown>; reason?: unknown };
  if (status === 404) return { status: "off" };
  if (status === 400) return { status: "invalid" };
  if (status === 403) {
    const reason = typeof record.reason === "string" ? record.reason : "";
    return UNAVAILABLE_REASONS.has(reason)
      ? { status: "unavailable", reason: reason as UnavailableReason }
      : { status: "unavailable", reason: "suspended" };
  }
  if (status !== 200 || !record.data) return { status: "error" };
  const data = record.data;
  if (data.status === "ready" && typeof data.location === "string") {
    return { status: "ready", location: data.location };
  }
  if (data.status === "details_required" && Array.isArray(data.missing)) {
    return {
      status: "details_required",
      missing: data.missing.filter(
        (m): m is AuctionsSignInMissingDetail =>
          m === "firstName" || m === "lastName" || m === "phone",
      ),
      emailUnusable: data.emailUnusable === true,
    };
  }
  return { status: "error" };
}

/** Prefill: stored first/last name, else a split of the display name. */
export function suggestedNames(user: {
  name?: string;
  firstName?: string;
  lastName?: string;
}): { firstName: string; lastName: string } {
  if (user.firstName || user.lastName) {
    return { firstName: user.firstName ?? "", lastName: user.lastName ?? "" };
  }
  const parts = (user.name ?? "").trim().split(/\s+/).filter(Boolean);
  return { firstName: parts[0] ?? "", lastName: parts.slice(1).join(" ") };
}
