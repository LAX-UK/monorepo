import { LotOtherWaysToBid } from "@/components/lot-page/in-room/lot-other-ways-to-bid";
import { type LotPageViewInput, buildLotPageView } from "@/lib/lot-page/build-lot-page-view";
import { type LotViewerView, NO_LOT_VIEWER } from "@/lib/lot-page/lot-viewer";
import { notify } from "@/lib/ui/notify";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const NOW = new Date("2026-12-02T12:00:00Z");
const HOUR = 3_600_000;

type ContextValue = {
  live: boolean;
  view: ReturnType<typeof buildLotPageView>;
  viewer: LotViewerView;
};
let context: ContextValue;
const invalidate = vi.fn();
const telephoneDialog = vi.fn();

vi.mock("@/components/lot-page/lot-page-view-context", () => ({
  useLotPageViewContext: () => context,
}));
vi.mock("@/components/lot-page/in-room/lot-telephone-dialog.lazy", () => ({
  LazyLotTelephoneDialog: (props: Record<string, unknown>) => {
    telephoneDialog(props);
    return props.open ? <div data-testid="dialog">Telephone dialog</div> : null;
  },
}));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: invalidate }),
}));
vi.mock("@/lib/ui/notify", () => ({ notify: { success: vi.fn(), warning: vi.fn() } }));

const lot = { id: "lot-1", lotNumber: 12, title: "Seated figure" };
const gate = {
  saleId: "sale-1",
  buyerEntities: [{ id: "entity-1", displayName: "Me", memberRole: "individual" as const }],
  mobileDisplay: "07700 900123",
};

type Standing = {
  lifecycle?: LotPageViewInput["lifecycle"];
  msLeft?: number | null;
  telephone?: "none" | "requested" | "booked";
  bookingId?: string | null;
  live?: boolean;
};

function show(standing: Standing = {}) {
  const telephone = standing.telephone ?? "none";
  const viewer: LotViewerView = {
    ...NO_LOT_VIEWER,
    registrationRequired: true,
    registration: "approved",
    inRoom: {
      identityVerified: true,
      absenteeMax: null,
      telephone,
      telephoneBookingId: standing.bookingId ?? null,
      paddle: null,
    },
  };
  const view = buildLotPageView({
    lifecycle: standing.lifecycle ?? "scheduled",
    now: NOW,
    msLeft: standing.msLeft === undefined ? 2 * HOUR : standing.msLeft,
    startsAt: "2026-12-02T14:00:00Z",
    endsAt: null,
    amounts: { starting: "4200.00", current: "4200.00", hammer: null, soldForWithPremium: null },
    estimate: null,
    bidCount: 0,
    reserve: "none",
    nextBid: null,
    extendedByMs: null,
    saleroom: null,
    signedIn: true,
    viewer,
    hybrid: true,
    inRoomViewer: { identityVerified: true, absenteeMax: null, telephone },
  });
  context = { live: standing.live ?? true, view, viewer };
  return render(<LotOtherWaysToBid lot={lot} gate={gate} />);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("the other ways to bid on a hybrid lot", () => {
  it("before the sale offers one telephone button and no second absentee button", () => {
    show();
    expect(screen.getByRole("region", { name: "Other ways to bid" })).toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Book a telephone line" })).toBeInTheDocument();
    expect(screen.queryByText(/absentee/i)).not.toBeInTheDocument();
  });

  it("opens the telephone dialog scoped to the lot", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Book a telephone line" }));
    expect(screen.getByTestId("dialog")).toHaveTextContent("Telephone dialog");
    expect(telephoneDialog).toHaveBeenLastCalledWith(
      expect.objectContaining({
        saleId: "sale-1",
        lotId: "lot-1",
        lotLine: "Lot 12 · Seated figure",
        contactNumber: "07700 900123",
      }),
    );
  });

  it("refreshes the viewer, says so and closes once the line is requested", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Book a telephone line" }));
    const { onBooked } = telephoneDialog.mock.calls.at(-1)?.[0] as { onBooked: () => void };
    act(() => onBooked());
    expect(invalidate).toHaveBeenCalledWith({ queryKey: expect.arrayContaining(["lot-1"]) });
    expect(notify.success).toHaveBeenCalledWith("Telephone line requested");
    expect(screen.queryByTestId("dialog")).not.toBeInTheDocument();
  });

  it.each([
    ["requested", "Telephone line requested"],
    ["booked", "Telephone line booked"],
  ] as const)(
    "a %s line is a line with a link to the booking, not another button",
    (state, text) => {
      show({ telephone: state, bookingId: "book-1" });
      expect(screen.getByText(text)).toBeInTheDocument();
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
      expect(screen.getByRole("link", { name: "View booking" })).toHaveAttribute(
        "href",
        "/bids/telephone/book-1",
      );
    },
  );

  it("after the sale starts asks the bidder to ring client services, with the number", () => {
    show({ lifecycle: "liveSaleroom", msLeft: null });
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByText(/Call client services to bid by telephone\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /\d/ })).toHaveAttribute(
      "href",
      expect.stringMatching(/^tel:/),
    );
  });

  it("draws nothing before the live read, or when the lot has no other way", () => {
    const { container, unmount } = show({ live: false });
    expect(container).toBeEmptyDOMElement();
    unmount();
    const ended = show({ lifecycle: "endedSold", msLeft: null });
    expect(ended.container).toBeEmptyDOMElement();
  });
});
