import { SaleAtgTab } from "@/components/admin/sale-detail/tabs/atg-tab";
import { notify } from "@/lib/ui/notify";
import { renderWithViewer } from "@/test/render-with-viewer";
import type { AtgLotSyncView, AtgSaleSyncView } from "@auction/types";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const adminAtgSaleActionResultAction = vi.fn();
const adminAtgJobStateAction = vi.fn();
const adminAtgSaleSettingsAction = vi.fn();
const adminAtgSaleLinkAction = vi.fn();

vi.mock("@/lib/actions/admin-atg", () => ({
  adminAtgSaleActionResultAction: (...args: unknown[]) => adminAtgSaleActionResultAction(...args),
  adminAtgJobStateAction: (...args: unknown[]) => adminAtgJobStateAction(...args),
  adminAtgSaleSettingsAction: (...args: unknown[]) => adminAtgSaleSettingsAction(...args),
  adminAtgSaleLinkAction: (...args: unknown[]) => adminAtgSaleLinkAction(...args),
}));

const refresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

vi.mock("@/lib/ui/notify", () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));

const SERVER_NOW = "2026-12-13T20:00:00.000Z";
const SALE_ID = "11111111-1111-4111-8111-111111111111";
const ENABLED = { enabled: true, whiteLabelBaseUrl: "https://wl.example" };

function lot(overrides: Partial<AtgLotSyncView> = {}): AtgLotSyncView {
  return {
    lotId: "lot-1",
    lotNumber: 1,
    title: "Untitled",
    atgLotId: null,
    imageCount: 0,
    lastSyncedAt: null,
    lastError: null,
    remoteStatus: null,
    sold: null,
    hammerPrice: null,
    currentMaxBid: null,
    numberOfBids: null,
    lastPolledAt: null,
    ...overrides,
  };
}

function view(overrides: Partial<AtgSaleSyncView> = {}): AtgSaleSyncView {
  return {
    saleId: SALE_ID,
    saleStatus: "draft",
    sellingPlatform: "free",
    saleCancelled: false,
    linked: false,
    atgAuctionId: null,
    remoteStatus: null,
    approvedAt: null,
    publishedAt: null,
    closedAt: null,
    lastSyncedAt: null,
    lastPolledAt: null,
    lastError: null,
    saleEndsAt: null,
    settings: { auctionType: "Timed", distribution: "private_test" },
    settingsUpdatedAt: null,
    whiteLabelUrl: null,
    results: [],
    lots: [lot()],
    ...overrides,
  };
}

function choose(option: string | RegExp) {
  fireEvent.click(screen.getByRole("radio", { name: option }));
}

async function flushEffects() {
  await act(async () => {});
}

describe("SaleAtgTab", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  beforeEach(() => {
    vi.mocked(notify.success).mockClear();
    vi.mocked(notify.error).mockClear();
    refresh.mockReset();
    adminAtgSaleActionResultAction.mockReset();
    adminAtgJobStateAction.mockReset();
    adminAtgSaleSettingsAction.mockReset();
    adminAtgSaleSettingsAction.mockResolvedValue({
      ok: true,
      data: { settings: { auctionType: "Timed", distribution: "private_test" }, pushJobId: null },
    });
    adminAtgSaleActionResultAction.mockResolvedValue({ ok: true, data: { jobId: "job-1" } });
    adminAtgJobStateAction.mockResolvedValue({ ok: true, data: { state: "active" } });
  });

  it("explains when sync is turned off, hides push, and still lets settings be edited", () => {
    renderWithViewer(
      <SaleAtgTab
        serverNow={SERVER_NOW}
        saleId={SALE_ID}
        status={{ enabled: false, whiteLabelBaseUrl: null }}
        view={view()}
        canManage
      />,
    );
    expect(screen.getByText("ATG sync is turned off")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /push/i })).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Live" })).toBeDisabled();
    expect(screen.getByRole("radio", { name: "Timed" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
    expect(screen.queryByText("Not ready to publish on ATG")).not.toBeInTheDocument();
  });

  it("lists readiness blockers from the sale view", () => {
    renderWithViewer(
      <SaleAtgTab
        serverNow={SERVER_NOW}
        saleId={SALE_ID}
        status={ENABLED}
        view={view({ lots: [lot({ lotNumber: null, title: "Garden study" })] })}
        canManage
      />,
    );
    expect(screen.getByText("Not ready to publish on ATG")).toBeInTheDocument();
    expect(screen.getByText("“Garden study” needs a lot number.")).toBeInTheDocument();
    // Shown in the Lot column on wide screens and under the title on narrow ones.
    expect(screen.getAllByText("No lot number").length).toBeGreaterThan(0);
  });

  it("leaves lot sync errors out of the readiness notice", () => {
    renderWithViewer(
      <SaleAtgTab
        serverNow={SERVER_NOW}
        saleId={SALE_ID}
        status={ENABLED}
        view={view({
          linked: true,
          remoteStatus: "created",
          lots: [lot({ atgLotId: "x1", lastError: "Image 2 is not a JPG" })],
        })}
        canManage
      />,
    );
    expect(screen.queryByText("Not ready to publish on ATG")).not.toBeInTheDocument();
    expect(screen.getByText("Image 2 is not a JPG")).toBeInTheDocument();
  });

  it("queues a push straight away", async () => {
    renderWithViewer(
      <SaleAtgTab
        serverNow={SERVER_NOW}
        saleId={SALE_ID}
        status={ENABLED}
        view={view()}
        canManage
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Push to ATG" }));

    await waitFor(() =>
      expect(adminAtgSaleActionResultAction).toHaveBeenCalledWith(SALE_ID, "push"),
    );
  });

  it("asks for confirmation before publishing", async () => {
    renderWithViewer(
      <SaleAtgTab
        serverNow={SERVER_NOW}
        saleId={SALE_ID}
        status={ENABLED}
        view={view()}
        canManage
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Publish on ATG" }));
    expect(adminAtgSaleActionResultAction).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Publish" }));

    await waitFor(() =>
      expect(adminAtgSaleActionResultAction).toHaveBeenCalledWith(SALE_ID, "publish"),
    );
  });

  it("disables ATG actions when lax.bid owns the sale", () => {
    renderWithViewer(
      <SaleAtgTab
        serverNow={SERVER_NOW}
        saleId={SALE_ID}
        status={ENABLED}
        view={view({ sellingPlatform: "lax", saleStatus: "scheduled" })}
        canManage
      />,
    );
    expect(screen.getByRole("heading", { name: "Published on lax.bid" })).toBeInTheDocument();
    expect(screen.getAllByText("Fixed: published on lax.bid.").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Push to ATG" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Publish on ATG" })).toBeDisabled();
  });

  it("disables close until the sale is on ATG and everything once closed", () => {
    const { unmount } = renderWithViewer(
      <SaleAtgTab
        serverNow={SERVER_NOW}
        saleId={SALE_ID}
        status={ENABLED}
        view={view()}
        canManage
      />,
    );
    expect(screen.getByRole("button", { name: "Close on ATG" })).toBeDisabled();
    unmount();

    renderWithViewer(
      <SaleAtgTab
        serverNow={SERVER_NOW}
        saleId={SALE_ID}
        status={ENABLED}
        view={view({ linked: true, atgAuctionId: "atg-a", remoteStatus: "closed" })}
        canManage
      />,
    );
    expect(screen.getByRole("button", { name: "Push changes to ATG" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Publish on ATG" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Close on ATG" })).toBeDisabled();
  });

  it("surfaces the last sync error", () => {
    renderWithViewer(
      <SaleAtgTab
        serverNow={SERVER_NOW}
        saleId={SALE_ID}
        status={ENABLED}
        view={view({ linked: true, remoteStatus: "created", lastError: "Lot 3: Title required" })}
        canManage
      />,
    );
    expect(screen.getByText("Lot 3: Title required")).toBeInTheDocument();
  });

  it("polls the job until done then refreshes", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    adminAtgJobStateAction
      .mockResolvedValueOnce({ ok: true, data: { state: "active" } })
      .mockResolvedValueOnce({ ok: true, data: { state: "done" } });

    renderWithViewer(
      <SaleAtgTab
        serverNow={SERVER_NOW}
        saleId={SALE_ID}
        status={ENABLED}
        view={view()}
        canManage
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Push to ATG" }));

    expect(await screen.findByText("Syncing with ATG…")).toBeInTheDocument();
    await flushEffects();
    await act(async () => {
      vi.advanceTimersByTime(3_500);
    });
    await waitFor(() => expect(adminAtgJobStateAction).toHaveBeenCalledWith("job-1"));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText("Syncing with ATG…")).not.toBeInTheDocument());
  });

  it("stops polling after a minute and says so", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    adminAtgJobStateAction.mockResolvedValue({ ok: true, data: { state: "active" } });

    renderWithViewer(
      <SaleAtgTab
        serverNow={SERVER_NOW}
        saleId={SALE_ID}
        status={ENABLED}
        view={view()}
        canManage
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Push to ATG" }));
    await screen.findByText("Syncing with ATG…");
    await flushEffects();
    await act(async () => {
      vi.advanceTimersByTime(63_000);
    });

    expect(screen.getByText(/taking longer than usual/)).toBeInTheDocument();
  });

  it("blocks push and publish for cancelled sales but still allows closing on ATG", () => {
    renderWithViewer(
      <SaleAtgTab
        serverNow={SERVER_NOW}
        saleId={SALE_ID}
        status={ENABLED}
        view={view({
          saleCancelled: true,
          linked: true,
          atgAuctionId: "a",
          remoteStatus: "published",
        })}
        canManage
      />,
    );

    expect(screen.getByText("Sale cancelled")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Push changes to ATG" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Published" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Close on ATG" })).toBeEnabled();
    expect(screen.getByText(/Close the ATG auction if it is still open/)).toBeInTheDocument();
  });

  it("asks staff to close once ATG has ended every lot, and opens the close confirmation", () => {
    const ended = view({
      linked: true,
      atgAuctionId: "a",
      remoteStatus: "published",
      sellingPlatform: "atg",
      lots: [lot({ atgLotId: "x1", remoteStatus: "4", sold: true })],
    });
    renderWithViewer(
      <SaleAtgTab
        serverNow={SERVER_NOW}
        saleId={SALE_ID}
        status={ENABLED}
        view={ended}
        canManage
      />,
    );

    expect(screen.getByText("Bidding has ended on ATG. Close the auction.")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Close on ATG" })[0] as HTMLElement);
    expect(screen.getByText("Close on ATG?")).toBeInTheDocument();
  });

  it("only informs while lots are open, and the close confirmation says how many are open", () => {
    const closing = view({
      linked: true,
      atgAuctionId: "a",
      remoteStatus: "published",
      sellingPlatform: "atg",
      lots: [
        lot({ lotId: "a", atgLotId: "x1", remoteStatus: "4", sold: true }),
        lot({ lotId: "b", atgLotId: "x2", remoteStatus: "1" }),
      ],
    });
    renderWithViewer(
      <SaleAtgTab
        serverNow={SERVER_NOW}
        saleId={SALE_ID}
        status={ENABLED}
        view={closing}
        canManage
      />,
    );

    expect(screen.getByText("Lots are closing on ATG: 1 of 2 ended")).toBeInTheDocument();
    // The prompt has no button; the tab's own Close button is the only one.
    const buttons = screen.getAllByRole("button", { name: "Close on ATG" });
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0] as HTMLElement);
    expect(screen.getByText(/1 lot is still open on ATG\./)).toBeInTheDocument();
  });

  it("shows lot states, paddle column, and edit lot link on errors", () => {
    renderWithViewer(
      <SaleAtgTab
        serverNow={SERVER_NOW}
        saleId={SALE_ID}
        status={ENABLED}
        view={view({
          linked: true,
          atgAuctionId: "a",
          remoteStatus: "published",
          sellingPlatform: "atg",
          results: [
            {
              atgLotId: "x1",
              lotNumber: "1",
              lotStatus: null,
              numberOfBids: 1,
              paddleNumber: "42",
              hammerPrice: 1500,
              totalHammerPrice: null,
              endTimeUtc: null,
            },
          ],
          lots: [
            lot({
              lotId: "l1",
              atgLotId: "x1",
              remoteStatus: "4",
              sold: true,
              hammerPrice: "1500.00",
            }),
            lot({
              lotId: "l2",
              atgLotId: "x2",
              remoteStatus: "7",
              numberOfBids: 4,
              currentMaxBid: "200.00",
            }),
            lot({ lotId: "l3", atgLotId: "x3", lastError: "ATG updateLot failed with HTTP 400" }),
            lot({ lotId: "l4" }),
            lot({ lotId: "l5", atgLotId: "x5", sold: false }),
          ],
        })}
        canManage
      />,
    );

    expect(screen.getAllByText("Sold").length).toBeGreaterThan(0);
    expect(screen.getByText("4 bids")).toBeInTheDocument();
    expect(screen.getByText("Sync error")).toBeInTheDocument();
    expect(screen.getByText("ATG updateLot failed with HTTP 400")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Edit lot" })).toHaveAttribute(
      "href",
      "/admin/lots/l3/edit",
    );
    expect(screen.getByText("Not pushed")).toBeInTheDocument();
    expect(screen.queryByText("7")).not.toBeInTheDocument();
    expect(screen.getByText("1 of 4 lots")).toBeInTheDocument();
    expect(screen.getByText("Not sold")).toBeInTheDocument();
    expect(screen.queryByText("Unsold")).not.toBeInTheDocument();
    expect(screen.getByText("42")).toBeInTheDocument();
    expect(screen.getByText(/1 lot needs fixing before/)).toBeInTheDocument();
  });

  it("hides the Result column when the status badge already says it for every lot", () => {
    renderWithViewer(
      <SaleAtgTab
        serverNow={SERVER_NOW}
        saleId={SALE_ID}
        status={ENABLED}
        view={view({
          linked: true,
          atgAuctionId: "a",
          remoteStatus: "published",
          sellingPlatform: "atg",
          lots: [lot({ lotId: "l1", atgLotId: "x1", remoteStatus: "4", sold: true })],
        })}
        canManage
      />,
    );
    expect(screen.queryByRole("columnheader", { name: "Result" })).not.toBeInTheDocument();
  });

  it("shows the Result column when a lot has a result the badge can't give", () => {
    renderWithViewer(
      <SaleAtgTab
        serverNow={SERVER_NOW}
        saleId={SALE_ID}
        status={ENABLED}
        view={view({
          linked: true,
          atgAuctionId: "a",
          remoteStatus: "published",
          sellingPlatform: "atg",
          lots: [lot({ lotId: "l5", atgLotId: "x5", sold: false })],
        })}
        canManage
      />,
    );
    expect(screen.getByRole("columnheader", { name: "Result" })).toBeInTheDocument();
  });

  it("says a pushed, unpublished auction is waiting for ATG approval", () => {
    renderWithViewer(
      <SaleAtgTab
        serverNow={SERVER_NOW}
        saleId={SALE_ID}
        status={ENABLED}
        view={view({ linked: true, atgAuctionId: "a", remoteStatus: "created" })}
        canManage
      />,
    );
    expect(screen.getByText("Awaiting ATG approval")).toBeInTheDocument();
    expect(screen.queryByText("Approved by ATG — ready to publish")).not.toBeInTheDocument();
  });

  it("says when ATG has approved the auction and it is ready to publish", () => {
    renderWithViewer(
      <SaleAtgTab
        serverNow={SERVER_NOW}
        saleId={SALE_ID}
        status={ENABLED}
        view={view({
          linked: true,
          atgAuctionId: "a",
          remoteStatus: "created",
          approvedAt: "2026-10-13T12:00:00.000Z",
        })}
        canManage
      />,
    );
    expect(screen.getByText("Approved by ATG — ready to publish")).toBeInTheDocument();
    expect(screen.queryByText("Awaiting ATG approval")).not.toBeInTheDocument();
  });

  describe("ATG settings", () => {
    it("offers Live as unavailable, with why", () => {
      renderWithViewer(
        <SaleAtgTab
          serverNow={SERVER_NOW}
          saleId={SALE_ID}
          status={ENABLED}
          view={view()}
          canManage
        />,
      );

      const live = screen.getByRole("radio", { name: "Live" });
      expect(live).toBeDisabled();
      expect(screen.getByRole("radio", { name: "Timed" })).toBeChecked();
      expect(
        screen.getByText("Not available yet: ATG hasn't confirmed its live-auction fees."),
      ).toBeInTheDocument();
      fireEvent.click(live);
      expect(screen.getByRole("radio", { name: "Timed" })).toBeChecked();
      expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
    });

    it("keeps a sale saved as Live selected and lets staff switch to Timed", async () => {
      renderWithViewer(
        <SaleAtgTab
          serverNow={SERVER_NOW}
          saleId={SALE_ID}
          status={ENABLED}
          view={view({ settings: { auctionType: "Live", distribution: "private_test" } })}
          canManage
        />,
      );

      expect(screen.getByRole("radio", { name: "Live" })).toBeChecked();
      expect(screen.getByRole("radio", { name: "Live" })).toBeDisabled();
      expect(
        screen.getByText("Not available yet: ATG hasn't confirmed its live-auction fees."),
      ).toBeInTheDocument();
      choose("Timed");
      fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

      await waitFor(() =>
        expect(adminAtgSaleSettingsAction).toHaveBeenCalledWith(
          SALE_ID,
          { auctionType: "Timed", distribution: "private_test" },
          false,
        ),
      );
    });

    it("saves the LAX Auctions sale link, even once the auction is published", async () => {
      const link = "https://auctions.lax.bid/auctions/9846/laxc10004";
      adminAtgSaleLinkAction.mockResolvedValue({ ok: true, data: { whiteLabelUrl: link } });
      renderWithViewer(
        <SaleAtgTab
          serverNow={SERVER_NOW}
          saleId={SALE_ID}
          status={ENABLED}
          view={view({ linked: true, atgAuctionId: "a", remoteStatus: "published" })}
          canManage
        />,
      );
      const save = screen.getByRole("button", { name: "Save link" });
      expect(save).toBeDisabled();
      fireEvent.change(screen.getByRole("textbox", { name: "Sale link" }), {
        target: { value: ` ${link} ` },
      });
      fireEvent.click(save);
      await waitFor(() => expect(adminAtgSaleLinkAction).toHaveBeenCalledWith(SALE_ID, link));
    });

    it("shows a refused link under the field, not as a toast", async () => {
      adminAtgSaleLinkAction.mockResolvedValue({
        ok: false,
        error: "Enter the sale's page address on auctions.lax.bid (starting with https://).",
      });
      renderWithViewer(
        <SaleAtgTab
          serverNow={SERVER_NOW}
          saleId={SALE_ID}
          status={ENABLED}
          view={view()}
          canManage
        />,
      );
      const input = screen.getByRole("textbox", { name: "Sale link" });
      fireEvent.change(input, { target: { value: "https://evil.example/x" } });
      fireEvent.click(screen.getByRole("button", { name: "Save link" }));
      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("auctions.lax.bid");
      expect(input).toHaveAttribute("aria-invalid", "true");
      expect(input.getAttribute("aria-describedby")).toContain(alert.id);
      expect(notify.error).not.toHaveBeenCalled();
      fireEvent.change(input, { target: { value: "https://auctions.lax.bid/a/b" } });
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("shows a saved link as a link when staff cannot manage, or the sale is on lax.bid", () => {
      const link = "https://auctions.lax.bid/auctions/9846/laxc10004";
      renderWithViewer(
        <SaleAtgTab
          serverNow={SERVER_NOW}
          saleId={SALE_ID}
          status={ENABLED}
          view={view({ whiteLabelUrl: link })}
          canManage={false}
        />,
      );
      expect(screen.getByRole("link", { name: new RegExp(link) })).toHaveAttribute("href", link);
      expect(screen.queryByRole("button", { name: "Save link" })).not.toBeInTheDocument();
    });

    it("names the configured host in the hint and placeholder", () => {
      renderWithViewer(
        <SaleAtgTab
          serverNow={SERVER_NOW}
          saleId={SALE_ID}
          status={ENABLED}
          view={view()}
          canManage
        />,
      );
      expect(screen.getByText(/https:\/\/wl\.example\/auctions\/9846/)).toBeInTheDocument();
      expect(screen.getByRole("textbox", { name: "Sale link" })).toHaveAttribute(
        "placeholder",
        "https://wl.example/auctions/…",
      );
    });

    it("lets staff clear a link on a sale LAX runs, where none can be set", async () => {
      const link = "https://wl.example/auctions/9846/laxc10004";
      adminAtgSaleLinkAction.mockResolvedValue({ ok: true, data: { whiteLabelUrl: null } });
      renderWithViewer(
        <SaleAtgTab
          serverNow={SERVER_NOW}
          saleId={SALE_ID}
          status={ENABLED}
          view={view({ sellingPlatform: "lax", whiteLabelUrl: link })}
          canManage
        />,
      );
      expect(screen.queryByRole("textbox", { name: "Sale link" })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Clear link" }));
      await waitFor(() => expect(adminAtgSaleLinkAction).toHaveBeenCalledWith(SALE_ID, null));
    });

    it("offers no Clear link when staff cannot manage or no link is saved", () => {
      renderWithViewer(
        <SaleAtgTab
          serverNow={SERVER_NOW}
          saleId={SALE_ID}
          status={ENABLED}
          view={view({ sellingPlatform: "lax" })}
          canManage
        />,
      );
      expect(screen.queryByRole("button", { name: "Clear link" })).not.toBeInTheDocument();
    });

    it("saves a changed auction type without asking", async () => {
      renderWithViewer(
        <SaleAtgTab
          serverNow={SERVER_NOW}
          saleId={SALE_ID}
          status={ENABLED}
          view={view({ settings: { auctionType: "Live", distribution: "private_test" } })}
          canManage
        />,
      );

      expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
      choose("Timed");
      fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

      await waitFor(() =>
        expect(adminAtgSaleSettingsAction).toHaveBeenCalledWith(
          SALE_ID,
          { auctionType: "Timed", distribution: "private_test" },
          false,
        ),
      );
    });

    it("shows what each distribution choice means", () => {
      renderWithViewer(
        <SaleAtgTab
          serverNow={SERVER_NOW}
          saleId={SALE_ID}
          status={ENABLED}
          view={view()}
          canManage
        />,
      );
      expect(screen.getByText("Hidden from public listings")).toBeInTheDocument();
      expect(screen.getByText("White Label and The Saleroom")).toBeInTheDocument();
    });

    it("asks for confirmation before listing a sale publicly", async () => {
      renderWithViewer(
        <SaleAtgTab
          serverNow={SERVER_NOW}
          saleId={SALE_ID}
          status={ENABLED}
          view={view()}
          canManage
        />,
      );

      choose("Public");
      fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
      expect(adminAtgSaleSettingsAction).not.toHaveBeenCalled();
      fireEvent.click(
        within(await screen.findByRole("dialog")).getByRole("button", { name: "List publicly" }),
      );

      await waitFor(() =>
        expect(adminAtgSaleSettingsAction).toHaveBeenCalledWith(
          SALE_ID,
          { auctionType: "Timed", distribution: "public_marketplace" },
          true,
        ),
      );
      await waitFor(() =>
        expect(notify.success).toHaveBeenCalledWith("ATG settings saved", {
          description: "They apply when you push this sale to ATG.",
        }),
      );
    });

    it("says a linked sale's save goes to ATG", () => {
      renderWithViewer(
        <SaleAtgTab
          serverNow={SERVER_NOW}
          saleId={SALE_ID}
          status={ENABLED}
          view={view({ linked: true, atgAuctionId: "a", remoteStatus: "created" })}
          canManage
        />,
      );
      choose("Public");
      expect(screen.getByRole("button", { name: "Save and send to ATG" })).toBeEnabled();
    });

    it("locks the type once ATG has the auction and everything once published", () => {
      const { unmount } = renderWithViewer(
        <SaleAtgTab
          serverNow={SERVER_NOW}
          saleId={SALE_ID}
          status={ENABLED}
          view={view({ linked: true, atgAuctionId: "a", remoteStatus: "created" })}
          canManage
        />,
      );
      expect(screen.getByRole("textbox", { name: "Auction type" })).toHaveAttribute("readonly");
      expect(screen.getByRole("textbox", { name: "Auction type" })).toHaveValue("Timed");
      expect(screen.getByRole("radio", { name: "Public" })).toBeEnabled();
      expect(screen.getByText(/awaiting ATG approval/)).toBeInTheDocument();
      unmount();

      renderWithViewer(
        <SaleAtgTab
          serverNow={SERVER_NOW}
          saleId={SALE_ID}
          status={ENABLED}
          view={view({ linked: true, atgAuctionId: "a", remoteStatus: "published" })}
          canManage
        />,
      );
      expect(screen.queryByRole("radio")).not.toBeInTheDocument();
      expect(screen.queryByRole("textbox", { name: "Auction type" })).not.toBeInTheDocument();
      expect(
        screen.getByText("Fixed: the auction is already published on ATG."),
      ).toBeInTheDocument();
      expect(screen.getByText("Fixed: ATG already has this auction.")).toBeInTheDocument();
    });

    it("is read-only without manage rights", () => {
      renderWithViewer(
        <SaleAtgTab
          serverNow={SERVER_NOW}
          saleId={SALE_ID}
          status={ENABLED}
          view={view()}
          canManage={false}
        />,
      );
      expect(screen.queryByRole("radio")).not.toBeInTheDocument();
      expect(screen.getByText("Private test")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument();
    });
  });
});
