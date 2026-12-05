import {
  AUDIT_DOMAIN_EVENTS_ACCESS,
  type CapabilityRequirement,
  LOTS_READ_ACCESS,
  SALE_CATALOG_READ_ACCESS,
  SUBMISSIONS_READ_ACCESS,
  type StaffRoles,
  USERS_DIRECTORY_ACCESS,
  type UserRole,
  userHasAccessTo,
} from "@auction/types";
import type { ExportEntityType } from "./types.js";

/** Staff who work on one record's activity feed: catalogue editors. */
export const SCOPED_DOMAIN_EVENTS_ACCESS: CapabilityRequirement = {
  anyOf: ["auction.manage", "catalogue.write"],
};

/**
 * The access rule of the list each export reads. An export is allowed exactly when this rule
 * holds, so the button, the create and preview calls, the worker and the download share it.
 * Payouts are listed here for staff; a client reads their own organisation's payouts through
 * membership instead.
 */
export const EXPORT_STAFF_ACCESS: Readonly<Record<ExportEntityType, CapabilityRequirement>> = {
  lots: LOTS_READ_ACCESS,
  sales: SALE_CATALOG_READ_ACCESS,
  submissions: SUBMISSIONS_READ_ACCESS,
  clients: USERS_DIRECTORY_ACCESS,
  payments: "finance.read",
  payouts: "payout.read",
  "domain-events": AUDIT_DOMAIN_EVENTS_ACCESS,
};

export type FeedScope = Readonly<Record<string, unknown>>;

function hasText(value: unknown): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

/** The rule for one export request; a feed scoped to one record uses the catalogue rule. */
export function exportAccessRequirement(
  entityType: ExportEntityType,
  filters: FeedScope = {},
): CapabilityRequirement {
  const scoped = hasText(filters.aggregateType) && hasText(filters.aggregateId);
  if (entityType === "domain-events" && scoped) return SCOPED_DOMAIN_EVENTS_ACCESS;
  return EXPORT_STAFF_ACCESS[entityType];
}

export function canExport(
  role: UserRole,
  staffRoles: StaffRoles | undefined,
  entityType: ExportEntityType,
  filters?: FeedScope,
): boolean {
  return userHasAccessTo(role, staffRoles, exportAccessRequirement(entityType, filters));
}
