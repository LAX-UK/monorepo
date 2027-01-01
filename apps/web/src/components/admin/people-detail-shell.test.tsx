import type { ClientLaxAuctionsView } from "@/lib/admin/people/client-lax-auctions.vm";
import type { AdminUserDetailPayload } from "@/lib/data/http/admin.server";
import { pinClock } from "@/test/pin-clock";
import { StaffTooltipProvider } from "@auction/staff-ui";
import { render as baseRender, fireEvent, screen, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { PeopleDetailShell } from "./people-detail-shell";

// The overflow menu is a Radix popover, slow to open in jsdom; it renders its actions in place.
vi.mock("@auction/staff-ui", async (importOriginal) => {
  const kit = await importOriginal<typeof import("@auction/staff-ui")>();
  return {
    ...kit,
    OverflowMenu: ({
      actions,
      label,
    }: {
      actions: readonly { id: string; label: string; tone?: string; onSelect?: () => void }[];
      label: string;
    }) => (
      <ul aria-label={label}>
        {actions.map((action) => (
          <li key={action.id}>
            <button type="button" role="menuitem" data-tone={action.tone} onClick={action.onSelect}>
              {action.label}
            </button>
          </li>
        ))}
      </ul>
    ),
  };
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/admin/clients/user_1",
}));
vi.mock("@/lib/actions/admin", () => ({
  adminResetTwoFactorResultAction: vi.fn(),
  adminSetUserRoleResultAction: vi.fn(),
  adminSuspendUserResultAction: vi.fn(),
  adminUnsuspendUserResultAction: vi.fn(),
}));
vi.mock("@/lib/actions/admin/field-updates", () => ({
  adminUpdateClientDisplayNameFieldAction: vi.fn(),
}));
vi.mock("@/lib/legal-entity/acting-context.actions", () => ({
  startAdminImpersonationAfterLookup: vi.fn(),
}));
vi.mock("@/lib/ui/notify", () => ({
  notify: { success: vi.fn(), error: vi.fn(), action: vi.fn() },
}));
vi.mock("@/lib/auth/step-up/use-step-up-coordinator", () => ({
  redirectToHostedReauth: vi.fn(),
  recentReauthAttempt: () => false,
}));

const render = (ui: ReactElement) => baseRender(<StaffTooltipProvider>{ui}</StaffTooltipProvider>);

function client(overrides: Partial<AdminUserDetailPayload> = {}): AdminUserDetailPayload {
  return {
    id: "user_1",
    email: "ada@example.com",
    name: "Ada Lovelace",
    firstName: "Ada",
    lastName: "Lovelace",
    role: "client",
    staffRole: null,
    createdAt: "2026-03-12T10:00:00.000Z",
    updatedAt: "2026-03-13T10:00:00.000Z",
    suspendedAt: null,
    image: null,
    mobile: null,
    mobileCountry: null,
    emailVerified: true,
    emailStatus: "ok",
    signupPersona: null,
    twoFactorEnabled: true,
    kycStatus: "approved",
    kycVerifiedAt: null,
    kycRetryCount: 0,
    deletionRequestedAt: null,
    securityStatusAvailable: true,
    signInMethodKinds: null,
    suspendedReason: null,
    dateOfBirth: null,
    emailStatusChangedAt: null,
    pendingNewEmail: null,
    emailChangeExpiresAt: null,
    currentKycSessionId: null,
    amlHoldStatus: null,
    amlHoldReason: null,
    amlHoldAt: null,
    laxAuctionsJoinedAt: null,
    laxAuctionsFirstSignedInAt: null,
    laxAuctionsLastSignedInAt: null,
    laxAuctionsRecordedFrom: null,
    ...overrides,
  };
}

const tabs = [{ id: "overview", label: "Overview", content: <p>Overview content</p> }];

function shell(
  access: { canModerate: boolean; canManageRoles: boolean; canModerateStaff?: boolean },
  user = client(),
  extra: Partial<Parameters<typeof PeopleDetailShell>[0]> = {},
) {
  return (
    <PeopleDetailShell
      user={user}
      listHref="/admin/clients"
      listLabel="Clients"
      access={{ canModerateStaff: true, ...access }}
      tabs={tabs}
      {...extra}
    />
  );
}

pinClock("2026-12-15T12:00:00Z");

describe("PeopleDetailShell header actions", () => {
  it("gives a moderator and role manager Change role and every account action, destructive last", async () => {
    render(shell({ canModerate: true, canManageRoles: true }));

    expect(screen.getByRole("button", { name: "Change role" })).toBeInTheDocument();
    expect(screen.queryByText(/view only/i)).toBeNull();
    // No fake primary action on a person's page.
    expect(screen.queryByRole("button", { name: /^(save|create|publish)/i })).toBeNull();

    const items = (await screen.findAllByRole("menuitem")).map((item) => item.textContent);
    expect(items).toEqual([
      "Copy user ID",
      "Copy email",
      "Reset two-step verification",
      "Suspend account",
    ]);
  });

  it("offers a moderator who cannot manage roles the account actions but not Change role", async () => {
    render(shell({ canModerate: true, canManageRoles: false }));

    expect(screen.queryByRole("button", { name: "Change role" })).toBeNull();
    expect(await screen.findByRole("menuitem", { name: "Suspend account" })).toBeInTheDocument();
  });

  it("hides Suspend from a non-administrator when the person holds a lax admin role", async () => {
    render(
      shell({ canModerate: true, canManageRoles: false, canModerateStaff: false }, client(), {
        holdsLaxAdminRole: true,
      }),
    );

    expect(await screen.findByRole("menuitem", { name: "Copy user ID" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Suspend account" })).toBeNull();
  });

  it("offers Suspend on a person without a lax admin role to a non-administrator", async () => {
    render(shell({ canModerate: true, canManageRoles: false, canModerateStaff: false }));

    expect(await screen.findByRole("menuitem", { name: "Suspend account" })).toBeInTheDocument();
  });

  it("shows a read-only viewer who they are with copy actions only", async () => {
    render(shell({ canModerate: false, canManageRoles: false }));

    expect(screen.getByText(/view only/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Change role" })).toBeNull();
    expect(screen.queryByRole("button", { name: /rename/i })).toBeNull();

    const items = (await screen.findAllByRole("menuitem")).map((item) => item.textContent);
    expect(items).toEqual(["Copy user ID", "Copy email"]);
  });

  it("offers Unsuspend, not Suspend, for a suspended account", async () => {
    render(
      shell(
        { canModerate: true, canManageRoles: false },
        client({ suspendedAt: "2026-04-01T00:00:00.000Z" }),
      ),
    );

    expect(await screen.findByRole("menuitem", { name: "Unsuspend account" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Suspend account" })).toBeNull();
  });

  it("opens the role dialog from Change role with Cancel focused", async () => {
    render(shell({ canModerate: false, canManageRoles: true }));

    fireEvent.click(screen.getByRole("button", { name: "Change role" }));
    expect(await screen.findByText("Change Ada Lovelace's role")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
  });
});

describe("PeopleDetailShell header facts", () => {
  it("says Not verified in words for identity, never the stored value", () => {
    render(
      shell(
        { canModerate: true, canManageRoles: true },
        client({ kycStatus: "unverified", emailVerified: false }),
      ),
    );

    const header = screen.getByRole("heading", { level: 1 }).closest("header") ?? document.body;
    expect(within(header).getByText("Not verified", { selector: "span span" })).toBeInTheDocument();
    // Email verification is said once, in Security and verification, not in the header.
    expect(screen.queryByText(/· Not verified/)).toBeNull();
    expect(screen.queryByText(/unverified/i)).toBeNull();
  });

  it("shows account standing and identity as the two badges", () => {
    render(shell({ canModerate: true, canManageRoles: true }));

    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.getByText("Verified")).toBeInTheDocument();
    // Two-step lives in Security and verification only.
    expect(screen.queryByText("Two-step")).toBeNull();
  });

  it("shows every role a staff member holds instead of an identity badge", () => {
    render(
      shell(
        { canModerate: true, canManageRoles: true },
        client({
          role: "staff",
          staffRole: "finance",
          staffRoles: ["finance", "fulfilment"],
          kycStatus: "unverified",
        }),
        { showContextRail: false },
      ),
    );

    expect(screen.getByText("Finance and Fulfilment")).toBeInTheDocument();
    expect(screen.queryByText("Not verified")).toBeNull();
  });

  it("lists what needs attention with where to fix it", () => {
    render(
      shell({ canModerate: true, canManageRoles: true }, client(), {
        attentionItems: [
          {
            id: "aml",
            message: "Watchlist screening awaiting review",
            href: "?tab=overview#aml",
            severity: "warning",
          },
        ],
      }),
    );

    expect(screen.getByText("Watchlist screening awaiting review")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Review" })).toHaveAttribute(
      "href",
      "?tab=overview#aml",
    );
  });
});

describe("PeopleDetailShell LAX Auctions", () => {
  const visible = (
    overrides: Partial<Extract<ClientLaxAuctionsView, { visible: true }>> = {},
  ): ClientLaxAuctionsView => ({
    visible: true,
    recordedFrom: "2026-01-11T00:00:00.000Z",
    joinedVia: false,
    state: "signed_in",
    firstSignedInAt: "2026-01-14T04:53:00.000Z",
    lastSignedInAt: "2026-02-24T19:12:00.000Z",
    ...overrides,
  });
  const joinedLine = () => screen.getByText("Joined").parentElement as HTMLElement;
  const account = { canModerate: false, canManageRoles: false };

  it("adds via LAX Auctions to the Joined line of an account that joined there", () => {
    render(
      shell(account, client({ createdAt: "2026-01-14T04:49:00.000Z" }), {
        laxAuctions: visible({ joinedVia: true }),
      }),
    );
    expect(joinedLine()).toHaveTextContent("JoinedWed 14 Jan, 04:49 GMT · via LAX Auctions");
    expect(screen.getByRole("heading", { name: "LAX Auctions" })).toBeInTheDocument();
  });

  it("leaves the Joined line alone for an existing account that signed in there", () => {
    render(shell(account, client(), { laxAuctions: visible() }));
    expect(joinedLine()).not.toHaveTextContent("via LAX Auctions");
    expect(screen.getByRole("heading", { name: "LAX Auctions" })).toBeInTheDocument();
  });

  it("shows no LAX Auctions line or section before recording starts", () => {
    render(shell(account, client(), { laxAuctions: { visible: false } }));
    expect(screen.queryByText(/via LAX Auctions/)).toBeNull();
    expect(screen.queryByRole("heading", { name: "LAX Auctions" })).toBeNull();
  });

  it("shows none on a staff member's page, which has no side panel", () => {
    render(
      shell(account, client({ role: "staff", staffRole: "administrator" }), {
        laxAuctions: visible({ joinedVia: true }),
      }),
    );
    expect(screen.queryByRole("heading", { name: "LAX Auctions" })).toBeNull();
    expect(screen.queryByText(/via LAX Auctions/)).toBeNull();
  });
});

describe("PeopleDetailShell sections", () => {
  it("shows tabs only when there is more than one section", () => {
    const { rerender } = render(shell({ canModerate: true, canManageRoles: true }));
    expect(screen.queryByRole("navigation", { name: "Client sections" })).toBeNull();

    rerender(
      <StaffTooltipProvider>
        {shell({ canModerate: true, canManageRoles: true }, client(), {
          tabs: [...tabs, { id: "bids", label: "Bids", content: <p>Bids content</p>, count: 4 }],
        })}
      </StaffTooltipProvider>,
    );
    const nav = screen.getByRole("navigation", { name: "Client sections" });
    expect(within(nav).getByRole("link", { name: /Bids/ })).toHaveAttribute(
      "href",
      "/admin/clients/user_1?tab=bids",
    );
  });

  it("switches sections in place, without asking the server for the page again", () => {
    const pushState = vi.spyOn(window.history, "pushState");
    render(
      shell({ canModerate: true, canManageRoles: true }, client(), {
        tabs: [...tabs, { id: "bids", label: "Bids", content: <p>Bids content</p>, count: 4 }],
      }),
    );
    const nav = screen.getByRole("navigation", { name: "Client sections" });

    fireEvent.click(within(nav).getByRole("link", { name: /Bids/ }));

    expect(pushState).toHaveBeenCalledWith(null, "", "/admin/clients/user_1?tab=bids");
    pushState.mockRestore();
    window.history.replaceState(null, "", "/");
  });
});
