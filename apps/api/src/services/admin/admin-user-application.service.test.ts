import { describe, expect, it, vi } from "vitest";
import { AuthzError } from "../../lib/errors.js";
import type { AdminActor } from "../admin-user.service.js";
import { AdminUserApplicationService } from "./admin-user-application.service.js";

const actor: AdminActor = { userId: "staff-1", role: "staff", staffRoles: ["administrator"] };

function build(rows: Array<{ id: string; name: string }>) {
  const adminUsers = { getByIds: vi.fn(async () => rows) };
  const profiles = { updateProfile: vi.fn(async () => undefined) };
  const domainEventSink = { publish: vi.fn(async () => undefined), withTx: vi.fn() };
  const service = new AdminUserApplicationService(
    adminUsers as never,
    profiles as never,
    {} as never,
    domainEventSink as never,
  );
  return { service, adminUsers, profiles, domainEventSink };
}

describe("AdminUserApplicationService.updateProfileName", () => {
  it("renames the person and records who did it, with the name before and after", async () => {
    const { service, adminUsers, profiles, domainEventSink } = build([
      { id: "user-1", name: "Old Name" },
    ]);

    await service.updateProfileName(actor, "user-1", "New Name");

    expect(adminUsers.getByIds).toHaveBeenCalledWith("staff", ["administrator"], ["user-1"]);
    expect(profiles.updateProfile).toHaveBeenCalledWith("user-1", { name: "New Name" });
    expect(domainEventSink.publish).toHaveBeenCalledTimes(1);
    expect(domainEventSink.publish).toHaveBeenCalledWith({
      aggregateType: "user",
      aggregateId: "user-1",
      eventType: "bid.user_renamed_by_staff",
      payload: { previousName: "Old Name", name: "New Name" },
      actorUserId: "staff-1",
      schemaVersion: 1,
    });
  });

  it("records the event only after the rename was accepted", async () => {
    const { service, profiles, domainEventSink } = build([{ id: "user-1", name: "Old Name" }]);
    profiles.updateProfile.mockRejectedValueOnce(new Error("identity unavailable"));

    await expect(service.updateProfileName(actor, "user-1", "New Name")).rejects.toThrow(
      "identity unavailable",
    );
    expect(domainEventSink.publish).not.toHaveBeenCalled();
  });

  it("records nothing when the name did not change", async () => {
    const { service, domainEventSink } = build([{ id: "user-1", name: "Same Name" }]);
    await service.updateProfileName(actor, "user-1", "Same Name");
    expect(domainEventSink.publish).not.toHaveBeenCalled();
  });

  it("refuses an unknown person without renaming anyone", async () => {
    const { service, profiles, domainEventSink } = build([]);
    await expect(service.updateProfileName(actor, "missing", "New Name")).rejects.toBeInstanceOf(
      AuthzError,
    );
    expect(profiles.updateProfile).not.toHaveBeenCalled();
    expect(domainEventSink.publish).not.toHaveBeenCalled();
  });
});
