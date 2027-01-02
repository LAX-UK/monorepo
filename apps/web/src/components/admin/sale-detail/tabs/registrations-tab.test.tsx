import { SaleRegistrationsTab } from "@/components/admin/sale-detail/tabs/registrations-tab";
import { useSaleRegistrationActions } from "@/components/admin/sale-detail/tabs/use-sale-registration-actions";
import type { AdminSaleRegistrationRow } from "@/lib/data/http/admin-sale-registrations.types";
import { SALES_ACCESS } from "@/lib/navigation/staff-nav-access";
import type { Sale } from "@auction/types";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/actions/admin", () => ({
  adminDecideSaleRegistrationResultAction: vi.fn(),
  adminSetSaleRegistrationBidLimitResultAction: vi.fn(),
  adminChangePaddleResultAction: vi.fn(),
  adminUndoCheckInResultAction: vi.fn(),
}));

vi.mock("@/lib/admin/saleroom/check-in.client", () => ({
  checkInBidder: vi.fn(),
  searchCheckInCandidates: vi.fn().mockResolvedValue({ ok: true, data: [] }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

vi.mock("@/lib/auth/step-up/use-step-up-coordinator", () => ({
  redirectToHostedReauth: vi.fn(),
  recentReauthAttempt: () => false,
}));

function registration(overrides: Partial<AdminSaleRegistrationRow> = {}): AdminSaleRegistrationRow {
  return {
    id: "reg-1",
    saleId: "sale-1",
    userId: "user-1",
    buyerLegalEntityId: "le-1",
    status: "pending",
    requestedAt: "2026-06-01T10:00:00.000Z",
    decidedAt: null,
    decidedByUserId: null,
    bidLimit: null,
    paddleNumber: null,
    checkedInAt: null,
    kycStatus: "approved",
    laxNotes: null,
    rejectionReason: null,
    origin: "requested",
    userEmail: "ada@example.com",
    userName: "Ada Lovelace",
    buyerLegalEntityDisplayName: "Ada Lovelace",
    memberRole: null,
    ...overrides,
  };
}

const sale = (deliveryMode: Sale["deliveryMode"] = "online") => ({ deliveryMode }) as Sale;

const baseProps = {
  saleId: "sale-1",
  liveish: true,
  fetchError: null,
};

function Menu({
  row,
  saleroom = false,
  hybrid = false,
}: { row: AdminSaleRegistrationRow; saleroom?: boolean; hybrid?: boolean }) {
  const { actionsFor } = useSaleRegistrationActions({ saleId: "sale-1", saleroom, hybrid });
  return (
    <ul>
      {actionsFor(row).map((action) => (
        <li key={action.id} data-reason={action.disabledReason ?? ""}>
          {action.label}
        </li>
      ))}
    </ul>
  );
}

const labels = () => screen.getAllByRole("listitem").map((item) => item.textContent);

describe("SaleRegistrationsTab", () => {
  it("lists each bidder with their status", () => {
    render(<SaleRegistrationsTab {...baseProps} sale={sale()} rows={[registration()]} />);

    expect(screen.getAllByText("Ada Lovelace").length).toBeGreaterThan(0);
    expect(screen.getAllByText("ada@example.com").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Pending").length).toBeGreaterThan(0);
  });

  it("says what will appear when there are no registrations", () => {
    render(<SaleRegistrationsTab {...baseProps} sale={sale()} rows={[]} />);

    expect(screen.getByText("No registrations yet")).toBeInTheDocument();
  });

  it("shows a failed load as an error instead of an empty table", () => {
    render(<SaleRegistrationsTab {...baseProps} sale={sale()} rows={[]} fetchError="Timed out" />);

    expect(screen.getByText("Registrations could not be loaded")).toBeInTheDocument();
    expect(screen.getByText("Timed out")).toBeInTheDocument();
    expect(screen.queryByText("No registrations yet")).not.toBeInTheDocument();
  });

  it("waits for the sale to be scheduled before taking registrations", () => {
    render(<SaleRegistrationsTab {...baseProps} liveish={false} sale={sale()} rows={[]} />);

    expect(screen.getByText("Registrations open with the sale")).toBeInTheDocument();
  });

  describe("online bidders", () => {
    const requested = registration({ status: "approved", paddleNumber: 101 });
    const online = registration({
      id: "reg-2",
      userId: "user-2",
      status: "approved",
      paddleNumber: 147,
      origin: "automatic",
      userName: "Grace Hopper",
      userEmail: "grace@example.com",
      buyerLegalEntityDisplayName: "Grace Hopper",
    });
    const source = () => screen.getByRole("group", { name: "Registration source" });

    it("keeps online bidders out of the default view and names each row's source", () => {
      render(<SaleRegistrationsTab {...baseProps} sale={sale()} rows={[requested, online]} />);

      expect(screen.getAllByText("Ada Lovelace").length).toBeGreaterThan(0);
      expect(screen.queryByText("Grace Hopper")).not.toBeInTheDocument();
      expect(screen.getAllByText("Requested").length).toBeGreaterThan(0);
    });

    it("finds an online bidder by name from the default view", () => {
      render(<SaleRegistrationsTab {...baseProps} sale={sale()} rows={[requested, online]} />);

      fireEvent.change(screen.getByRole("searchbox", { name: "Search registrations" }), {
        target: { value: "Grace" },
      });
      fireEvent.submit(screen.getByRole("form", { name: "Search registrations" }));

      expect(screen.getAllByText("Grace Hopper").length).toBeGreaterThan(0);
    });

    it("lists them under the Online bidders filter, with their paddle and source", () => {
      render(<SaleRegistrationsTab {...baseProps} sale={sale()} rows={[requested, online]} />);

      fireEvent.click(within(source()).getByRole("radio", { name: "Online bidders" }));

      expect(screen.getAllByText("Grace Hopper").length).toBeGreaterThan(0);
      expect(screen.queryByText("Ada Lovelace")).not.toBeInTheDocument();
      expect(screen.getAllByText("Online").length).toBeGreaterThan(0);
      expect(screen.getAllByText("147").length).toBeGreaterThan(0);
    });

    it("tells staff why the Online bidders list is empty", () => {
      render(<SaleRegistrationsTab {...baseProps} sale={sale()} rows={[requested]} />);

      fireEvent.click(within(source()).getByRole("radio", { name: "Online bidders" }));

      expect(screen.getByText("No online bidders yet")).toBeInTheDocument();
      expect(
        screen.getByText("Bidders who don't need to register get a paddle when they first bid."),
      ).toBeInTheDocument();
    });

    it("splits requests from desk check-ins", () => {
      const desk = registration({
        id: "reg-3",
        origin: "desk",
        userName: "Alan Turing",
        buyerLegalEntityDisplayName: "Alan Turing",
      });
      render(<SaleRegistrationsTab {...baseProps} sale={sale()} rows={[requested, desk]} />);

      fireEvent.click(within(source()).getByRole("radio", { name: "Desk" }));

      expect(screen.getAllByText("Alan Turing").length).toBeGreaterThan(0);
      expect(screen.queryByText("Ada Lovelace")).not.toBeInTheDocument();
    });

    it("offers no Online bidders filter where every bidder registers", () => {
      render(<SaleRegistrationsTab {...baseProps} sale={sale("onsite")} rows={[requested]} />);

      expect(
        within(source()).queryByRole("radio", { name: "Online bidders" }),
      ).not.toBeInTheDocument();
    });
  });

  it("adds in-room check-in to a saleroom sale", () => {
    render(<SaleRegistrationsTab {...baseProps} sale={sale("onsite")} rows={[]} />);

    expect(screen.getByText("In-room check-in")).toBeInTheDocument();
  });
});

describe("useSaleRegistrationActions", () => {
  it("approves or rejects a pending request, with reject last", () => {
    render(<Menu row={registration()} />);

    expect(labels()).toEqual(["Approve", "Open client", "Reject"]);
  });

  it("offers only the bid limit on an approved online registration", () => {
    render(<Menu row={registration({ status: "approved" })} />);

    expect(labels()).toEqual(["Set bid limit", "Open client"]);
  });

  it("offers to change a limit the registration already has", () => {
    render(<Menu row={registration({ status: "approved", bidLimit: "25000.00" })} />);

    expect(labels()).toEqual(["Change bid limit", "Open client"]);
  });

  it("needs the sales permission the bid limit route asks for", () => {
    const required: unknown[] = [];
    function Probe() {
      const { actionsFor } = useSaleRegistrationActions({
        saleId: "sale-1",
        saleroom: false,
        hybrid: false,
      });
      required.push(
        actionsFor(registration({ status: "approved" })).find((a) => a.id === "bid-limit")
          ?.requires,
      );
      return null;
    }
    render(<Probe />);

    expect(required[0]).toBe(SALES_ACCESS);
  });

  it("offers a paddle to an approved saleroom bidder who has none", () => {
    render(<Menu row={registration({ status: "approved" })} saleroom />);

    expect(labels()).toEqual(["Assign paddle", "Set bid limit", "Open client"]);
  });

  it("offers Change paddle, never Clear paddle, to an approved saleroom bidder who holds one", () => {
    render(
      <Menu
        row={registration({
          status: "approved",
          paddleNumber: 147,
          checkedInAt: "2026-06-18T18:05:00.000Z",
        })}
        saleroom
      />,
    );

    expect(labels()).toEqual(["Change paddle", "Set bid limit", "Open client"]);
    expect(labels().join(" ")).not.toMatch(/clear/i);
  });

  it("lets an approved saleroom bidder with a paddle check in, keeping it, on onsite and hybrid sales", () => {
    for (const hybrid of [false, true]) {
      const { unmount } = render(
        <Menu
          row={registration({ status: "approved", paddleNumber: 147, checkedInAt: null })}
          saleroom
          hybrid={hybrid}
        />,
      );

      expect(labels()).toEqual(["Check in", "Change paddle", "Set bid limit", "Open client"]);
      unmount();
    }
  });

  it("offers no check-in to a bidder who has already arrived", () => {
    render(
      <Menu
        row={registration({
          status: "approved",
          paddleNumber: 147,
          checkedInAt: "2026-06-18T18:05:00.000Z",
        })}
        saleroom
        hybrid
      />,
    );

    expect(labels()).toEqual(["Change paddle", "Set bid limit", "Open client"]);
  });

  it("offers no paddle action on a registration that is not approved", () => {
    render(<Menu row={registration({ status: "pending", paddleNumber: null })} saleroom />);

    expect(labels()).toEqual(["Approve", "Open client", "Reject"]);
  });

  it("offers the paddle even when the identity check is not complete", () => {
    render(<Menu row={registration({ status: "approved", kycStatus: "pending" })} saleroom />);

    expect(screen.getByText("Assign paddle")).toHaveAttribute("data-reason", "");
  });

  it("lets a hybrid sale mark an approved bidder present", () => {
    render(<Menu row={registration({ status: "approved" })} saleroom hybrid />);

    expect(labels()).toEqual(["Mark present", "Assign paddle", "Set bid limit", "Open client"]);
  });
});
