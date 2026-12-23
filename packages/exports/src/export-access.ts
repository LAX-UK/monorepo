import {
  AUDIT_DOMAIN_EVENTS_ACCESS,
  type CapabilityRequirement,
  type StaffRoles,
  type UserRole,
  canAccessPlatformAdminRoutes,
  canOpenAdminLink,
  userHasAccessTo,
} from "@auction/types";
import type { ExportEntityType } from "./types.js";

/** Staff who work on one record's activity feed: catalogue editors. */
export const SCOPED_DOMAIN_EVENTS_ACCESS: CapabilityRequirement = {
  anyOf: ["auction.manage", "catalogue.write"],
};

/**
 * The staff page whose list each export reads. An export is allowed exactly when the viewer
 * can open that page, so the route group and the capability of the list both apply. The
 * activity feed has no page entry: its list sits behind the platform shell and
 * AUDIT_DOMAIN_EVENTS_ACCESS, which `canExport` checks directly.
 */
export const EXPORT_LIST_PAGE: Readonly<
  Record<Exclude<ExportEntityType, "domain-events">, string>
> = {
  lots: "/admin/lots",
  sales: "/admin/sales",
  submissions: "/admin/submissions",
  clients: "/admin/clients",
  payments: "/admin/payments",
  payouts: "/admin/payouts",
};

export type FeedScope = Readonly<Record<string, unknown>>;

function hasText(value: unknown): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

/** Whether this viewer may run the export: the list's own access rule, nothing wider. */
export function canExport(
  role: UserRole,
  staffRoles: StaffRoles | undefined,
  entityType: ExportEntityType,
  filters: FeedScope = {},
): boolean {
  if (entityType !== "domain-events") {
    return canOpenAdminLink(role, staffRoles, EXPORT_LIST_PAGE[entityType]);
  }
  if (hasText(filters.aggregateType) && hasText(filters.aggregateId)) {
    return userHasAccessTo(role, staffRoles, SCOPED_DOMAIN_EVENTS_ACCESS);
  }
  return (
    canAccessPlatformAdminRoutes(role, staffRoles) &&
    userHasAccessTo(role, staffRoles, AUDIT_DOMAIN_EVENTS_ACCESS)
  );
}
