import { describe, expect, it, vi } from "vitest";
import type { IdentityTwoFactorPolicyView } from "../interfaces/identity-issuer-client.js";
import {
  type OrgPolicyActor,
  TwoFactorPolicyForbiddenError,
  TwoFactorPolicyService,
} from "./two-factor-policy.service.js";

const ENTITY_ID = "00000000-0000-4000-8000-0000000000e1";
const VIEW: IdentityTwoFactorPolicyView = {
  policy: { required: true, setBySubjectId: "usr_owner", setAt: new Date("2026-10-01T00:00:00Z") },
  coverage: { members: 3, enrolled: 2 },
};

function setup(log?: { error: ReturnType<typeof vi.fn> }) {
  const identity = {
    readTwoFactorRequirement: vi.fn().mockResolvedValue({ required: true, sources: [] }),
    readTwoFactorPolicy: vi.fn().mockResolvedValue(VIEW),
    writeTwoFactorPolicy: vi.fn().mockResolvedValue(VIEW),
    readTwoFactorStatuses: vi.fn().mockResolvedValue(new Map([["usr_a", true]])),
  };
  const members = {
    listMembersWithUsers: vi
      .fn()
      .mockResolvedValue([
        { user: { id: "usr_a" } },
        { user: { id: "usr_b" } },
        { user: { id: "usr_a" } },
      ]),
  };
  const audit = { publish: vi.fn().mockResolvedValue(undefined) };
  const service = new TwoFactorPolicyService({
    identity,
    members: members as never,
    audit,
    ...(log ? { log } : {}),
  });
  return { service, identity, members, audit };
}

function actor(overrides: Partial<OrgPolicyActor> = {}): OrgPolicyActor {
  return { userId: "usr_owner", legalEntityId: ENTITY_ID, role: "owner", ...overrides };
}

describe("TwoFactorPolicyService", () => {
  it("writes the staff policy and audits the change", async () => {
    const { service, identity, audit } = setup();
    await service.setStaffPolicy("usr_admin", false);
    expect(identity.writeTwoFactorPolicy).toHaveBeenCalledWith(
      { scope: "staff" },
      { required: false, actorSubjectId: "usr_admin" },
    );
    expect(audit.publish).toHaveBeenCalledWith({
      eventType: "auth.two_factor_policy_changed",
      aggregateType: "platform",
      aggregateId: "platform",
      actorUserId: "usr_admin",
      payload: { scope: "staff", required: false },
    });
  });

  it("records the request before asking Identity, then the applied change", async () => {
    const { service, identity, audit } = setup();
    const order: string[] = [];
    audit.publish.mockImplementation(async (event: { eventType: string }) => {
      order.push(event.eventType);
    });
    identity.writeTwoFactorPolicy.mockImplementation(async () => {
      order.push("identity");
      return VIEW;
    });
    await service.setStaffPolicy("usr_admin", true);
    expect(order).toEqual([
      "auth.two_factor_policy_change_requested",
      "identity",
      "auth.two_factor_policy_changed",
    ]);
    expect(audit.publish).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        aggregateType: "platform",
        actorUserId: "usr_admin",
        payload: { scope: "staff", required: true },
      }),
    );
  });

  it("does not change the policy when the request cannot be recorded", async () => {
    const { service, identity, audit } = setup();
    audit.publish.mockRejectedValueOnce(new Error("audit down"));
    await expect(service.setStaffPolicy("usr_admin", true)).rejects.toThrow("audit down");
    expect(identity.writeTwoFactorPolicy).not.toHaveBeenCalled();
  });

  it("leaves the request on record, without an applied entry, when Identity fails", async () => {
    const { service, identity, audit } = setup();
    identity.writeTwoFactorPolicy.mockRejectedValueOnce(new Error("identity down"));
    await expect(service.setStaffPolicy("usr_admin", true)).rejects.toThrow("identity down");
    expect(audit.publish).toHaveBeenCalledTimes(1);
    expect(audit.publish).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: "auth.two_factor_policy_change_requested" }),
    );
  });

  it("logs and returns the applied policy when the applied entry cannot be written", async () => {
    const log = { error: vi.fn() };
    const { service, identity, audit } = setup(log);
    audit.publish.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("audit down"));
    await expect(service.setStaffPolicy("usr_admin", true)).resolves.toEqual(VIEW);
    expect(identity.writeTwoFactorPolicy).toHaveBeenCalledTimes(1);
    expect(audit.publish).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ eventType: "auth.two_factor_policy_change_requested" }),
    );
    expect(log.error).toHaveBeenCalledTimes(1);
  });

  it("lets an org owner change the org policy", async () => {
    const { service, identity, audit } = setup();
    await service.setOrgPolicy(actor(), true);
    expect(identity.writeTwoFactorPolicy).toHaveBeenCalledWith(
      { scope: "org", legalEntityId: ENTITY_ID },
      { required: true, actorSubjectId: "usr_owner" },
    );
    expect(audit.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        aggregateType: "legal_entity",
        aggregateId: ENTITY_ID,
        payload: { scope: "org", required: true, legalEntityId: ENTITY_ID },
      }),
    );
  });

  it.each([
    ["admin", actor({ role: "admin" })],
    ["impersonating owner", actor({ isImpersonation: true })],
  ])("refuses org policy changes from %s", async (_label, who) => {
    const { service, identity } = setup();
    await expect(service.setOrgPolicy(who, true)).rejects.toBeInstanceOf(
      TwoFactorPolicyForbiddenError,
    );
    expect(identity.writeTwoFactorPolicy).not.toHaveBeenCalled();
  });

  it("returns per-member status to admins without edit rights", async () => {
    const { service, identity } = setup();
    const result = await service.readOrgPolicy(actor({ role: "admin" }));
    expect(identity.readTwoFactorStatuses).toHaveBeenCalledWith(["usr_a", "usr_b"]);
    expect(result.members).toEqual([
      { userId: "usr_a", twoFactorEnabled: true },
      { userId: "usr_b", twoFactorEnabled: null },
    ]);
    expect(result.canEdit).toBe(false);
  });

  it("hides the org policy from non-admin members", async () => {
    const { service } = setup();
    await expect(service.readOrgPolicy(actor({ role: "viewer" }))).rejects.toBeInstanceOf(
      TwoFactorPolicyForbiddenError,
    );
  });
});
