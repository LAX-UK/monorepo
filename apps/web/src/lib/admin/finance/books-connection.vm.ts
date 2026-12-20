import { legalEntityFor } from "@/lib/brand";
import type { StatusPresentation } from "@auction/staff-ui";

/** The two Books organisations, one per legal entity. */
export const BOOKS_ENTITIES = [
  {
    entity: "london_auction_xchange",
    product: "Bid",
    legalName: legalEntityFor("bid").name,
  },
  {
    entity: "london_art_exchange",
    product: "Shop and Art",
    legalName: legalEntityFor("shop").name,
  },
] as const;

export type BooksEntity = (typeof BOOKS_ENTITIES)[number]["entity"];

export type BooksConnectionDto = {
  organizationId: string;
  organizationName: string | null;
  legalEntity: BooksEntity | null;
  connectedBy: { id: string; name: string } | null;
  connectedAt: string | null;
  lastRefreshedAt: string | null;
  status: "healthy" | "needs_reauth";
  lastRefreshErrorCode: string | null;
  /** Not the one connection of a legal entity: no entity, or an entity another row also holds. */
  orphan: boolean;
};

export type BooksStatusDto = { configured: boolean; connections: BooksConnectionDto[] };

export type BooksConnectionState = "not_connected" | "connected" | "refresh_failing";

export type BooksEntityRow = {
  entity: BooksEntity;
  title: string;
  state: BooksConnectionState;
  badge: StatusPresentation;
  organisationId: string | null;
  organisationName: string | null;
  connectedBy: string | null;
  connectedAt: string | null;
  lastRefreshedAt: string | null;
  /** Why refreshing fails, in words; null unless it does. */
  problem: string | null;
};

/** A stored connection that belongs to no legal entity: staff can only remove it. */
export type BooksOrphanRow = {
  organisationId: string;
  organisationName: string | null;
  /** Why it is listed here, in words. */
  reason: string;
  connectedBy: string | null;
  connectedAt: string | null;
};

/** What the card shows. `no_permission` and `unavailable` carry no rows. */
export type BooksCardModel =
  | { kind: "no_permission" }
  | { kind: "unavailable"; message: string }
  | {
      kind: "ready";
      configured: boolean;
      canManage: boolean;
      rows: BooksEntityRow[];
      orphans: BooksOrphanRow[];
    };

export const BOOKS_NO_PERMISSION_COPY =
  "You can see Accounting but not manage the Books connection. Ask a finance administrator to connect or disconnect an organisation.";
export const BOOKS_UNAVAILABLE_COPY =
  "The Books connection could not be loaded. Try again in a moment.";

const REFRESH_PROBLEMS: Readonly<Record<string, string>> = {
  zoho_books_invalid_grant:
    "Zoho no longer accepts the saved sign-in. Access was probably revoked in Zoho.",
  zoho_books_invalid_code:
    "Zoho no longer accepts the saved sign-in. Access was probably revoked in Zoho.",
};
const REFRESH_PROBLEM_FALLBACK = "Zoho refused to renew access to this organisation.";

/** A stored error code in words; the raw code is never shown. */
export function refreshProblemText(code: string | null): string {
  return (code && REFRESH_PROBLEMS[code]) || REFRESH_PROBLEM_FALLBACK;
}

const BADGES: Record<BooksConnectionState, StatusPresentation> = {
  not_connected: { label: "Not connected", tone: "neutral" },
  connected: { label: "Connected", tone: "success" },
  refresh_failing: { label: "Needs reconnecting", tone: "danger" },
};

const ORPHAN_REASONS = {
  no_entity: "Not linked to a company, so no documents are sent to it.",
  shared_entity: "Another organisation is connected for the same company.",
} as const;

function orphanFor(connection: BooksConnectionDto): BooksOrphanRow {
  return {
    organisationId: connection.organizationId,
    organisationName: connection.organizationName,
    reason: connection.legalEntity ? ORPHAN_REASONS.shared_entity : ORPHAN_REASONS.no_entity,
    connectedBy: connection.connectedBy?.name ?? null,
    connectedAt: connection.connectedAt,
  };
}

function rowFor(
  entity: (typeof BOOKS_ENTITIES)[number],
  connection: BooksConnectionDto | undefined,
): BooksEntityRow {
  const title = `${entity.product} · ${entity.legalName}`;
  if (!connection) {
    return {
      entity: entity.entity,
      title,
      state: "not_connected",
      badge: BADGES.not_connected,
      organisationId: null,
      organisationName: null,
      connectedBy: null,
      connectedAt: null,
      lastRefreshedAt: null,
      problem: null,
    };
  }
  const state: BooksConnectionState =
    connection.status === "needs_reauth" ? "refresh_failing" : "connected";
  return {
    entity: entity.entity,
    title,
    state,
    badge: BADGES[state],
    organisationId: connection.organizationId,
    organisationName: connection.organizationName,
    connectedBy: connection.connectedBy?.name ?? null,
    connectedAt: connection.connectedAt,
    lastRefreshedAt: connection.lastRefreshedAt,
    problem:
      state === "refresh_failing" ? refreshProblemText(connection.lastRefreshErrorCode) : null,
  };
}

/**
 * The card's model. A 403 from the status route, or a viewer who cannot act on Accounting, sees
 * the read-only explanation; any other failure is a short notice that leaves the queue alone.
 */
export function toBooksCardModel(input: {
  status: BooksStatusDto | null;
  forbidden: boolean;
  canAct: boolean;
}): BooksCardModel {
  if (input.forbidden) return { kind: "no_permission" };
  if (!input.status) return { kind: "unavailable", message: BOOKS_UNAVAILABLE_COPY };
  const { status } = input;
  return {
    kind: "ready",
    configured: status.configured,
    canManage: input.canAct,
    rows: BOOKS_ENTITIES.map((entity) =>
      rowFor(
        entity,
        status.connections.find((c) => c.legalEntity === entity.entity && !c.orphan),
      ),
    ),
    orphans: status.connections.filter((c) => c.orphan).map(orphanFor),
  };
}
