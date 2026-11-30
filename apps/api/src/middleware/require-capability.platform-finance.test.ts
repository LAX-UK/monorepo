import type { LegalEntityMemberRole } from "@auction/types";
import { legalEntityMemberRoles } from "@auction/types";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { requirePlatformFinanceWrite } from "./require-capability.js";

function appWith(userRole: string, staffRoles: string[], memberRole?: LegalEntityMemberRole) {
  const app = new Hono<{ Variables: Record<string, unknown> }>();
  app.use("*", async (c, next) => {
    c.set("userRole", userRole);
    c.set("userStaffRoles", staffRoles);
    if (memberRole) {
      c.set("legalEntityContext", {
        legalEntityId: "entity-1",
        userId: "user-1",
        role: memberRole,
        isPrimaryAdmin: false,
      });
    }
    await next();
  });
  app.post("/pay", requirePlatformFinanceWrite, (c) => c.json({ ok: true }));
  return app;
}

describe("requirePlatformFinanceWrite", () => {
  it.each(legalEntityMemberRoles)(
    "never lets a seller organisation %s member through",
    async (member) => {
      const res = await appWith("client", [], member).request("/pay", { method: "POST" });
      expect(res.status).toBe(403);
    },
  );

  it("does not let an organisation membership stand in for a staff finance role", async () => {
    const res = await appWith("staff", ["read_only"], "owner").request("/pay", { method: "POST" });
    expect(res.status).toBe(403);
  });

  it.each(["finance", "administrator"])("lets %s staff through", async (role) => {
    const res = await appWith("staff", [role]).request("/pay", { method: "POST" });
    expect(res.status).toBe(200);
  });
});
