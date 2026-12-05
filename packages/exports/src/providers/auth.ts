import {
  type UserRole,
  normalizeUserRoleOrClient,
  roleHasCapability,
  userHasAccessTo,
} from "@auction/types";
import { type FeedScope, exportAccessRequirement } from "../export-access.js";
import type { ExportEntityType } from "../types.js";
import { AuthzError } from "./authz-error.js";
import type { ExportAuthContext } from "./types.js";

function roleOf(ctx: ExportAuthContext): UserRole {
  return normalizeUserRoleOrClient(ctx.userRole);
}

/** Refuse unless the viewer holds the access rule of the list this export reads. */
export function requireExportAccess(
  ctx: ExportAuthContext,
  entityType: ExportEntityType,
  filters?: FeedScope,
): void {
  const requirement = exportAccessRequirement(entityType, filters);
  if (!userHasAccessTo(roleOf(ctx), ctx.userStaffRoles, requirement)) {
    throw new AuthzError(`Export of ${entityType} is not available for this account`, 403);
  }
}

/** Staff who may read payouts across entities: `payout.read`. */
export function canReadAllPayouts(ctx: ExportAuthContext): boolean {
  return roleHasCapability(roleOf(ctx), "payout.read", ctx.userStaffRoles);
}

export function requirePayoutRead(ctx: ExportAuthContext): void {
  if (canReadAllPayouts(ctx)) return;
  if (roleOf(ctx) === "client") return;
  throw new AuthzError("Payout export not allowed", 403);
}

export function resolveIncludePii(
  ctx: ExportAuthContext,
  includePii: boolean | undefined,
): boolean {
  if (!includePii) return false;
  if (!roleHasCapability(roleOf(ctx), "audit.read_pii", ctx.userStaffRoles)) {
    throw new AuthzError("PII export requires audit.read_pii", 403);
  }
  return true;
}
