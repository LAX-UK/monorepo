import { ExpectedGuestsPanel } from "@/components/admin/expected-guests-panel";
import { useExpectedGuestActions } from "@/components/admin/expected-guests/use-expected-guest-actions";
import { adminUndoCheckInResultAction } from "@/lib/actions/admin";
import type { AdminExpectedGuestRow } from "@/lib/data/http/admin-expected-guests.server";
import type { SaleDeliveryMode } from "@auction/types";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/actions/admin", () => ({
  adminChangePaddleResultAction: vi.fn(),
  adminUndoCheckInResultAction: vi.fn().mockResolvedValue({ ok: true, data: { ok: true } }),
}));

vi.mock("@/lib/admin/saleroom/check-in.client", () => ({
  checkInBidder: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), back: vi.fn() }),
}));

vi.mock("@/lib/auth/step-up/use-step-up-coordinator", () => ({
  redirectToHostedReauth: vi.fn(),
  recentReauthAttempt: () => false,
}));

const segmentOptions = [
  { value: "full_evening", label: "Full evening" },
  { value: "auction_only", label: "Auction only" },
];

const baseGuest = (): AdminExpectedGuestRow => ({
  rsvpId: "rsvp-1",
  userId: "user-1",
  name: "Guest User",
  email: "guest@example.com",
  attendanceSegment: "full_evening",
  galaCheckedInAt: null,
  plusOne: 0,
  kycApproved: true,
  emailVerified: true,
  suspended: false,
  eligibleEntities: [
    {
      id: "le-1",
      displayName: "Guest User",
      role: "owner",
      kind: "individual",
      existingRegistration: null,
    },
  ],
  saleRegistration: null,
});

const arrived = {
  registrationId: "reg-1",
  status: "approved",
  checkedInAt: "2026-06-18T18:05:00.000Z",
  paddleNumber: 142,
};

const panelProps = {
  saleId: "sale-1",
  eventSlug: "lax001",
  eventTitle: "Opening evening",
  segmentOptions,
};

function Menu({
  guest,
  deliveryMode,
}: { guest: AdminExpectedGuestRow; deliveryMode: SaleDeliveryMode }) {
  const { actionsFor } = useExpectedGuestActions("sale-1", deliveryMode);
  return (
    <ul>
      {actionsFor(guest).map((action) => (
        <li key={action.id} data-reason={action.disabledReason ?? ""} data-href={action.href ?? ""}>
          {action.label}
        </li>
      ))}
    </ul>
  );
}

const labels = () => screen.getAllByRole("listitem").map((item) => item.textContent);

describe("ExpectedGuestsPanel", () => {
  it("shows the guest, their attendance and where they stand", () => {
    render(<ExpectedGuestsPanel {...panelProps} deliveryMode="onsite" items={[baseGuest()]} />);

    expect(screen.getAllByText("Guest User").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Full evening").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Ready").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Not arrived").length).toBeGreaterThan(0);
  });

  it("renders human segment labels instead of raw enum values", () => {
    render(
      <ExpectedGuestsPanel
        {...panelProps}
        deliveryMode="hybrid"
        items={[{ ...baseGuest(), attendanceSegment: "auction_only" }]}
      />,
    );

    expect(screen.getAllByText("Auction only").length).toBeGreaterThan(0);
    expect(screen.queryByText("auction_only")).not.toBeInTheDocument();
  });

  it("names what blocks a guest's check-in", () => {
    render(
      <ExpectedGuestsPanel
        {...panelProps}
        deliveryMode="onsite"
        items={[{ ...baseGuest(), kycApproved: false }]}
      />,
    );

    expect(screen.getAllByText("Identity check incomplete").length).toBeGreaterThan(0);
  });

  it("reads arrival first, then the paddle, for a guest who has arrived", () => {
    render(
      <ExpectedGuestsPanel
        {...panelProps}
        deliveryMode="onsite"
        items={[{ ...baseGuest(), saleRegistration: arrived }]}
      />,
    );

    expect(screen.getAllByText("Present \u00b7 paddle 142").length).toBeGreaterThan(0);
  });

  it("reads not arrived with the paddle for a guest who holds one but has not arrived", () => {
    render(
      <ExpectedGuestsPanel
        {...panelProps}
        deliveryMode="onsite"
        items={[{ ...baseGuest(), saleRegistration: { ...arrived, checkedInAt: null } }]}
      />,
    );

    expect(screen.getAllByText("Not arrived \u00b7 paddle 142").length).toBeGreaterThan(0);
  });

  it("counts a guest as checked in by their arrival, not by holding a paddle", () => {
    render(
      <ExpectedGuestsPanel
        {...panelProps}
        deliveryMode="onsite"
        items={[
          { ...baseGuest(), saleRegistration: { ...arrived, checkedInAt: null } },
          {
            ...baseGuest(),
            rsvpId: "rsvp-2",
            userId: "user-2",
            email: "second@example.com",
            saleRegistration: arrived,
          },
        ]}
      />,
    );

    expect(
      screen.getByText(/2 expected, 0 at the gala, 1 checked in, 2 with a paddle\./),
    ).toBeInTheDocument();
  });

  it("explains an empty search instead of showing a blank table", () => {
    render(<ExpectedGuestsPanel {...panelProps} deliveryMode="onsite" items={[]} />);

    expect(screen.getByText("No matching guests")).toBeInTheDocument();
  });
});

describe("useExpectedGuestActions", () => {
  it("offers mark present first on a hybrid sale, then a paddle", () => {
    render(<Menu guest={baseGuest()} deliveryMode="hybrid" />);

    expect(labels()).toEqual(["Mark present", "Give paddle", "Open client"]);
  });

  it("offers only a paddle on an onsite sale", () => {
    render(<Menu guest={baseGuest()} deliveryMode="onsite" />);

    expect(labels()).toEqual(["Assign paddle", "Open client"]);
  });

  it("holds check-in back, with the reason, while the account has issues", () => {
    render(<Menu guest={{ ...baseGuest(), kycApproved: false }} deliveryMode="onsite" />);

    const paddle = screen.getByText("Assign paddle");
    expect(paddle).toHaveAttribute("data-reason", "Resolve the account issues first");
  });

  it("points a guest with no buying entity to the desk check-in", () => {
    render(<Menu guest={{ ...baseGuest(), eligibleEntities: [] }} deliveryMode="onsite" />);

    expect(screen.getByText("Open desk check-in")).toHaveAttribute("data-href", "#check-in");
    expect(screen.getByText("Assign paddle")).toHaveAttribute(
      "data-reason",
      "Set the guest up at the desk first",
    );
  });

  it("offers change paddle and undo check-in for a guest who has arrived with a paddle", () => {
    render(<Menu guest={{ ...baseGuest(), saleRegistration: arrived }} deliveryMode="onsite" />);

    expect(labels()).toEqual(["Change paddle", "Undo check-in", "Open client"]);
  });

  it("lets a guest who holds a paddle and has not arrived check in with it, on onsite and hybrid sales", () => {
    for (const deliveryMode of ["onsite", "hybrid"] as const) {
      const { unmount } = render(
        <Menu
          guest={{ ...baseGuest(), saleRegistration: { ...arrived, checkedInAt: null } }}
          deliveryMode={deliveryMode}
        />,
      );

      expect(labels()).toEqual(["Check in", "Change paddle", "Open client"]);
      unmount();
    }
  });

  it("still offers the way back after an undone check-in: Check in is the first action", () => {
    render(
      <Menu
        guest={{ ...baseGuest(), saleRegistration: { ...arrived, checkedInAt: null } }}
        deliveryMode="onsite"
      />,
    );

    expect(screen.queryByText("Undo check-in")).not.toBeInTheDocument();
    expect(labels()[0]).toBe("Check in");
  });

  it("never offers to clear a paddle", () => {
    render(<Menu guest={{ ...baseGuest(), saleRegistration: arrived }} deliveryMode="hybrid" />);

    expect(labels().join(" ")).not.toMatch(/clear/i);
  });

  it("asks before undoing a check-in, says the paddle stays, and then undoes it", async () => {
    function UndoMenu() {
      const { actionsFor, dialogs } = useExpectedGuestActions("sale-1", "onsite");
      const undo = actionsFor({ ...baseGuest(), saleRegistration: arrived }).find(
        (action) => action.id === "undo-check-in",
      );
      return (
        <>
          <button type="button" onClick={() => undo?.onSelect?.()}>
            open
          </button>
          {dialogs}
        </>
      );
    }
    render(<UndoMenu />);
    fireEvent.click(screen.getByText("open"));

    expect(await screen.findByText("Undo check-in for Guest User?")).toBeInTheDocument();
    expect(screen.getByText("They keep paddle 142.")).toBeInTheDocument();
    expect(adminUndoCheckInResultAction).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Undo check-in" }));
    await waitFor(() =>
      expect(adminUndoCheckInResultAction).toHaveBeenCalledWith({
        saleId: "sale-1",
        registrationId: "reg-1",
      }),
    );
  });
});
