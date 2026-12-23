import type { StaffRoles } from "@auction/types";
import {
  createExportBodySchema,
  exportIdParamSchema,
  exportPreviewBodySchema,
} from "@auction/validators";
import { Hono } from "hono";
import type { ContainerExportRoutesSlice } from "../container.js";
import {
  complianceViewerFromContext,
  respondComplianceExportCreate,
  respondComplianceExportDownload,
  respondComplianceHttpJson,
} from "../lib/compliance-route-response.js";
import { zValidator } from "../lib/z-validator.js";
import { createRequireAuth } from "../middleware/require-auth.js";
import { createStaffOnlyStepUp } from "../middleware/require-recent-staff-auth.js";
import type { IAuthenticator } from "../services/interfaces/authenticator.js";

export function createExportRoutes(
  container: ContainerExportRoutesSlice,
  authenticator: IAuthenticator,
) {
  const requireAuth = createRequireAuth(authenticator, {
    isSuspended: (id) => container.userSuspensionChecker.isSuspended(id),
  });
  const exportHttp = container.compliance.exportHttp;

  const r = new Hono<{
    Variables: {
      userId?: string;
      userRole?: string;
      userStaffRoles?: StaffRoles | undefined;
    };
  }>();

  r.use("*", requireAuth);

  // Staff exports carry personal data, so they need a recent sign-in (registry: personal_data_export).
  const requireStaffStepUp = createStaffOnlyStepUp(() => container.compliance.staffStepUp);

  r.post("/", requireStaffStepUp, zValidator("json", createExportBodySchema), async (c) => {
    const result = await exportHttp.createExport({
      viewer: complianceViewerFromContext(c),
      body: c.req.valid("json"),
    });
    return respondComplianceExportCreate(c, result);
  });

  r.post("/preview", requireStaffStepUp, zValidator("json", exportPreviewBodySchema), async (c) => {
    const response = await exportHttp.previewExport({
      viewer: complianceViewerFromContext(c),
      body: c.req.valid("json"),
    });
    return respondComplianceHttpJson(c, response);
  });

  r.get("/", async (c) => {
    const userId = c.get("userId");
    const response = await exportHttp.listExports(userId as string);
    return respondComplianceHttpJson(c, response);
  });

  r.get("/:id", zValidator("param", exportIdParamSchema), async (c) => {
    const userId = c.get("userId") as string;
    const response = await exportHttp.getExport(userId, c.req.valid("param").id);
    return respondComplianceHttpJson(c, response);
  });

  r.get("/:id/download", zValidator("param", exportIdParamSchema), async (c) => {
    const result = await exportHttp.getDownload({
      viewer: complianceViewerFromContext(c),
      exportId: c.req.valid("param").id,
    });
    return respondComplianceExportDownload(c, result);
  });

  r.delete("/:id", zValidator("param", exportIdParamSchema), async (c) => {
    const userId = c.get("userId") as string;
    const response = await exportHttp.cancelExport(userId, c.req.valid("param").id);
    return respondComplianceHttpJson(c, response);
  });

  return r;
}
