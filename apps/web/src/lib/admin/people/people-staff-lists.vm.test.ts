import type { AdminUserRow } from "@/lib/data/http/admin-users.types";
import type { AdminInvitationSummary } from "@/lib/data/http/invitations.shared";
import { describe, expect, it } from "vitest";
import {
  clientsSort,
  clientsSortHref,
  clientsSortState,
  clientsTeamViews,
  peopleRangeSummary,
  toClientsStaffRows,
} from "./clients-staff-list.vm";
import { invitationsSort, toInvitationStaffRows } from "./invitations-staff-list.vm";
import { toStaffDirectoryRows } from "./staff-directory-list.vm";

const user = (over: Partial<AdminUserRow> = {}): AdminUserRow => ({
  id: "user_1",
  email: "ada@example.com",
  name: "Ada Lovelace",
  firstName: "Ada",
  lastName: "Lovelace",
  role: "client",
  staffRole: null,
  createdAt: "2026-10-01T09:00:00.000Z",
  updatedAt: "2026-10-01T09:00:00.000Z",
  suspendedAt: null,
  image: null,
  mobile: null,
  mobileCountry: null,
  emailVerified: true,
  emailStatus: "ok",
  signupPersona: null,
  twoFactorEnabled: false,
  kycStatus: "unverified",
  kycVerifiedAt: null,
  kycRetryCount: 0,
  deletionRequestedAt: null,
  ...over,
});

describe("people list rows", () => {
  it("reads identity and standing as words, never raw values", () => {
    const [row] = toClientsStaffRows([user({ suspendedAt: "2026-10-02T09:00:00.000Z" })], "");
    expect(row?.identity.label).toBe("Not verified");
    expect(row?.account).toEqual({ label: "Suspended", tone: "danger" });
    expect(row?.persona).toBe("Not set");
  });

  it("carries the staff roles and the lax admin flag onto client rows", () => {
    const [row] = toClientsStaffRows(
      [user({ staffRoles: ["finance"], holdsLaxAdminRole: true })],
      "",
    );
    expect(row?.staffRoles).toEqual(["finance"]);
    expect(row?.holdsLaxAdminRole).toBe(true);
    const [plain] = toClientsStaffRows([user()], "");
    expect(plain?.staffRoles).toEqual([]);
    expect(plain?.holdsLaxAdminRole).toBe(false);
  });

  it("names a staff member's role and the lax tools they use", () => {
    const [row] = toStaffDirectoryRows(
      [user({ role: "staff", staffRole: "finance" })],
      {
        user_1: {
          platforms: [{ product: "bid", role: "finance" }],
          twoFactorEnabled: true,
          lastSignInAt: "2026-10-24T08:00:00.000Z",
        },
      },
      "",
    );
    expect(row?.staffRoleLabel).not.toMatch(/_/);
    expect(row?.access.length).toBe(1);
    expect(row?.twoFactor).toBe(true);
  });

  it("links each row to the person's page, remembering the list it is on", () => {
    const [client] = toClientsStaffRows([user()], "status=active&q=ada");
    expect(client?.href).toBe("/admin/clients/user_1?list=status%3Dactive%26q%3Dada");
    const [plain] = toClientsStaffRows([user()], "");
    expect(plain?.href).toBe("/admin/clients/user_1");
    const [staff] = toStaffDirectoryRows([user({ role: "staff" })], {}, "sort=name_asc");
    expect(staff?.href).toBe("/admin/staff/user_1?list=sort%3Dname_asc");
  });

  it("explains why an accepted invitation cannot be revoked", () => {
    const invitation: AdminInvitationSummary = {
      id: "inv_1",
      email: "new@example.com",
      targetRole: "client",
      targetStaffRole: null,
      grants: [],
      status: "accepted",
      expiresAt: new Date("2026-10-30T09:00:00.000Z"),
      createdAt: new Date("2026-10-23T09:00:00.000Z"),
      openedAt: null,
      inviteEmailLastStatus: "delivered",
      invitedByName: "Sam Staff",
    };
    const [row] = toInvitationStaffRows([invitation]);
    expect(row?.status.label).toBe("Accepted");
    expect(row?.revokeBlocked).toBe("Already accepted");
    expect(row?.delivery).toBe("Delivered");
  });

  it("shows a default sort and keeps the URL clean for it", () => {
    expect(clientsSort.state(undefined)).toEqual({ columnId: "joined", direction: "desc" });
    expect(invitationsSort.param({ columnId: "sent", direction: "desc" })).toBeNull();
    expect(invitationsSort.param({ columnId: "expires", direction: "asc" })).toBe("expires_asc");
  });

  it("carries the LAX Auctions facts onto the row, empty when not recorded", () => {
    const [recorded, plain] = toClientsStaffRows(
      [
        user({
          laxAuctionsJoinedAt: "2026-10-01T09:00:00.000Z",
          laxAuctionsFirstSignedInAt: "2026-10-01T09:04:00.000Z",
        }),
        user({ id: "user_2" }),
      ],
      "",
    );
    expect(recorded).toMatchObject({
      laxJoinedAt: "2026-10-01T09:00:00.000Z",
      laxFirstSignedInAt: "2026-10-01T09:04:00.000Z",
    });
    expect(plain).toMatchObject({ laxJoinedAt: null, laxFirstSignedInAt: null });
  });

  it("adds the 'Joined via LAX Auctions' team view after the three, only once recording started", () => {
    const labels = (views: ReturnType<typeof clientsTeamViews>) => views.map((v) => v.label);
    expect(labels(clientsTeamViews())).toEqual([
      "Identity submitted",
      "Email not verified",
      "Deletion requested",
    ]);
    const views = clientsTeamViews({ laxAuctions: true });
    expect(labels(views)).toEqual([
      "Identity submitted",
      "Email not verified",
      "Deletion requested",
      "Joined via LAX Auctions",
    ]);
    expect(views.at(-1)?.href).toBe("/admin/clients?laxAuctions=joined");
  });

  it("sorts by the first LAX Auctions sign-in newest first, and a second click returns to the default", () => {
    expect(clientsSort.state("lax_first_desc")).toEqual({
      columnId: "laxFirst",
      direction: "desc",
    });
    expect(clientsSortHref({}, { columnId: "laxFirst", direction: "desc" })).toBe(
      "/admin/clients?offset=0&sort=lax_first_desc",
    );
    // The API has no oldest-first order for it.
    expect(
      clientsSortHref({ sort: "lax_first_desc" }, { columnId: "laxFirst", direction: "asc" }),
    ).toBe("/admin/clients?offset=0");
  });

  it("shows only sorts the API accepts, and the LAX Auctions sort only while recording is on", () => {
    const on = { laxAuctions: true };
    const joinedDesc = { columnId: "joined", direction: "desc" };
    expect(clientsSortState("lax_first_desc", on)).toEqual({
      columnId: "laxFirst",
      direction: "desc",
    });
    expect(clientsSortState("lax_first_desc", { laxAuctions: false })).toEqual(joinedDesc);
    // An edited link: lax_first_asc and unknown keys are not API sorts.
    expect(clientsSortState("lax_first_asc", on)).toEqual(joinedDesc);
    expect(clientsSortState("bogus", on)).toEqual(joinedDesc);
    expect(clientsSortState(undefined, on)).toEqual(joinedDesc);
    expect(clientsSortState("name_asc", on)).toEqual({ columnId: "name", direction: "asc" });
  });

  it("summarises the page range", () => {
    expect(peopleRangeSummary(50, 12, 62, { one: "client", other: "clients" })).toBe(
      "51–62 of 62 clients",
    );
  });
});
