import { AttachExistingLotReview } from "@/components/admin/attach-existing-lot-review";
import type { Lot } from "@auction/types";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const previewAction = vi.fn();
const updateAction = vi.fn();
const attachAction = vi.fn();
const onAttached = vi.fn();
const notifyError = vi.fn();

vi.mock("@/lib/actions/admin", () => ({
  adminGetLotAttachPreviewAction: (...args: unknown[]) => previewAction(...args),
  adminUpdateLotResultAction: (...args: unknown[]) => updateAction(...args),
}));
vi.mock("@/lib/actions/admin-lots-browse", () => ({
  searchAdminLotsBrowseAction: vi.fn(),
  resolveAdminLotForPickerAction: vi.fn(),
}));
vi.mock("@/lib/admin/catalog-lifecycle/admin-catalog-lifecycle-mutations", () => ({
  adminAttachLotToSaleResultAction: (...args: unknown[]) => attachAction(...args),
}));
vi.mock("@/lib/ui/notify", () => ({
  notify: { success: vi.fn(), error: (...args: unknown[]) => notifyError(...args) },
}));
// The searchable list is a popover; the test chooses a lot directly.
vi.mock("@auction/staff-ui", async (importOriginal) => {
  const kit = await importOriginal<typeof import("@auction/staff-ui")>();
  return {
    ...kit,
    EntityPicker: ({
      onValueChange,
    }: {
      onValueChange: (option: { id: string; label: string }) => void;
    }) => (
      <button type="button" onClick={() => onValueChange({ id: "lot-9", label: "Blue Interior" })}>
        Choose Blue Interior
      </button>
    ),
  };
});

const SALE_WINDOW = {
  timeZone: "Europe/London",
  deliveryMode: "online" as const,
  startTime: new Date("2026-11-01T10:00:00Z"),
  endTime: new Date("2026-11-08T10:00:00Z"),
};

function previewLot(overrides: Partial<Lot> = {}): Lot {
  return {
    id: "lot-9",
    saleId: null,
    lotNumber: null,
    title: "Blue Interior",
    description: null,
    medium: null,
    dimensions: null,
    images: [],
    sellerLegalEntityId: "5f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f",
    categoryId: "6a1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f",
    categoryIds: ["6a1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f"],
    auctionType: "english",
    startingPrice: "250.00",
    reservePrice: null,
    buyNowPrice: null,
    currentPrice: "0",
    buyerPremiumRate: "0.25",
    minBidIncrement: "10",
    dutchDecrementAmount: null,
    dutchDecrementIntervalMs: 0,
    dutchLastDecrementAt: null,
    startTime: new Date("2026-11-02T10:00:00Z"),
    endTime: new Date("2026-11-07T10:00:00Z"),
    status: "draft",
    winnerId: null,
    createdAt: new Date("2026-10-01T10:00:00Z"),
    updatedAt: new Date("2026-10-01T10:00:00Z"),
    marketingDetails: {},
    ...overrides,
  } as Lot;
}

function renderReview() {
  return render(
    <AttachExistingLotReview saleId="sale-1" saleWindow={SALE_WINDOW} onAttached={onAttached} />,
  );
}

async function chooseLot() {
  fireEvent.click(screen.getByText("Choose Blue Interior"));
  await screen.findByText("Starting price");
}

describe("AttachExistingLotReview", () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    for (const fn of [previewAction, updateAction, attachAction, onAttached, notifyError]) {
      fn.mockReset();
    }
    attachAction.mockResolvedValue({ ok: true });
    updateAction.mockResolvedValue({ ok: true });
    previewAction.mockResolvedValue({ ok: true, data: previewLot() });
  });
  afterEach(cleanup);

  it("lists the times that need fixing in a summary, not in a toast", async () => {
    previewAction.mockResolvedValue({
      ok: true,
      data: previewLot({ endTime: new Date("2026-12-31T10:00:00Z") }),
    });
    renderReview();
    await chooseLot();

    // Attach stays available while the times are wrong; pressing it says what to fix.
    const attach = screen.getByRole("button", { name: "Attach to sale" });
    expect(attach).toBeEnabled();
    fireEvent.click(attach);

    const summary = await screen.findByRole("alert");
    expect(summary).toHaveTextContent("There is a problem");
    const link = within(summary).getByRole("link");
    expect(link).toHaveAttribute("href", "#attach-review-endTime");
    expect(attachAction).not.toHaveBeenCalled();
    expect(notifyError).not.toHaveBeenCalled();
    // The same message sits under the field it belongs to.
    const fieldError = document.getElementById("attach-review-endTime-error");
    expect(fieldError?.textContent).toBe(link.textContent);
  });

  it("clears the summary once the times fit and attaches the lot", async () => {
    previewAction.mockResolvedValue({
      ok: true,
      data: previewLot({ endTime: new Date("2026-12-31T10:00:00Z") }),
    });
    renderReview();
    await chooseLot();
    fireEvent.click(screen.getByRole("button", { name: "Attach to sale" }));
    await screen.findByRole("alert");

    fireEvent.click(screen.getByRole("button", { name: /Sync lot to sale window/ }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());

    fireEvent.click(screen.getByRole("button", { name: "Attach to sale" }));
    await waitFor(() =>
      expect(attachAction).toHaveBeenCalledWith("sale-1", "lot-9", { via: "attach_endpoint" }),
    );
    expect(onAttached).toHaveBeenCalledWith("lot-9", "Blue Interior");
  });

  it("keeps a refused attach on the form, not in a toast", async () => {
    attachAction.mockResolvedValue({ ok: false, error: "The sale is locked." });
    renderReview();
    await chooseLot();

    fireEvent.click(screen.getByRole("button", { name: "Attach to sale" }));

    const failure = await screen.findByRole("alert");
    expect(failure).toHaveTextContent("The lot was not attached");
    expect(failure).toHaveTextContent("The sale is locked.");
    expect(notifyError).not.toHaveBeenCalled();
    expect(onAttached).not.toHaveBeenCalled();
  });
});
