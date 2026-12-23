import type { StatusPresentation } from "@auction/staff-ui";

/** The two Books organisations, one per legal entity. */
export type BooksEntity = "london_auction_xchange" | "london_art_exchange";

/** Which LAX products send to each company's books; a label on the Integrations page only. */
const PRODUCTS_OF: Readonly<Record<BooksEntity, string>> = {
  london_auction_xchange: "Bid",
  london_art_exchange: "Shop and Art",
};

/** Finance › Zoho Books: where both companies' connections are managed. */
export const BOOKS_INTEGRATION_PATH = "/admin/integrations/zoho-books";
export const BOOKS_INTEGRATION_LABEL = "Finance › Zoho Books";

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

/** A company the status covers, with its registered name as the server gives it. */
export type BooksEntityDto = { legalEntity: BooksEntity; legalName: string };

/**
 * What the status endpoint returns: the companies it covers (the card lists these and nothing
 * else, connected or not) and the connections, already limited to them by the server. Orphans
 * (connections of no company) come only from the management read.
 */
export type BooksStatusDto = {
  configured: boolean;
  entities: BooksEntityDto[];
  connections: BooksConnectionDto[];
};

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

/**
 * What the card shows. `no_permission` and `unavailable` carry no rows. `managedElsewhere` is set
 * where the card only reports status (the Accounting page) and says where it is changed: `href`
 * is the link when the person may open that page, null when they may not.
 */
export type BooksCardModel =
  | { kind: "no_permission" }
  | { kind: "unavailable"; message: string }
  | {
      kind: "ready";
      configured: boolean;
      canManage: boolean;
      description: string;
      managedElsewhere: { href: string | null } | null;
      rows: BooksEntityRow[];
      orphans: BooksOrphanRow[];
    };

export const BOOKS_NO_PERMISSION_COPY =
  "You can see the Books connection but not change it. Ask someone who can manage Books connections.";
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
  entity: BooksEntityDto,
  connection: BooksConnectionDto | undefined,
  /** A card that names one company calls it by its name alone. */
  single: boolean,
): BooksEntityRow {
  const title = single
    ? entity.legalName
    : `${PRODUCTS_OF[entity.legalEntity]} · ${entity.legalName}`;
  if (!connection) {
    return {
      entity: entity.legalEntity,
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
    entity: entity.legalEntity,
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

/** The Integrations page's card: how a connection is made, and what to do when it stops working. */
const MANAGED_DESCRIPTION =
  "Enter the organisation ID from Zoho to connect a company. Access renews by itself; reconnect only if Zoho revokes it.";
/** A status-only card: what it shows, since the company is named on its row. */
const STATUS_DESCRIPTION =
  "The Zoho Books organisation documents are sent to, and whether LAX can still reach it.";

/** The managed card while Books sign-in is not set up: there is nothing to enter an ID into yet. */
const NOT_SET_UP_DESCRIPTION =
  "Books sign-in is not set up on this environment, so no company can be connected yet. Your platform administrator can set it up.";

function descriptionFor(entities: readonly BooksEntityDto[], configured: boolean): string {
  if (entities.length === 1) return STATUS_DESCRIPTION;
  return configured ? MANAGED_DESCRIPTION : NOT_SET_UP_DESCRIPTION;
}

/**
 * The card's model for the companies the status names. A 403 from the API shows the read-only
 * explanation; any other failure is a short notice that leaves the page under it alone.
 * `manage` says whether the person may change connections; where they are changed on another page
 * (`managedAt`), the card reports status only and links there.
 */
export function toBooksCardModel(input: {
  status: BooksStatusDto | null;
  forbidden: boolean;
  manage: boolean;
  /** Set on a card that only reports status: where the connections are managed. */
  managedAt?: string;
}): BooksCardModel {
  if (input.forbidden) return { kind: "no_permission" };
  if (!input.status) return { kind: "unavailable", message: BOOKS_UNAVAILABLE_COPY };
  const { status } = input;
  const entities = status.entities;
  return {
    kind: "ready",
    configured: status.configured,
    canManage: input.managedAt === undefined && input.manage,
    description: descriptionFor(entities, status.configured),
    managedElsewhere:
      input.managedAt === undefined ? null : { href: input.manage ? input.managedAt : null },
    rows: entities.map((entity) =>
      rowFor(
        entity,
        status.connections.find((c) => c.legalEntity === entity.legalEntity && !c.orphan),
        entities.length === 1,
      ),
    ),
    orphans: status.connections.filter((c) => c.orphan).map(orphanFor),
  };
}
