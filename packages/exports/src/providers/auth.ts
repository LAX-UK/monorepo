import { type UserRole, normalizeUserRoleOrClient, roleHasCapability } from "@auction/types";
import { type FeedScope, canExport } from "../export-access.js";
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
  if (!canExport(roleOf(ctx), ctx.userStaffRoles, entityType, filters)) {
    throw new AuthzError(`Export of ${entityType} is not available for this account`, 403);
  }
}

/** Staff who may read payouts across entities: whoever can open the payouts list. */
export function canReadAllPayouts(ctx: ExportAuthContext): boolean {
  return canExport(roleOf(ctx), ctx.userStaffRoles, "payouts");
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
