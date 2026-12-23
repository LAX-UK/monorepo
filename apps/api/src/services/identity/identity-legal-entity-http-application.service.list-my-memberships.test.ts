import { describe, expect, it, vi } from "vitest";
import { IdentityLegalEntityHttpApplicationService } from "./identity-legal-entity-http-application.service.js";

const PERSONAL = { id: "le-1", kind: "individual" };

function service(options: {
  listActive: ReturnType<typeof vi.fn>;
  resolveForUser: ReturnType<typeof vi.fn>;
}) {
  return new IdentityLegalEntityHttpApplicationService(
    { listActiveMembershipsForUser: options.listActive } as never,
    { resolveForUser: options.resolveForUser } as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
}

describe("listMyMemberships", () => {
  it("returns the memberships without provisioning when they exist", async () => {
    const resolveForUser = vi.fn();
    const listActive = vi.fn().mockResolvedValue([PERSONAL]);
    const outcome = await service({ listActive, resolveForUser }).listMyMemberships({
      userId: "u1",
    });
    expect(outcome).toEqual({ kind: "ok", data: [PERSONAL] });
    expect(resolveForUser).not.toHaveBeenCalled();
  });

  it("reads again when provisioning lost a race with a concurrent first read", async () => {
    const resolveForUser = vi.fn().mockRejectedValue(new Error("unique violation"));
    const listActive = vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([PERSONAL]);
    const outcome = await service({ listActive, resolveForUser }).listMyMemberships({
      userId: "u1",
    });
    expect(outcome).toEqual({ kind: "ok", data: [PERSONAL] });
  });

  it("is unavailable when the account is still missing after provisioning", async () => {
    const resolveForUser = vi.fn().mockRejectedValue(new Error("boom"));
    const listActive = vi.fn().mockResolvedValue([]);
    const outcome = await service({ listActive, resolveForUser }).listMyMemberships({
      userId: "u1",
    });
    expect(outcome).toMatchObject({ kind: "err", error: { code: "personal_entity_unavailable" } });
  });
});
