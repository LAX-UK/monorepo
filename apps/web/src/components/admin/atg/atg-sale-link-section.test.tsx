import { AtgSaleLinkSection } from "@/components/admin/atg/atg-sale-link-section";
import { notify } from "@/lib/ui/notify";
import { renderWithViewer } from "@/test/render-with-viewer";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const adminAtgSaleLinkAction = vi.fn();
vi.mock("@/lib/actions/admin-atg", () => ({
  adminAtgSaleLinkAction: (...args: unknown[]) => adminAtgSaleLinkAction(...args),
}));

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));
vi.mock("@/lib/ui/notify", () => ({ notify: { success: vi.fn(), error: vi.fn() } }));

const SALE_ID = "11111111-1111-4111-8111-111111111111";
const PAGE = "https://auctions.lax.bid/auctions/9846/laxc10004";

const show = (
  whiteLabelUrl: string | null,
  canManage = true,
  state: { sellingPlatform?: "atg" | "lax" | "cancelled"; saleCancelled?: boolean } = {},
) =>
  renderWithViewer(
    <AtgSaleLinkSection
      saleId={SALE_ID}
      view={{ whiteLabelUrl, sellingPlatform: "atg", saleCancelled: false, ...state }}
      canManage={canManage}
    />,
  );

describe("AtgSaleLinkSection", () => {
  beforeEach(() => {
    adminAtgSaleLinkAction
      .mockReset()
      .mockResolvedValue({ ok: true, data: { whiteLabelUrl: PAGE } });
    refresh.mockReset();
    vi.mocked(notify.success).mockClear();
  });

  it("shows the saved address and offers no save until it changes", () => {
    show(PAGE);
    expect(screen.getByLabelText(/^Address/)).toHaveValue(PAGE);
    expect(screen.queryByRole("button", { name: /save link/i })).not.toBeInTheDocument();
  });

  it("saves the address and refreshes", async () => {
    show(null);
    fireEvent.change(screen.getByLabelText(/^Address/), { target: { value: ` ${PAGE} ` } });
    fireEvent.click(screen.getByRole("button", { name: "Save link" }));
    await waitFor(() => expect(adminAtgSaleLinkAction).toHaveBeenCalledWith(SALE_ID, PAGE));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(notify.success).toHaveBeenCalledWith("Sale link saved");
  });

  it("clears the link when the field is emptied", async () => {
    adminAtgSaleLinkAction.mockResolvedValue({ ok: true, data: { whiteLabelUrl: null } });
    show(PAGE);
    fireEvent.change(screen.getByLabelText(/^Address/), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Clear link" }));
    await waitFor(() => expect(adminAtgSaleLinkAction).toHaveBeenCalledWith(SALE_ID, null));
    expect(notify.success).toHaveBeenCalledWith("Sale link cleared");
  });

  it("says why an address was refused, next to the field, and keeps what was typed", async () => {
    adminAtgSaleLinkAction.mockResolvedValue({
      ok: false,
      error: "The address must be a page on the LAX Auctions site.",
    });
    show(null);
    fireEvent.change(screen.getByLabelText(/^Address/), {
      target: { value: "https://x.example/a" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save link" }));
    expect(
      await screen.findByText("The address must be a page on the LAX Auctions site."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^Address/)).toHaveValue("https://x.example/a");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("is read-only for staff who cannot manage auctions", () => {
    show(PAGE, false);
    expect(screen.getByRole("link", { name: PAGE })).toHaveAttribute("href", PAGE);
    expect(screen.queryByLabelText(/^Address/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clear link" })).not.toBeInTheDocument();
  });

  describe("on a sale lax.bid runs, or a cancelled one", () => {
    it("locks the field, shows the saved link as a link and says why", () => {
      show(PAGE, true, { sellingPlatform: "lax" });
      expect(screen.queryByLabelText(/^Address/)).not.toBeInTheDocument();
      expect(screen.getByRole("link", { name: PAGE })).toHaveAttribute("href", PAGE);
      expect(screen.getByText(/bid on lax\.bid/)).toBeInTheDocument();
    });

    it("offers no Clear when no link is saved", () => {
      show(null, true, { saleCancelled: true });
      expect(screen.getByText(/cancelled sale/)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Clear link" })).not.toBeInTheDocument();
    });

    it("still clears a saved link", async () => {
      adminAtgSaleLinkAction.mockResolvedValue({ ok: true, data: { whiteLabelUrl: null } });
      show(PAGE, true, { saleCancelled: true });
      fireEvent.click(screen.getByRole("button", { name: "Clear link" }));
      await waitFor(() => expect(adminAtgSaleLinkAction).toHaveBeenCalledWith(SALE_ID, null));
      expect(notify.success).toHaveBeenCalledWith("Sale link cleared");
    });
  });
});
