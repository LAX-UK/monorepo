import {
  AUDIT_DOMAIN_EVENTS_ACCESS,
  NO_STAFF_ROLES,
  canAccessPlatformAdminRoutes,
  canOpenAdminLink,
  userHasAccessTo,
  userStaffRoles,
} from "@auction/types";
import { describe, expect, it } from "vitest";
import { EXPORT_ENTITY_TYPES, type ExportEntityType } from "../types.js";
import { createExportProviders } from "./create-export-providers.js";
import type { ExportAuthContext } from "./types.js";

const LIST_PAGE = {
  lots: "/admin/lots",
  sales: "/admin/sales",
  submissions: "/admin/submissions",
  clients: "/admin/clients",
  payments: "/admin/payments",
  payouts: "/admin/payouts",
} as const;

/**
 * Whether the viewer can read the list an export reads, from the page policy the lists use.
 * The activity feed is mounted on the platform router behind AUDIT_DOMAIN_EVENTS_ACCESS.
 */
function listReadable(ctx: ExportAuthContext, entityType: ExportEntityType): boolean {
  if (entityType === "domain-events") {
    return (
      canAccessPlatformAdminRoutes("staff", ctx.userStaffRoles) &&
      userHasAccessTo("staff", ctx.userStaffRoles, AUDIT_DOMAIN_EVENTS_ACCESS)
    );
  }
  return canOpenAdminLink("staff", ctx.userStaffRoles, LIST_PAGE[entityType]);
}

// The providers only authorise in this test; their data sources are never reached.
const providers = createExportProviders({} as never);

async function isAllowed(ctx: ExportAuthContext, entityType: ExportEntityType): Promise<boolean> {
  const provider = providers.get(entityType);
  if (!provider) throw new Error(`no provider for ${entityType}`);
  try {
    await provider.authorize(ctx, {});
    return true;
  } catch {
    return false;
  }
}

const holders: Array<{ name: string; ctx: ExportAuthContext }> = [
  ...userStaffRoles.map((role) => ({
    name: role,
    ctx: { userId: "u1", userRole: "staff", userStaffRoles: [role] } as ExportAuthContext,
  })),
  {
    name: "staff without a role",
    ctx: { userId: "u1", userRole: "staff", userStaffRoles: NO_STAFF_ROLES },
  },
];

describe("export access matches the list it exports", () => {
  it("covers every export type", () => {
    expect([...providers.keys()].sort()).toEqual([...EXPORT_ENTITY_TYPES].sort());
  });

  for (const { name, ctx } of holders) {
    for (const entityType of EXPORT_ENTITY_TYPES) {
      it(`${name}: ${entityType} export is allowed exactly when its list is readable`, async () => {
        expect(await isAllowed(ctx, entityType)).toBe(listReadable(ctx, entityType));
      });
    }
  }

  it("refuses a client account for every export type that reads a staff list", async () => {
    const ctx: ExportAuthContext = { userId: "c1", userRole: "client", userStaffRoles: [] };
    for (const entityType of EXPORT_ENTITY_TYPES) {
      if (entityType === "payouts") continue; // a client's own organisation is checked by membership
      expect(await isAllowed(ctx, entityType)).toBe(false);
    }
  });
});
