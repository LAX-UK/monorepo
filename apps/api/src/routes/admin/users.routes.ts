import { NO_STAFF_ROLES, type StaffRoles } from "@auction/types";
import {
  adminBulkUsersBodySchema,
  adminPatchStaffRoleBodySchema,
  adminSetRoleBodySchema,
  adminSuspendBodySchema,
  adminUserIdsLookupQuerySchema,
  adminUserListQuerySchema,
  updateProfileNameFormSchema,
  userIdParamSchema,
} from "@auction/validators";
import type { Context } from "hono";
import { mapAdminUserListQuery } from "../../lib/admin-user-list-query.js";
import { asHttpStatus } from "../../lib/http-status.js";
import { zValidator } from "../../lib/z-validator.js";
import {
  requireAmlReview,
  requireClientActivity,
  requireClientBids,
  requireClientKyc,
  requireUserInvite,
  requireUserModeration,
  requireUsersDirectory,
} from "../../middleware/require-capability.js";
import type { AdminActor } from "../../services/admin-user.service.js";
import type { AdminPeopleUsersRoutesContainer } from "../../services/interfaces/admin-routes/admin-route-container-slices.js";
import { activityQuerySchema, adminUserIdParamSchema, userBidsQuerySchema } from "./_schemas.js";
import type { AdminHono, AdminStaffMutationGuards } from "./_shared.js";

function actorOf(c: Context): AdminActor {
  return {
    userId: c.get("userId") as string,
    role: (c.get("userRole") as string | undefined) ?? "client",
    staffRoles: (c.get("userStaffRoles") as StaffRoles | undefined) ?? NO_STAFF_ROLES,
  };
}

export function attachAdminUsersDirectoryRoutes(
  platform: AdminHono,
  container: AdminPeopleUsersRoutesContainer,
  guards: AdminStaffMutationGuards,
): void {
  platform.get(
    "/users",
    requireUsersDirectory,
    zValidator("query", adminUserListQuerySchema),
    async (c) => {
      const q = c.req.valid("query");
      const actorRole = c.get("userRole") ?? "client";
      const actorStaff = c.get("userStaffRoles") as StaffRoles | undefined;
      const page = await container.admin.users.getPage(
        actorRole,
        actorStaff,
        mapAdminUserListQuery(q),
      );
      return c.json({
        data: page.rows,
        meta: {
          total: page.total,
          limit: page.limit,
          offset: page.offset,
          summary: page.summary,
        },
      });
    },
  );

  // The overview's LAX Auctions strip. Same access as the list whose counts it repeats.
  platform.get("/clients/lax-auctions-summary", requireUsersDirectory, async (c) => {
    const data = await container.admin.laxAuctionsSummary.getSummary();
    c.header("Cache-Control", "private, no-store");
    return c.json({ data });
  });

  // The light read for screens that only need the start date: no counts are run.
  platform.get("/clients/lax-auctions-recording", requireUsersDirectory, (c) => {
    const data = container.admin.laxAuctionsSummary.getRecording();
    c.header("Cache-Control", "private, no-store");
    return c.json({ data });
  });

  platform.get(
    "/users/lookup",
    requireUsersDirectory,
    zValidator("query", adminUserIdsLookupQuerySchema),
    async (c) => {
      const { ids } = c.req.valid("query");
      const actorRole = c.get("userRole") ?? "client";
      const actorStaff = c.get("userStaffRoles") as StaffRoles | undefined;
      const data = await container.admin.users.getByIds(actorRole, actorStaff, ids);
      return c.json({ data });
    },
  );

  platform.post(
    "/users/bulk",
    requireUserModeration,
    guards.requireStepUp,
    zValidator("json", adminBulkUsersBodySchema),
    async (c) => {
      const { ids, op, reason } = c.req.valid("json");
      const data = await container.admin.users.bulkSuspendOrUnsuspend({
        actor: actorOf(c),
        ids,
        op,
        reason,
      });
      return c.json({ ok: true, data });
    },
  );

  platform.get(
    "/users/:userId",
    requireUsersDirectory,
    zValidator("param", userIdParamSchema),
    async (c) => {
      const { userId } = c.req.valid("param");
      const actorRole = c.get("userRole") ?? "client";
      const actorStaff = c.get("userStaffRoles") as StaffRoles | undefined;
      const row = await container.admin.users.getById(actorRole, actorStaff, userId);
      if (!row) return c.json({ error: "Not found" }, 404);
      // Same gate as the route (client.read or platform.admin.full): the client page's LAX
      // Auctions section needs the start date without reading the directory-wide summary.
      const recording = container.admin.laxAuctionsSummary.getRecording();
      return c.json({
        data: {
          ...row,
          laxAuctionsRecordedFrom: recording.recordingStarted ? recording.recordedFrom : null,
        },
      });
    },
  );

  platform.get(
    "/users/:userId/kyc-sessions",
    requireClientKyc,
    zValidator("param", userIdParamSchema),
    async (c) => {
      const { userId } = c.req.valid("param");
      const actorRole = c.get("userRole") ?? "client";
      const actorStaff = c.get("userStaffRoles") as StaffRoles | undefined;
      const data = await container.admin.users.kycSessionsFor(actorRole, actorStaff, userId);
      return c.json({ data });
    },
  );

  platform.get(
    "/users/:userId/aml-screenings",
    requireAmlReview,
    zValidator("param", userIdParamSchema),
    async (c) => {
      const { userId } = c.req.valid("param");
      const data = await container.admin.aml.listForUser(userId);
      return c.json({ data });
    },
  );
}

export function attachAdminUsersManagementRoutes(
  platform: AdminHono,
  container: AdminPeopleUsersRoutesContainer,
  guards: AdminStaffMutationGuards,
): void {
  platform.get(
    "/users/:userId/source-of-funds",
    requireAmlReview,
    zValidator("param", adminUserIdParamSchema),
    async (c) => {
      const { userId } = c.req.valid("param");
      const rows = await container.admin.sourceOfFunds.listForUser(userId, 20);
      return c.json({ data: rows });
    },
  );

  platform.patch(
    "/users/:userId/role",
    requireUserInvite,
    guards.requireStepUp,
    zValidator("param", userIdParamSchema),
    zValidator("json", adminSetRoleBodySchema),
    async (c) => {
      const { userId } = c.req.valid("param");
      const { role, staffRole: targetStaffRole } = c.req.valid("json");
      const actorRole = c.get("userRole") ?? "client";
      const actorId = c.get("userId") as string;
      const actorStaff = c.get("userStaffRoles") as StaffRoles | undefined;
      const setOut = await container.admin.users.setRole(
        actorRole,
        actorId,
        userId,
        role,
        actorStaff,
        targetStaffRole ?? null,
      );
      if (!setOut.ok) {
        return c.json({ error: setOut.message }, asHttpStatus(setOut.status));
      }
      return c.json({ ok: true });
    },
  );

  platform.patch(
    "/users/:userId/staff-role",
    requireUserInvite,
    guards.requireStepUp,
    zValidator("param", userIdParamSchema),
    zValidator("json", adminPatchStaffRoleBodySchema),
    async (c) => {
      const { userId } = c.req.valid("param");
      const { staffRole } = c.req.valid("json");
      const actorRole = c.get("userRole") ?? "client";
      const actorStaff = c.get("userStaffRoles") as StaffRoles | undefined;
      const setOut = await container.admin.users.setStaffRole(
        actorRole,
        c.get("userId") as string,
        userId,
        staffRole,
        actorStaff,
      );
      if (!setOut.ok) {
        return c.json({ error: setOut.message }, asHttpStatus(setOut.status));
      }
      return c.json({ ok: true });
    },
  );

  platform.post(
    "/users/:userId/suspend",
    requireUserModeration,
    guards.requireStepUp,
    zValidator("param", userIdParamSchema),
    zValidator("json", adminSuspendBodySchema),
    async (c) => {
      const { userId } = c.req.valid("param");
      const { reason } = c.req.valid("json");
      await container.admin.users.suspend(actorOf(c), userId, reason);
      return c.json({ ok: true });
    },
  );

  platform.post(
    "/users/:userId/unsuspend",
    requireUserModeration,
    guards.requireStepUp,
    zValidator("param", userIdParamSchema),
    async (c) => {
      const { userId } = c.req.valid("param");
      await container.admin.users.unsuspend(actorOf(c), userId);
      return c.json({ ok: true });
    },
  );

  platform.get(
    "/users/:userId/activity",
    requireClientActivity,
    zValidator("param", userIdParamSchema),
    zValidator("query", activityQuerySchema),
    async (c) => {
      const { userId } = c.req.valid("param");
      const { limit } = c.req.valid("query");
      const actorRole = c.get("userRole") ?? "client";
      const actorStaff = c.get("userStaffRoles") as StaffRoles | undefined;
      const data = await container.admin.users.activityFor(actorRole, actorStaff, userId, limit);
      return c.json({ data });
    },
  );

  platform.get(
    "/users/:userId/bids",
    requireClientBids,
    zValidator("param", userIdParamSchema),
    zValidator("query", userBidsQuerySchema),
    async (c) => {
      const { userId } = c.req.valid("param");
      const { limit, offset } = c.req.valid("query");
      const actorRole = c.get("userRole") ?? "client";
      const actorStaff = c.get("userStaffRoles") as StaffRoles | undefined;
      const data = await container.admin.users.bidsFor(actorRole, actorStaff, userId, {
        limit,
        offset,
      });
      return c.json({ data });
    },
  );

  platform.patch(
    "/users/:userId/profile",
    requireUserInvite,
    zValidator("param", userIdParamSchema),
    zValidator("json", updateProfileNameFormSchema),
    async (c) => {
      const { userId } = c.req.valid("param");
      const body = c.req.valid("json");
      if (body.name == null) {
        return c.json({ error: "name is required" }, 400);
      }
      await container.admin.users.updateProfileName(actorOf(c), userId, body.name);
      return c.json({ ok: true });
    },
  );
}
