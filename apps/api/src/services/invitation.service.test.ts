import { LAX_PRODUCT_NAMES } from "@auction/branding";
import type { IEmailService } from "@auction/email";
import type { IUserInvitationRepository, InvitationRow } from "@auction/persistence/interfaces";
import type { IUserRepository } from "@auction/persistence/interfaces";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { InvitationService } from "./invitation.service.js";
import { InviterAuthority } from "./inviter-authority.js";

const SUPER_ADMIN = {
  id: "actor-1",
  email: "admin@example.com",
  name: "Admin",
  role: "staff",
  staffRole: "administrator",
  image: null,
  hasSeenActingContextTooltip: false,
};

function makeInviteRow(overrides?: Partial<InvitationRow>): InvitationRow {
  return {
    id: "inv-1",
    email: "invitee@example.com",
    targetRole: "client",
    targetStaffRole: null,
    tokenHash: "hash",
    status: "pending",
    expiresAt: new Date(Date.now() + 86_400_000),
    openedAt: null,
    lastEmailOutboxId: null,
    acceptedAt: null,
    acceptedUserId: null,
    targetLegalEntityId: null,
    targetLegalEntityMemberRole: null,
    createdByUserId: "someone-else",
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function makeDeps() {
  const invites = {
    insert: vi.fn().mockResolvedValue(undefined),
    findById: vi.fn().mockResolvedValue(null),
    findPendingByTokenHash: vi.fn().mockResolvedValue(null),
    findPendingPlatformByEmail: vi.fn().mockResolvedValue(null),
    accept: vi.fn(),
    listGrants: vi.fn().mockResolvedValue([]),
    listAdmin: vi.fn().mockResolvedValue([]),
    counts: vi.fn().mockResolvedValue({ total: 0, pending: 0, accepted: 0 }),
    updateStatus: vi.fn().mockResolvedValue(undefined),
    markOpenedFirstTouch: vi.fn().mockResolvedValue(undefined),
  } satisfies IUserInvitationRepository;

  const users = {
    findById: vi.fn().mockResolvedValue(SUPER_ADMIN),
    findByEmail: vi.fn().mockResolvedValue(null),
    listIdsByRole: vi.fn(),
    listStaffIdsForSubmissionNotifications: vi.fn(),
    listPublicProfiles: vi.fn(),
    updateActingContextTooltipSeen: vi.fn(),
  } as unknown as IUserRepository;

  const email = {
    enqueue: vi.fn().mockResolvedValue({ outboxId: "outbox-1" }),
  } as unknown as IEmailService;

  // The actor's permission follows the roles in force, not the profile's single role.
  const staffRoles = { listActiveRoles: vi.fn().mockResolvedValue(["administrator"]) };

  const svc = new InvitationService(
    invites,
    users,
    email,
    "https://web.test",
    new InviterAuthority(users, staffRoles),
  );
  return { svc, invites, users, email, staffRoles };
}

describe("InvitationService.create", () => {
  let deps: ReturnType<typeof makeDeps>;
  beforeEach(() => {
    deps = makeDeps();
  });

  it("rejects when actor lacks user.invite", async () => {
    deps.staffRoles.listActiveRoles.mockResolvedValue(["read_only"]);
    const res = await deps.svc.create({
      actorUserId: "actor-1",
      email: "x@example.com",
      targetRole: "client",
    });
    expect(res.isErr() && res.error.status).toBe(403);
    expect(deps.invites.insert).not.toHaveBeenCalled();
  });

  it("H1: rejects (409) when a user already exists for the email", async () => {
    vi.mocked(deps.users.findByEmail).mockResolvedValue({
      ...SUPER_ADMIN,
      id: "existing",
      email: "dupe@example.com",
    });
    const res = await deps.svc.create({
      actorUserId: "actor-1",
      email: "Dupe@Example.com",
      targetRole: "client",
    });
    expect(res.isErr() && res.error.status).toBe(409);
    expect(deps.users.findByEmail).toHaveBeenCalledWith("dupe@example.com");
    expect(deps.invites.insert).not.toHaveBeenCalled();
  });

  it("M2: rejects (409) when a pending platform invite already exists", async () => {
    vi.mocked(deps.invites.findPendingPlatformByEmail).mockResolvedValue(makeInviteRow());
    const res = await deps.svc.create({
      actorUserId: "actor-1",
      email: "invitee@example.com",
      targetRole: "client",
    });
    expect(res.isErr() && res.error.status).toBe(409);
    expect(deps.invites.insert).not.toHaveBeenCalled();
  });

  it("requires staffRole for staff invites", async () => {
    const res = await deps.svc.create({
      actorUserId: "actor-1",
      email: "s@example.com",
      targetRole: "staff",
    });
    expect(res.isErr() && res.error.status).toBe(400);
  });

  it("S3: rejects staffRole on a client invite", async () => {
    const res = await deps.svc.create({
      actorUserId: "actor-1",
      email: "c@example.com",
      targetRole: "client",
      targetStaffRole: "finance",
    });
    expect(res.isErr() && res.error.status).toBe(400);
  });

  it("inserts, lowercases email, enqueues, and succeeds", async () => {
    const res = await deps.svc.create({
      actorUserId: "actor-1",
      email: "  New@Example.com ",
      targetRole: "staff",
      targetStaffRole: "finance",
    });
    expect(res.isOk()).toBe(true);
    expect(deps.invites.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "new@example.com",
        targetStaffRole: "finance",
        grants: [{ product: "bid", role: "finance" }],
      }),
    );
    expect(deps.email.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({ to: "new@example.com", template: "access-invite" }),
    );
  });

  it("names Bid by its product name in the grants row of a client invite", async () => {
    const res = await deps.svc.create({
      actorUserId: "actor-1",
      email: "client-invite@example.com",
      targetRole: "client",
    });
    expect(res.isOk()).toBe(true);
    const call = vi.mocked(deps.email.enqueue).mock.calls[0]?.[0] as {
      vars: { grants: { platform: string; role: string }[] };
    };
    expect(call.vars.grants).toEqual([{ platform: LAX_PRODUCT_NAMES.bid, role: "Client account" }]);
  });

  it("stores one grant per platform and derives the Bid base role", async () => {
    const res = await deps.svc.create({
      actorUserId: "actor-1",
      email: "multi@example.com",
      grants: [
        { product: "shop", role: "broker" },
        { product: "bid", role: "specialist" },
      ],
    });
    expect(res.isOk()).toBe(true);
    expect(deps.invites.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        targetRole: "staff",
        targetStaffRole: "specialist",
        grants: [
          { product: "bid", role: "specialist" },
          { product: "shop", role: "broker" },
        ],
      }),
    );
    const call = vi.mocked(deps.email.enqueue).mock.calls[0]?.[0] as {
      vars: { grants: { platform: string; role: string }[]; actionUrl: string };
    };
    expect(call.vars.grants.map((g) => `${g.platform}:${g.role}`)).toEqual([
      "Bid:Specialist",
      "LAX Admin:Broker",
    ]);
    expect(call.vars.actionUrl).toMatch(
      /^https:\/\/web\.test\/register\?invite=[^&]+&next=%2Finvitations%2Fwelcome%3Fplatforms%3Dbid%2Cshop$/,
    );
  });

  it("stores several Bid roles, with the first as the base role, and names them in one email row", async () => {
    const res = await deps.svc.create({
      actorUserId: "actor-1",
      email: "several@example.com",
      grants: [
        { product: "bid", role: "fulfilment" },
        { product: "bid", role: "sales_manager" },
      ],
    });
    expect(res.isOk()).toBe(true);
    expect(deps.invites.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        targetRole: "staff",
        targetStaffRole: "sales_manager",
        grants: [
          { product: "bid", role: "sales_manager" },
          { product: "bid", role: "fulfilment" },
        ],
      }),
    );
    const call = vi.mocked(deps.email.enqueue).mock.calls[0]?.[0] as {
      vars: { grants: { platform: string; role: string }[]; actionUrl: string };
    };
    expect(call.vars.grants.map((g) => `${g.platform}:${g.role}`)).toEqual([
      "Bid:Sales manager and Fulfilment",
    ]);
    expect(call.vars.actionUrl).toMatch(/platforms%3Dbid$/);
  });

  it("refuses Bid roles one person may not hold together, before anything is stored", async () => {
    const res = await deps.svc.create({
      actorUserId: "actor-1",
      email: "conflict@example.com",
      grants: [
        { product: "bid", role: "finance" },
        { product: "bid", role: "compliance" },
      ],
    });
    expect(res.isErr() && res.error).toEqual({
      message:
        "Compliance can't be combined with Finance. Moving money and clearing compliance checks are kept with different people.",
      status: 400,
    });
    expect(deps.invites.insert).not.toHaveBeenCalled();
  });

  it("a Shop-only invite keeps the Bid base role as client", async () => {
    await deps.svc.create({
      actorUserId: "actor-1",
      email: "shop@example.com",
      grants: [{ product: "shop", role: "operations" }],
    });
    expect(deps.invites.insert).toHaveBeenCalledWith(
      expect.objectContaining({ targetRole: "client", targetStaffRole: null }),
    );
  });

  it("invites to several LAX Admin roles, and refuses a forbidden pair", async () => {
    const ok = await deps.svc.create({
      actorUserId: "actor-1",
      email: "editor@example.com",
      grants: [
        { product: "shop", role: "editor" },
        { product: "shop", role: "catalogue_editor" },
      ],
    });
    expect(ok.isOk()).toBe(true);
    const refused = await deps.svc.create({
      actorUserId: "actor-1",
      email: "mixed@example.com",
      grants: [
        { product: "shop", role: "broker" },
        { product: "shop", role: "finance" },
      ],
    });
    expect(refused.isErr() && refused.error).toEqual({
      status: 400,
      message:
        "Finance can't be combined with Broker. Moving money and selling to clients are kept with different people.",
    });
  });

  it("rejects roles that do not exist on the platform", async () => {
    const res = await deps.svc.create({
      actorUserId: "actor-1",
      email: "bad@example.com",
      grants: [{ product: "shop", role: "administrator" }],
    });
    expect(res.isErr() && res.error.status).toBe(400);
    expect(deps.invites.insert).not.toHaveBeenCalled();
  });

  it("invites an existing account to staff access with a sign-in accept link", async () => {
    vi.mocked(deps.users.findByEmail).mockResolvedValue({
      ...SUPER_ADMIN,
      id: "existing",
      email: "client@example.com",
    });
    const res = await deps.svc.create({
      actorUserId: "actor-1",
      email: "client@example.com",
      grants: [{ product: "shop", role: "finance" }],
    });
    expect(res.isOk()).toBe(true);
    const call = vi.mocked(deps.email.enqueue).mock.calls[0]?.[0] as {
      vars: { existingAccount: boolean; actionUrl: string };
    };
    expect(call.vars.existingAccount).toBe(true);
    expect(call.vars.actionUrl).toMatch(/^https:\/\/web\.test\/invitations\/accept\/[\w-]+$/);
  });

  it("SC3: still succeeds when the invite email fails to enqueue", async () => {
    vi.mocked(deps.email.enqueue).mockRejectedValue(new Error("redis down"));
    const res = await deps.svc.create({
      actorUserId: "actor-1",
      email: "new@example.com",
      targetRole: "client",
    });
    expect(res.isOk()).toBe(true);
    expect(deps.invites.insert).toHaveBeenCalled();
  });

  it("M2: maps a unique-violation on insert to 409", async () => {
    vi.mocked(deps.invites.insert).mockRejectedValue({ code: "23505" });
    const res = await deps.svc.create({
      actorUserId: "actor-1",
      email: "new@example.com",
      targetRole: "client",
    });
    expect(res.isErr() && res.error.status).toBe(409);
  });
});

describe("InvitationService.revoke/resend (H2: not creator-scoped)", () => {
  let deps: ReturnType<typeof makeDeps>;
  beforeEach(() => {
    deps = makeDeps();
  });

  it("revoke succeeds for an invite created by a different admin", async () => {
    vi.mocked(deps.invites.findById).mockResolvedValue(
      makeInviteRow({ createdByUserId: "another-admin" }),
    );
    const res = await deps.svc.revoke({ actorUserId: "actor-1", invitationId: "inv-1" });
    expect(res.isOk()).toBe(true);
    expect(deps.invites.updateStatus).toHaveBeenCalledWith("inv-1", { status: "revoked" });
  });

  it("revoke returns 404 when missing", async () => {
    vi.mocked(deps.invites.findById).mockResolvedValue(null);
    const res = await deps.svc.revoke({ actorUserId: "actor-1", invitationId: "inv-x" });
    expect(res.isErr() && res.error.status).toBe(404);
  });

  it("revoke returns 400 when not pending", async () => {
    vi.mocked(deps.invites.findById).mockResolvedValue(makeInviteRow({ status: "accepted" }));
    const res = await deps.svc.revoke({ actorUserId: "actor-1", invitationId: "inv-1" });
    expect(res.isErr() && res.error.status).toBe(400);
  });

  it("resend succeeds for an invite created by a different admin and rotates the token", async () => {
    vi.mocked(deps.invites.findById).mockResolvedValue(
      makeInviteRow({ createdByUserId: "another-admin" }),
    );
    const res = await deps.svc.resend({ actorUserId: "actor-1", invitationId: "inv-1" });
    expect(res.isOk()).toBe(true);
    expect(deps.invites.updateStatus).toHaveBeenCalledWith(
      "inv-1",
      expect.objectContaining({ tokenHash: expect.any(String) }),
    );
    expect(deps.email.enqueue).toHaveBeenCalled();
  });

  it("resend makes the resender the sender, whose authority was just checked", async () => {
    vi.mocked(deps.invites.findById).mockResolvedValue(
      makeInviteRow({ createdByUserId: "another-admin" }),
    );
    await deps.svc.resend({ actorUserId: "actor-1", invitationId: "inv-1" });
    expect(deps.invites.updateStatus).toHaveBeenCalledWith(
      "inv-1",
      expect.objectContaining({ createdByUserId: "actor-1" }),
    );
  });

  it("resend succeeds for expired invitations and resets status to pending", async () => {
    vi.mocked(deps.invites.findById).mockResolvedValue(
      makeInviteRow({ status: "expired", openedAt: new Date() }),
    );
    const res = await deps.svc.resend({ actorUserId: "actor-1", invitationId: "inv-1" });
    expect(res.isOk()).toBe(true);
    expect(deps.invites.updateStatus).toHaveBeenCalledWith(
      "inv-1",
      expect.objectContaining({
        status: "pending",
        openedAt: null,
        tokenHash: expect.any(String),
      }),
    );
    expect(deps.email.enqueue).toHaveBeenCalled();
  });

  it("resend returns 400 for accepted invitations", async () => {
    vi.mocked(deps.invites.findById).mockResolvedValue(makeInviteRow({ status: "accepted" }));
    const res = await deps.svc.resend({ actorUserId: "actor-1", invitationId: "inv-1" });
    expect(res.isErr() && res.error.status).toBe(400);
  });

  it("resend returns 400 for revoked invitations", async () => {
    vi.mocked(deps.invites.findById).mockResolvedValue(makeInviteRow({ status: "revoked" }));
    const res = await deps.svc.resend({ actorUserId: "actor-1", invitationId: "inv-1" });
    expect(res.isErr() && res.error.status).toBe(400);
  });
});

describe("InvitationService.listInvitations", () => {
  let deps: ReturnType<typeof makeDeps>;
  beforeEach(() => {
    deps = makeDeps();
  });

  it("returns rows and global pending/accepted totals", async () => {
    vi.mocked(deps.invites.listAdmin).mockResolvedValue([]);
    vi.mocked(deps.invites.counts).mockResolvedValue({ total: 5, pending: 2, accepted: 3 });
    const res = await deps.svc.listInvitations({ status: "pending" }, { limit: 10, offset: 0 });
    expect(res.total).toBe(5);
    expect(res.pendingTotal).toBe(2);
    expect(res.acceptedTotal).toBe(3);
    expect(deps.invites.listAdmin).toHaveBeenCalledWith(
      { status: "pending" },
      { limit: 10, offset: 0 },
    );
  });
});
