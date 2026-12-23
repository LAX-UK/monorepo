import { BOOKS_CONNECTIONS_MANAGED_IN } from "@auction/shop-contracts";
import type { AdminAccountingBooksStatus } from "@auction/shop-contracts";
import { formatStaffDate, formatStaffTime } from "@auction/staff-ui";

export const BOOKS_CARD_TITLE = "Books connection";
export const BOOKS_UNAVAILABLE_COPY =
  "The Books connection could not be loaded. Try again in a moment.";

export type BooksCardTone = "success" | "danger" | "neutral";

/** What the read-only card shows: the company, a badge and the line under it; nothing to press. */
export type BooksCardModel =
  | { kind: "unavailable"; message: string }
  | {
      kind: "ready";
      legalName: string;
      badge: { label: string; tone: BooksCardTone };
      line: string;
    };

const REFRESH_PROBLEMS: Readonly<Record<string, string>> = {
  zoho_books_invalid_grant:
    "Zoho no longer accepts the saved sign-in. Access was probably revoked in Zoho.",
  zoho_books_invalid_code:
    "Zoho no longer accepts the saved sign-in. Access was probably revoked in Zoho.",
};
const REFRESH_PROBLEM_FALLBACK = "Zoho refused to renew access to this organisation.";

/** A stored problem code in words; the raw code is never shown. */
export function refreshProblemText(code: string | null): string {
  return (code && REFRESH_PROBLEMS[code]) || REFRESH_PROBLEM_FALLBACK;
}

/** "Connected Wed 2 Dec · last renewed 09:00" (or without the renewal until there is one). */
function connectedLine(status: AdminAccountingBooksStatus): string {
  const connected = status.connectedAt
    ? `Connected ${formatStaffDate(status.connectedAt)}`
    : "Connected";
  return status.lastRefreshedAt
    ? `${connected} · last renewed ${formatStaffTime(status.lastRefreshedAt)}`
    : connected;
}

export function toBooksCardModel(status: AdminAccountingBooksStatus | null): BooksCardModel {
  if (!status) return { kind: "unavailable", message: BOOKS_UNAVAILABLE_COPY };
  if (status.state === "connected") {
    return {
      kind: "ready",
      legalName: status.legalName,
      badge: { label: "Connected", tone: "success" },
      line: connectedLine(status),
    };
  }
  if (status.state === "needs_reconnecting") {
    return {
      kind: "ready",
      legalName: status.legalName,
      badge: { label: "Needs reconnecting", tone: "danger" },
      line: `${refreshProblemText(status.problemCode)} Ask Bid admin finance staff to reconnect it in ${BOOKS_CONNECTIONS_MANAGED_IN}.`,
    };
  }
  return {
    kind: "ready",
    legalName: status.legalName,
    badge: { label: "Not connected", tone: "neutral" },
    line: `Documents wait until ${status.legalName} is connected in ${BOOKS_CONNECTIONS_MANAGED_IN}.`,
  };
}
