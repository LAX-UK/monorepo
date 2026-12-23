import type { ConsumeInviteResult } from "@auction/persistence/interfaces";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  type IInvitationAcceptanceUnitOfWork,
  InvitationConsumptionService,
  bidAccessFromInvite,
} from "./invitation-consumption.service.js";
import { StaffRoleAssignmentRefused } from "./staff/staff-role-assignment.service.js";

type Accepted = Extract<ConsumeInviteResult, { outcome: "ok" }>;

function accepted(overrides: Partial<Accepted> = {}): Accepted {
  return {
    outcome: "ok",
    invitationId: "inv-1",
    invitedByUserId: "admin-1",
    targetRole: "staff",
    targetStaffRole: "specialist",
    grants: [{ product: "bid", role: "specialist" }],
    ...overrides,
  };
}

function setup() {
  const invites = { findPendingByTokenHash: vi.fn(), updateStatus: vi.fn() };
  const accept = vi.fn<(...args: unknown[]) => Promise<ConsumeInviteResult>>();
  const setAccess = vi.fn().mockResolvedValue(undefined);
  const standing = vi.fn().mockResolvedValue({ mayInvite: true, name: "Admin" });
  const committed: string[] = [];
  const acceptance: IInvitationAcceptanceUnitOfWork = {
    run: async (work) => {
      const result = await work({ invitations: { accept }, staffAccess: { setAccess } });
      committed.push("commit");
      return result;
    },
  };
  return {
    svc: new InvitationConsumptionService(invites, acceptance, { standing }),
    invites,
    accept,
    setAccess,
    standing,
    committed,
  };
}

describe("bidAccessFromInvite", () => {
  it("makes the person staff with the Bid grant's role", () => {
    expect(bidAccessFromInvite(accepted(), "existing_user")).toEqual({
      role: "staff",
      staffRoles: ["specialist"],
    });
  });

  it("gives every Bid role the invitation grants", () => {
    const several = accepted({
      targetStaffRole: "sales_manager",
      grants: [
        { product: "bid", role: "sales_manager" },
        { product: "bid", role: "fulfilment" },
        { product: "shop", role: "broker" },
      ],
    });
    expect(bidAccessFromInvite(several, "new_user")).toEqual({
      role: "staff",
      staffRoles: ["sales_manager", "fulfilment"],
    });
  });

  it("gives a new account the invitation's base role and leaves an existing one alone", () => {
    const shopOnly = accepted({
      targetRole: "client",
      targetStaffRole: null,
      grants: [{ product: "shop", role: "broker" }],
    });
    expect(bidAccessFromInvite(shopOnly, "new_user")).toEqual({ role: "client", staffRoles: [] });
    expect(bidAccessFromInvite(shopOnly, "existing_user")).toBeNull();
  });
});

describe("InvitationConsumptionService.consumeInviteForNewUser", () => {
  let s: ReturnType<typeof setup>;
  beforeEach(() => {
    s = setup();
  });

  it("applies the invitation's Bid roles through the staff roster in the same unit of work", async () => {
    s.accept.mockResolvedValue(accepted());
    const res = await s.svc.consumeInviteForNewUser("tok", "user-1", "a@example.com");
    expect(res.isOk() && res.value).toBe("staff");
    expect(s.setAccess).toHaveBeenCalledWith({
      userId: "user-1",
      role: "staff",
      staffRoles: ["specialist"],
      actorUserId: "admin-1",
      reason: "Accepted staff invitation",
      invitationId: "inv-1",
    });
  });

  it.each([
    ["expired", "Invitation expired"],
    ["email_mismatch", "Email does not match invitation"],
    ["invalid", "Invalid invitation"],
  ] as const)("maps %s to a 400 error and changes no roles", async (outcome, message) => {
    s.accept.mockResolvedValue({ outcome });
    const res = await s.svc.consumeInviteForNewUser("tok", "user-1", "a@example.com");
    expect(res.isErr() && res.error).toEqual({ message, status: 400 });
    expect(s.setAccess).not.toHaveBeenCalled();
  });

  it("refuses with 409 and keeps the invitation when the roster refuses the role", async () => {
    s.accept.mockResolvedValue(accepted());
    s.setAccess.mockRejectedValue(
      new StaffRoleAssignmentRefused("last_administrator", "administrator"),
    );
    const res = await s.svc.consumeInviteForNewUser("tok", "user-1", "a@example.com");
    expect(res.isErr() && res.error.status).toBe(409);
    expect(s.committed).toEqual([]);
  });
});

describe("InvitationConsumptionService.acceptForExistingUser", () => {
  let s: ReturnType<typeof setup>;
  beforeEach(() => {
    s = setup();
  });

  it("returns the grants and leaves Bid access alone without a Bid grant", async () => {
    s.invites.findPendingByTokenHash.mockResolvedValue({ targetLegalEntityId: null });
    s.accept.mockResolvedValue(
      accepted({
        targetRole: "client",
        targetStaffRole: null,
        grants: [{ product: "shop", role: "broker" }],
      }),
    );
    const res = await s.svc.acceptForExistingUser("tok", "user-1", "a@example.com");
    expect(res.isOk() && res.value.grants).toEqual([{ product: "shop", role: "broker" }]);
    expect(s.setAccess).not.toHaveBeenCalled();
  });

  it("refuses organisation invitations, which have their own accept flow", async () => {
    s.invites.findPendingByTokenHash.mockResolvedValue({ targetLegalEntityId: "le-1" });
    const res = await s.svc.acceptForExistingUser("tok", "user-1", "a@example.com");
    expect(res.isErr() && res.error.message).toBe("Invalid invitation");
    expect(s.accept).not.toHaveBeenCalled();
  });

  it("maps email mismatch from the locked accept", async () => {
    s.invites.findPendingByTokenHash.mockResolvedValue(null);
    s.accept.mockResolvedValue({ outcome: "email_mismatch" });
    const res = await s.svc.acceptForExistingUser("tok", "user-1", "a@example.com");
    expect(res.isErr() && res.error.message).toBe("Email does not match invitation");
  });
});

describe("InvitationConsumptionService.validateForRegistration: the sender's access", () => {
  const pendingRow = () =>
    ({
      id: "inv-1",
      email: "a@example.com",
      createdByUserId: "admin-1",
      expiresAt: new Date(Date.now() + 3_600_000),
    }) as never;

  it("accepts an invitation whose sender still holds the access to invite", async () => {
    const s = setup();
    s.invites.findPendingByTokenHash.mockResolvedValue(pendingRow());
    const res = await s.svc.validateForRegistration("tok", "A@example.com");
    expect(res.isOk()).toBe(true);
    expect(s.standing).toHaveBeenCalledWith("admin-1");
  });

  it("refuses before the form is filled in when the sender has lost it, with the usual answer", async () => {
    const s = setup();
    s.invites.findPendingByTokenHash.mockResolvedValue(pendingRow());
    s.standing.mockResolvedValue({ mayInvite: false, name: null });
    const res = await s.svc.validateForRegistration("tok", "a@example.com");
    expect(res.isErr() && res.error).toEqual({ message: "Invalid invitation", status: 400 });
  });
});

describe("InvitationConsumptionService: the sender's access when the invitation is accepted", () => {
  it("refuses and rolls back when the sender no longer holds the access to invite", async () => {
    const s = setup();
    s.accept.mockResolvedValue(accepted());
    s.standing.mockResolvedValue({ mayInvite: false, name: null });
    const res = await s.svc.consumeInviteForNewUser("tok", "user-1", "a@example.com");
    expect(res.isErr() && res.error).toEqual({ message: "Invalid invitation", status: 400 });
    expect(s.standing).toHaveBeenCalledWith("admin-1");
    expect(s.setAccess).not.toHaveBeenCalled();
    expect(s.committed).toEqual([]);
  });

  it("refuses an existing account accepting the same way", async () => {
    const s = setup();
    s.accept.mockResolvedValue(accepted());
    s.standing.mockResolvedValue({ mayInvite: false, name: null });
    const res = await s.svc.acceptForExistingUser("tok", "user-1", "a@example.com");
    expect(res.isErr() && res.error).toEqual({ message: "Invalid invitation", status: 400 });
    expect(s.setAccess).not.toHaveBeenCalled();
  });
});
