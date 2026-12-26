import { SaleroomClerkConsole } from "@/features/saleroom/components/clerk-console/saleroom-clerk-console";
import type { AdminSaleroomSessionSnapshot } from "@/lib/data/http/admin.server";
import { notify } from "@/lib/ui/notify";
import type { Lot } from "@auction/types";
import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const { resyncFromServer, feed } = vi.hoisted(() => ({
  resyncFromServer: vi.fn(async () => true),
  feed: {
    events: [] as unknown[],
    status: null as string | null,
    connection: "connected" as "connected" | "reconnecting" | "disconnected",
  },
}));

vi.mock("@/features/saleroom/components/saleroom-live-shell", () => ({
  SaleroomLiveShell: ({
    children,
    initial,
  }: {
    children: (args: {
      session: {
        status: string;
        currentLotId: string | null;
        connectionStatus: "connected" | "reconnecting" | "disconnected";
      };
      activityLog: unknown[];
      liveFeed: unknown[];
      resyncFromServer: () => Promise<boolean>;
    }) => React.ReactNode;
    initial: { status: string; currentLotId: string | null };
  }) =>
    children({
      session: {
        status: feed.status ?? initial.status,
        currentLotId: initial.currentLotId,
        connectionStatus: feed.connection,
      },
      activityLog: [],
      liveFeed: feed.events,
      resyncFromServer,
    }),
}));

vi.mock("@/features/saleroom/components/room-session-open-banner", () => ({
  RoomSessionOpenBanner: () => <div data-testid="left-open-banner" />,
}));
vi.mock("@/features/saleroom/components/clerk-console/clerk-session-toolbar", () => ({
  ClerkSessionToolbar: () => <div data-testid="session-toolbar" />,
}));
vi.mock("@/features/saleroom/components/clerk-console/clerk-console-layout", () => ({
  ClerkConsoleLayout: ({ slots }: { slots: Record<string, React.ReactNode> }) => (
    <div>
      {slots.alerts}
      {slots.sessionBar}
      {slots.sessionToolbar}
      {slots.runway}
      {slots.onBlock}
      {slots.tools}
    </div>
  ),
}));
vi.mock("@/features/saleroom/components/clerk-console/clerk-secondary-tools-rail", () => ({
  ClerkSecondaryToolsRail: ({ slots }: { slots: Record<string, React.ReactNode> }) => (
    <div data-testid="tools-rail">
      {slots.display}
      {slots.telephone}
      {slots.activity}
    </div>
  ),
}));
vi.mock("@/features/saleroom/components/clerk-console/clerk-console-alerts-panel", () => ({
  ClerkConsoleAlertsPanel: ({ alerts }: { alerts: { key: string; title: string }[] }) => (
    <ul>
      {alerts.map((alert) => (
        <li key={alert.key}>{alert.title}</li>
      ))}
    </ul>
  ),
}));
vi.mock("@/features/saleroom/components/clerk-console/clerk-session-bar", () => ({
  ClerkSessionBar: () => <div data-testid="session-bar" />,
}));
vi.mock("@/features/saleroom/components/clerk-console/display-control-panel", () => ({
  DisplayControlPanel: () => <div data-testid="display-control-panel" />,
}));
/** The recheck the console hands its command controls (hammer, pass, advance, bids …). */
const provided = vi.hoisted(() => ({ recheck: null as null | (() => Promise<unknown>) }));
vi.mock("@/features/saleroom/components/clerk-console/lot-on-block-panel", async () => {
  const { useContext } = await import("react");
  const { ClerkRoomRecheckContext } = await import("@/features/saleroom/lib/clerk-room-recheck");
  return {
    LotOnBlockPanel: () => {
      provided.recheck = useContext(ClerkRoomRecheckContext);
      return <div data-testid="lot-on-block-panel" />;
    },
  };
});
vi.mock("@/features/saleroom/components/clerk-console/lot-runway-panel", async () => {
  const { useClerkOffline } = await import("@/features/saleroom/lib/clerk-offline");
  return {
    LotRunwayPanel: () => (
      <div data-testid="lot-runway-panel" data-offline={String(useClerkOffline())} />
    ),
  };
});
vi.mock("@/features/saleroom/components/clerk-console/telephone-lines-panel", () => ({
  TelephoneLinesPanel: () => <div data-testid="telephone-lines-panel" />,
}));
vi.mock("@/features/saleroom/components/clerk-console/saleroom-activity-log", () => ({
  SaleroomActivityLog: () => <div data-testid="activity-log" />,
}));
vi.mock("@/features/saleroom/hooks/use-clerk-paddle-roster", () => ({
  useClerkPaddleRoster: () => ({ roster: [], refreshRoster: vi.fn().mockResolvedValue(undefined) }),
}));
vi.mock("@/hooks/use-clerk-lot-live-price", () => ({
  useClerkLotLiveBidState: () => ({
    currentPrice: "100.00",
    bidCount: 0,
    leaderLabel: null,
    recentBids: [],
    placeBid: vi.fn(),
  }),
}));
const { replace, refresh, router } = vi.hoisted(() => {
  const replace = vi.fn();
  const refresh = vi.fn();
  // One router for the life of the page, as Next.js gives.
  return { replace, refresh, router: { replace, refresh } };
});

vi.mock("next/navigation", () => ({
  useRouter: () => router,
}));
vi.mock("@/lib/ui/notify", () => ({
  notify: { error: vi.fn(), success: vi.fn(), loading: vi.fn() },
}));

const lots: Lot[] = [
  {
    id: "lot-1",
    saleId: "sale-1",
    lotNumber: 1,
    title: "Lot one",
    status: "active",
    currentPrice: "100",
    winnerId: null,
  } as Lot,
];

function sessionSnapshot(
  status: AdminSaleroomSessionSnapshot["session"] extends infer S
    ? S extends { status: infer T }
      ? T
      : never
    : never,
  currentLotId: string | null = null,
): AdminSaleroomSessionSnapshot {
  return {
    session: {
      id: "session-1",
      saleId: "sale-1",
      status,
      currentLotId,
      clerkUserId: "staff-1",
      auctioneerUserId: null,
      startedAt: null,
      endedAt: null,
      displayOverlay: null,
      createdAt: "2026-06-17T09:00:00.000Z",
      updatedAt: "2026-06-17T09:00:00.000Z",
    },
    events: [],
    leftOpen: null,
  };
}

describe("SaleroomClerkConsole left-open banner", () => {
  const leftOpen = { idleHours: 3, saleEndTime: "2026-06-17T17:00:00.000Z" };
  const renderConsole = () => (
    <SaleroomClerkConsole
      saleId="sale-1"
      saleTitle="Evening sale"
      initial={{ ...sessionSnapshot("live", "lot-1"), leftOpen }}
      lots={lots}
    />
  );

  it("shows the banner until a room event arrives, then hides it", () => {
    feed.events = [];
    feed.status = null;
    const { rerender } = render(renderConsole());
    expect(screen.getByTestId("left-open-banner")).toBeInTheDocument();

    feed.events = [{ type: "lot_advanced" }];
    rerender(renderConsole());
    expect(screen.queryByTestId("left-open-banner")).toBeNull();
    feed.events = [];
  });

  it("hides the banner when the session status changes", () => {
    feed.events = [];
    feed.status = null;
    const { rerender } = render(renderConsole());
    expect(screen.getByTestId("left-open-banner")).toBeInTheDocument();

    feed.status = "paused";
    rerender(renderConsole());
    expect(screen.queryByTestId("left-open-banner")).toBeNull();
    feed.status = null;
  });
});

describe("SaleroomClerkConsole once the sale has ended", () => {
  const endedConsole = () => (
    <SaleroomClerkConsole
      saleId="sale-1"
      saleTitle="Evening sale"
      saleStatus="ended"
      initial={sessionSnapshot("ended")}
      lots={lots}
    />
  );

  it("shows a read-only record, not the setup controls", () => {
    feed.events = [];
    feed.status = null;
    refresh.mockClear();
    render(endedConsole());

    expect(screen.getByText("Sale ended")).toBeInTheDocument();
    expect(screen.queryByText("Check in bidders before going live")).toBeNull();
    expect(screen.queryByTestId("tools-rail")).toBeNull();
    expect(screen.queryByTestId("display-control-panel")).toBeNull();
    expect(screen.getByTestId("activity-log")).toBeInTheDocument();
  });

  it("reads the page again when the room closes while the console is open", () => {
    feed.events = [];
    feed.status = null;
    const live = () => (
      <SaleroomClerkConsole
        saleId="sale-1"
        saleTitle="Evening sale"
        saleStatus="active"
        initial={sessionSnapshot("live", "lot-1")}
        lots={lots}
      />
    );
    const { rerender } = render(live());
    refresh.mockClear();

    feed.status = "ended";
    rerender(live());
    expect(refresh).toHaveBeenCalled();
    feed.status = null;
  });
});

describe("SaleroomClerkConsole phase layout", () => {
  it("shows setup session toolbar before the session is live", () => {
    render(
      <SaleroomClerkConsole
        saleId="sale-1"
        saleTitle="Evening sale"
        initial={sessionSnapshot("none")}
        lots={lots}
      />,
    );

    expect(screen.getByTestId("session-toolbar")).toBeInTheDocument();
    expect(screen.getByTestId("tools-rail")).toBeInTheDocument();
  });

  it("shows selling panels when live with a lot on block", () => {
    render(
      <SaleroomClerkConsole
        saleId="sale-1"
        saleTitle="Evening sale"
        initial={sessionSnapshot("live", "lot-1")}
        lots={lots}
      />,
    );

    expect(screen.getByTestId("lot-on-block-panel")).toBeInTheDocument();
    expect(screen.getByTestId("lot-runway-panel")).toBeInTheDocument();
  });

  it("shows session toolbar when session is paused", () => {
    render(
      <SaleroomClerkConsole
        saleId="sale-1"
        saleTitle="Evening sale"
        initial={sessionSnapshot("paused", "lot-1")}
        lots={lots}
      />,
    );

    expect(screen.getByTestId("session-toolbar")).toBeInTheDocument();
  });

  it("shows tools rail when live with a lot on block", () => {
    render(
      <SaleroomClerkConsole
        saleId="sale-1"
        saleTitle="Evening sale"
        initial={sessionSnapshot("live", "lot-1")}
        lots={lots}
      />,
    );

    expect(screen.getByTestId("tools-rail")).toBeInTheDocument();
    expect(screen.getByTestId("display-control-panel")).toBeInTheDocument();
  });

  it("toasts the message an action left for the page", async () => {
    replace.mockClear();
    vi.mocked(notify.error).mockClear();

    render(
      <SaleroomClerkConsole
        saleId="sale-1"
        saleTitle="Evening sale"
        initial={sessionSnapshot("live", "lot-1")}
        lots={lots}
        actionError="Saleroom must be live to advance lots"
      />,
    );

    await waitFor(() => {
      expect(notify.error).toHaveBeenCalledWith("Saleroom must be live to advance lots");
    });
  });

  it("re-reads the room from the API when it mounts, and refetches the page when it remounts", async () => {
    resyncFromServer.mockClear();

    const { unmount } = render(
      <SaleroomClerkConsole
        saleId="sale-1"
        saleTitle="Evening sale"
        initial={sessionSnapshot("live", "lot-1")}
        lots={lots}
      />,
    );

    await waitFor(() => expect(resyncFromServer).toHaveBeenCalledTimes(1));
    refresh.mockClear();

    // The error boundary's Try again remounts the console: it reads the room and the page again.
    unmount();
    render(
      <SaleroomClerkConsole
        saleId="sale-1"
        saleTitle="Evening sale"
        initial={sessionSnapshot("live", "lot-1")}
        lots={lots}
      />,
    );
    await waitFor(() => expect(resyncFromServer).toHaveBeenCalledTimes(2));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("gives its command controls a recheck that refetches the page and re-reads the session", async () => {
    provided.recheck = null;
    render(
      <SaleroomClerkConsole
        saleId="sale-1"
        saleTitle="Evening sale"
        initial={sessionSnapshot("live", "lot-1")}
        lots={lots}
      />,
    );
    await waitFor(() => expect(resyncFromServer).toHaveBeenCalled());
    resyncFromServer.mockClear();
    refresh.mockClear();

    const recheck = provided.recheck as (() => Promise<unknown>) | null;
    expect(recheck).toBeTypeOf("function");
    await recheck?.();

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(resyncFromServer).toHaveBeenCalledTimes(1);
  });
});

describe("SaleroomClerkConsole offline", () => {
  const renderConsole = () => (
    <SaleroomClerkConsole
      saleId="sale-1"
      saleTitle="Evening sale"
      initial={sessionSnapshot("live", "lot-1")}
      lots={lots}
    />
  );
  const runwayOffline = () => screen.getByTestId("lot-runway-panel").getAttribute("data-offline");

  it("says it is offline and holds the controls while the live feed is down, then releases them", () => {
    feed.events = [];
    feed.status = null;
    feed.connection = "connected";
    const { rerender } = render(renderConsole());
    expect(screen.queryByText(/lost its live connection/i)).toBeNull();
    expect(runwayOffline()).toBe("false");

    feed.connection = "disconnected";
    rerender(renderConsole());
    expect(screen.getByText(/lost its live connection/i)).toBeInTheDocument();
    expect(runwayOffline()).toBe("true");

    feed.connection = "reconnecting";
    rerender(renderConsole());
    expect(runwayOffline()).toBe("true");

    feed.connection = "connected";
    rerender(renderConsole());
    expect(screen.queryByText(/lost its live connection/i)).toBeNull();
    expect(runwayOffline()).toBe("false");
  });
});
