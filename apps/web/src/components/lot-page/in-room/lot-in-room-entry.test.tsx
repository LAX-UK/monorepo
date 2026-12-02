import {
  LotInRoomEntry,
  type LotInRoomGate,
} from "@/components/lot-page/in-room/lot-in-room-entry";
import { type LotPageViewInput, buildLotPageView } from "@/lib/lot-page/build-lot-page-view";
import { type LotViewerView, NO_LOT_VIEWER } from "@/lib/lot-page/lot-viewer";
import { notify } from "@/lib/ui/notify";
import type { Lot } from "@auction/types";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const NOW = new Date("2026-12-02T12:00:00Z");
const HOUR = 3_600_000;

type ContextValue = {
  live: boolean;
  view: ReturnType<typeof buildLotPageView>;
  viewer: LotViewerView;
  currentPrice: string;
  nowMs: number;
};
let context: ContextValue;
const invalidate = vi.fn();
const announce = vi.fn();
const bidDialog = vi.fn();
const telephoneDialog = vi.fn();

vi.mock("@/components/lot-page/lot-page-view-context", () => ({
  useLotPageViewContext: () => context,
}));
vi.mock("@/components/lot-page/lot-announcer", () => ({ useAnnounce: () => announce }));
vi.mock("@/components/lot-page/lot-phone-bar", () => ({
  LotPhoneBar: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="phone-bar">{children}</div>
  ),
}));
vi.mock("@/components/lot-page/bid/lot-bid-entry", () => ({
  LotBidEntryPending: () => <p>Loading the latest bid</p>,
}));
vi.mock("@/components/lot-page/bid/bid-dialog-boundary", () => ({
  BidDialogBoundary: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/lot-page/bid/bid-dialog.lazy", () => ({
  preloadBidDialog: () => Promise.resolve({}),
  LazyLotBidDialog: (props: Record<string, unknown>) => {
    bidDialog(props);
    return props.open ? <div data-testid="dialog">Absentee dialog</div> : null;
  },
}));
vi.mock("@/components/lot-page/in-room/lot-telephone-dialog.lazy", () => ({
  LazyLotTelephoneDialog: (props: Record<string, unknown>) => {
    telephoneDialog(props);
    return props.open ? <div data-testid="dialog">Telephone dialog</div> : null;
  },
}));
vi.mock("@/lib/context/lot-ports", () => ({
  useLotPorts: () => ({ bidWriter: {}, absenteeBidWriter: {} }),
}));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: invalidate }),
}));
vi.mock("@/lib/ui/notify", () => ({ notify: { success: vi.fn(), warning: vi.fn() } }));

const lot = {
  id: "lot-1",
  lotNumber: 12,
  title: "Seated figure",
  auctionType: "english",
  startingPrice: "4200.00",
  minBidIncrement: "250.00",
  marketingDetails: { estimate: { low: "6000", high: "9000" } },
} as unknown as Lot;

const gate: LotInRoomGate = {
  hrefs: {
    sign_in: "/login?next=%2Flot%2Fx",
    register: "/sale/spring",
    verify: "/onboarding/identity?next=%2Flot%2Fx",
  },
  saleId: "sale-1",
  deliveryMode: "onsite",
  actingLegalEntityId: "entity-1",
  accountName: null,
  buyerEntities: [{ id: "entity-1", displayName: "Me", memberRole: "individual" }],
  mobileDisplay: "07700 900123",
};

type Standing = {
  signedIn?: boolean;
  registration?: LotViewerView["registration"];
  inRoom?: Partial<NonNullable<LotViewerView["inRoom"]>>;
  lifecycle?: LotPageViewInput["lifecycle"];
  msLeft?: number | null;
};

function contextFor(standing: Standing = {}): ContextValue {
  const signedIn = standing.signedIn ?? true;
  const inRoom = {
    identityVerified: true,
    absenteeMax: null,
    telephone: "none" as const,
    telephoneBookingId: null,
    paddle: null,
    ...standing.inRoom,
  };
  const viewer: LotViewerView = {
    ...NO_LOT_VIEWER,
    registrationRequired: true,
    registration: standing.registration ?? "approved",
    inRoom,
  };
  const view = buildLotPageView({
    lifecycle: standing.lifecycle ?? "inRoomUpcoming",
    now: NOW,
    msLeft: standing.msLeft === undefined ? 2 * HOUR : standing.msLeft,
    startsAt: "2026-12-02T14:00:00Z",
    endsAt: null,
    amounts: { starting: "4200.00", current: "4200.00", hammer: null, soldForWithPremium: null },
    estimate: { low: "6000", high: "9000" },
    bidCount: 0,
    reserve: "none",
    nextBid: null,
    extendedByMs: null,
    saleroom: null,
    signedIn,
    viewer,
    inRoomViewer: {
      identityVerified: inRoom.identityVerified,
      absenteeMax: inRoom.absenteeMax,
      telephone: inRoom.telephone,
    },
  });
  return { live: true, view, viewer, currentPrice: "4200.00", nowMs: NOW.getTime() };
}

function show(standing: Standing = {}) {
  context = contextFor(standing);
  return render(
    <LotInRoomEntry auction={lot} artistName="A. Artist" buyersPremium={null} gate={gate} />,
  );
}

function bar() {
  return screen.queryByTestId("phone-bar");
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("LotInRoomEntry when the sale starts with a dialog open", () => {
  // A fresh element each time, so a rerender is not skipped for an unchanged element.
  const entry = () => (
    <LotInRoomEntry auction={lot} artistName="A. Artist" buyersPremium={null} gate={gate} />
  );
  // The sale starts at 19:00: a minute before, the lot has 60s left; at the start, none.
  const SALE_START = new Date("2026-12-02T19:00:00Z").getTime();
  const at = (now: string) => Math.max(0, SALE_START - new Date(now).getTime());

  it("closes the absentee dialog, focuses the action area and shows the call line", () => {
    context = contextFor({ msLeft: at("2026-12-02T18:59:00Z") });
    const { rerender } = render(entry());
    fireEvent.click(screen.getByRole("button", { name: "Leave an absentee bid" }));
    expect(screen.getByTestId("dialog")).toHaveTextContent("Absentee dialog");

    context = contextFor({ msLeft: at("2026-12-02T19:00:00Z") });
    rerender(entry());

    expect(screen.queryByTestId("dialog")).not.toBeInTheDocument();
    expect(document.getElementById("lot-bid-entry")).toHaveFocus();
    expect(screen.getByText(/Call client services to bid by telephone\./)).toBeInTheDocument();
  });

  it("closes the telephone dialog the same way", () => {
    context = contextFor({ msLeft: at("2026-12-02T18:59:00Z") });
    const { rerender } = render(entry());
    fireEvent.click(screen.getByRole("button", { name: "Book a telephone line" }));
    expect(screen.getByTestId("dialog")).toHaveTextContent("Telephone dialog");

    context = contextFor({ msLeft: at("2026-12-02T19:00:00Z") });
    rerender(entry());

    expect(screen.queryByTestId("dialog")).not.toBeInTheDocument();
    expect(document.getElementById("lot-bid-entry")).toHaveFocus();
  });

  it("leaves a dialog open while the action still offers its step", () => {
    context = contextFor({ msLeft: at("2026-12-02T18:58:00Z") });
    const { rerender } = render(entry());
    fireEvent.click(screen.getByRole("button", { name: "Leave an absentee bid" }));
    context = contextFor({ msLeft: at("2026-12-02T18:59:00Z") });
    rerender(entry());
    expect(screen.getByTestId("dialog")).toBeInTheDocument();
  });
});

describe("LotInRoomEntry", () => {
  it("signed out: sign in to take part, the help sentence, no bid buttons", () => {
    show({ signedIn: false });
    expect(screen.getByRole("link", { name: "Sign in to take part" })).toHaveAttribute(
      "href",
      "/login?next=%2Flot%2Fx",
    );
    expect(screen.getByText("There is no online bidding in this sale.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Leave an absentee bid" })).not.toBeInTheDocument();
    expect(within(bar() as HTMLElement).getByRole("link", { name: "Sign in" })).toBeInTheDocument();
  });

  it("not registered: register for this sale, once, with a Register bar button", () => {
    show({ registration: "none" });
    expect(screen.getAllByText("Register for this sale")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Register for this sale" })).toHaveAttribute(
      "href",
      "/sale/spring",
    );
    expect(
      within(bar() as HTMLElement).getByRole("link", { name: "Register" }),
    ).toBeInTheDocument();
  });

  it("registration pending: says so and offers no bid", () => {
    show({ registration: "pending" });
    expect(screen.getByText("Registration pending")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(bar()).toBeNull();
  });

  it("identity not verified: verify to bid, linked to the identity flow", () => {
    show({ inRoom: { identityVerified: false } });
    expect(screen.getByRole("link", { name: "Verify your identity to bid" })).toHaveAttribute(
      "href",
      "/onboarding/identity?next=%2Flot%2Fx",
    );
    expect(within(bar() as HTMLElement).getByRole("link", { name: "Verify" })).toBeInTheDocument();
  });

  it("ready: absentee main, telephone second, help sentence, never a place-bid button", () => {
    show();
    expect(screen.getByRole("button", { name: "Leave an absentee bid" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Book a telephone line" })).toBeInTheDocument();
    expect(screen.getByText("There is no online bidding in this sale.")).toBeInTheDocument();
    expect(screen.queryByText(/place bid|bid now/i)).not.toBeInTheDocument();
    expect(
      within(bar() as HTMLElement).getByRole("button", { name: "Absentee bid" }),
    ).toBeInTheDocument();
  });

  it("the absentee button opens the dialog at its maximum, in-room and saved as a standing bid", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Leave an absentee bid" }));
    expect(screen.getByTestId("dialog")).toHaveTextContent("Absentee dialog");
    const props = bidDialog.mock.calls.at(-1)?.[0];
    expect(props).toMatchObject({
      start: "maximum",
      modes: ["maximum"],
      scheduled: true,
      inRoom: true,
      legalEntityId: "entity-1",
    });
  });

  it("an absentee bid set: the line, Change absentee bid, and Change on the bar", () => {
    show({ inRoom: { absenteeMax: "3000.00" } });
    expect(screen.getByText("Absentee bid set: up to £3,000")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Change absentee bid" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Leave an absentee bid" })).not.toBeInTheDocument();
    expect(
      within(bar() as HTMLElement).getByRole("button", { name: "Change" }),
    ).toBeInTheDocument();
  });

  it("opens the dialog as a change when a bid is already set", () => {
    show({ inRoom: { absenteeMax: "3000.00" } });
    fireEvent.click(screen.getByRole("button", { name: "Change absentee bid" }));
    expect(bidDialog.mock.calls.at(-1)?.[0]).toMatchObject({ changing: true });
  });

  it("opens the dialog as a new bid when none is set", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Leave an absentee bid" }));
    expect(bidDialog.mock.calls.at(-1)?.[0]).toMatchObject({ changing: false });
  });

  it("says a saved bid once: the toast, not also the announcer", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Leave an absentee bid" }));
    const props = bidDialog.mock.calls.at(-1)?.[0] as {
      onPlaced: (r: { amount: string }) => void;
    };
    act(() => props.onPlaced({ amount: "3000.00" }));
    expect(notify.success).toHaveBeenCalledWith("Absentee bid set: up to £3,000");
    expect(announce).not.toHaveBeenCalled();
  });

  it("the telephone button opens the kit dialog scoped to this lot", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Book a telephone line" }));
    expect(screen.getByTestId("dialog")).toHaveTextContent("Telephone dialog");
    expect(telephoneDialog.mock.calls.at(-1)?.[0]).toMatchObject({
      saleId: "sale-1",
      lotId: "lot-1",
      contactNumber: "07700 900123",
    });
  });

  it("a telephone line requested: the info line, and the booking instead of another request", () => {
    show({ inRoom: { telephone: "requested", telephoneBookingId: "book-1" } });
    expect(screen.getByText("Telephone line requested")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Book a telephone line" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View booking" })).toHaveAttribute(
      "href",
      "/bids/telephone/book-1",
    );
  });

  it("a telephone line booked: the success line and View booking", () => {
    show({ inRoom: { telephone: "booked", telephoneBookingId: "book-1" } });
    expect(screen.getByText("Telephone line booked")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View booking" })).toBeInTheDocument();
  });

  it("an approved bidder sees their paddle", () => {
    show({ inRoom: { paddle: 47 } });
    expect(
      screen.getByText(
        (_, node) =>
          node?.tagName === "P" &&
          node.textContent ===
            "Your paddle: 47. Use it in the room, or for telephone and absentee bids.",
      ),
    ).toBeInTheDocument();
  });

  it("after the sale starts: no buttons, call client services with the number", () => {
    show({ msLeft: 0 });
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByText(/Call client services to bid by telephone\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "+44 800 208 4800" })).toHaveAttribute(
      "href",
      "tel:+448002084800",
    );
  });

  it("room running and a line held: the line stays, View on the bar", () => {
    show({
      lifecycle: "inRoomLive",
      msLeft: null,
      inRoom: { telephone: "booked", telephoneBookingId: "book-1" },
    });
    expect(screen.getByText("Telephone line booked")).toBeInTheDocument();
    expect(within(bar() as HTMLElement).getByRole("link", { name: "View" })).toHaveAttribute(
      "href",
      "/bids/telephone/book-1",
    );
  });

  it("holds the button's place until the lot's live state is read", () => {
    show();
    context = { ...context, live: false };
    render(<LotInRoomEntry auction={lot} artistName={null} buyersPremium={null} gate={gate} />);
    expect(screen.getByText("Loading the latest bid")).toBeInTheDocument();
  });
});
