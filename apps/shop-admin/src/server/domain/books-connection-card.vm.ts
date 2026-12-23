import type { AdminAccountingBooksStatus } from "@auction/shop-contracts/admin-accounting";
import { formatStaffDate, formatStaffDateTime } from "@auction/staff-ui";

/** Where Bid admin manages the Books connections: the Zoho Books item under Finance in its menu. */
export const BOOKS_CONNECTIONS_MANAGED_IN = "Bid admin › Finance › Zoho Books";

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
      /** Where the connection is managed, shown while it works; the other states say it in `line`. */
      managedIn?: string;
    };

const REFRESH_PROBLEMS: Readonly<Record<string, string>> = {
  zoho_books_invalid_grant:
    "Zoho no longer accepts the saved sign-in. Access was probably revoked in Zoho.",
  zoho_books_invalid_code:
    "Zoho no longer accepts the saved sign-in. Access was probably revoked in Zoho.",
};
const DUPLICATE_CONNECTION_COPY = "Two Zoho Books organisations are connected for this company.";
const REFRESH_PROBLEM_FALLBACK = "Zoho refused to renew access to this organisation.";

/** A stored problem code in words; the raw code is never shown. */
export function refreshProblemText(code: string | null): string {
  return (code && REFRESH_PROBLEMS[code]) || REFRESH_PROBLEM_FALLBACK;
}

/** "Connected Wed 2 Dec · last renewed Wed 23 Dec, 18:20 GMT" (or without the renewal until there is one). */
function connectedLine(status: AdminAccountingBooksStatus): string {
  const connected = status.connectedAt
    ? `Connected ${formatStaffDate(status.connectedAt)}`
    : "Connected";
  return status.lastRefreshedAt
    ? `${connected} · last renewed ${formatStaffDateTime(status.lastRefreshedAt)}`
    : connected;
}

/** The line under "Needs reconnecting": two Books organisations is a different fix from a revoked sign-in. */
function reconnectLine(problemCode: string | null): string {
  if (problemCode === "duplicate_connection") {
    return `${DUPLICATE_CONNECTION_COPY} Ask Bid admin finance staff to disconnect one in ${BOOKS_CONNECTIONS_MANAGED_IN}.`;
  }
  return `${refreshProblemText(problemCode)} Ask Bid admin finance staff to reconnect it in ${BOOKS_CONNECTIONS_MANAGED_IN}.`;
}

export function toBooksCardModel(status: AdminAccountingBooksStatus | null): BooksCardModel {
  if (!status) return { kind: "unavailable", message: BOOKS_UNAVAILABLE_COPY };
  if (status.state === "connected") {
    return {
      kind: "ready",
      legalName: status.legalName,
      badge: { label: "Connected", tone: "success" },
      line: connectedLine(status),
      managedIn: `Managed in ${BOOKS_CONNECTIONS_MANAGED_IN}`,
    };
  }
  if (status.state === "needs_reconnecting") {
    return {
      kind: "ready",
      legalName: status.legalName,
      badge: { label: "Needs reconnecting", tone: "danger" },
      line: reconnectLine(status.problemCode),
    };
  }
  return {
    kind: "ready",
    legalName: status.legalName,
    badge: { label: "Not connected", tone: "neutral" },
    line: `Documents wait until ${status.legalName} is connected in ${BOOKS_CONNECTIONS_MANAGED_IN}.`,
  };
}
