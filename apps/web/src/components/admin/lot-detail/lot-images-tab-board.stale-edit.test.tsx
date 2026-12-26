import { LotImagesTabBoard } from "@/components/admin/lot-detail/lot-images-tab-board";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const updateLot = vi.fn();
const updateMarketing = vi.fn();
vi.mock("@/lib/actions/admin", () => ({
  adminUpdateLotResultAction: (...args: unknown[]) => updateLot(...args),
  adminUpdateLotMarketingDetailsResultAction: (...args: unknown[]) => updateMarketing(...args),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/lib/ui/notify", () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));
vi.mock("@/components/admin/lot-catalogue-images-field", () => ({
  // Removing the photo stands in for any change to the list.
  LotCatalogueImagesField: ({ onChange }: { onChange: (next: unknown[]) => void }) => (
    <button type="button" onClick={() => onChange([])}>
      Remove photo
    </button>
  ),
}));

const LOADED = "2026-12-01T10:00:00.000Z";

function renderBoard() {
  return render(
    <LotImagesTabBoard
      lotId="lot-1"
      initialImages={["k1"]}
      initialAlts={["a"]}
      loadedUpdatedAt={LOADED}
    />,
  );
}

async function savePhotos() {
  await userEvent.click(screen.getByRole("button", { name: "Remove photo" }));
  await userEvent.click(screen.getByRole("button", { name: "Save photos" }));
}

describe("saving photos over someone else's change", () => {
  beforeEach(() => {
    updateLot.mockReset();
    updateMarketing.mockReset();
  });

  it("sends the loaded version with the photos", async () => {
    updateLot.mockResolvedValue({ ok: true });
    renderBoard();

    await savePhotos();

    await waitFor(() =>
      expect(updateLot).toHaveBeenCalledWith("lot-1", { images: [], expectedUpdatedAt: LOADED }),
    );
  });

  it("says the lot was updated, with a Reload, instead of a failure, on a stale_version refusal", async () => {
    updateLot.mockResolvedValue({
      ok: false,
      error: "This lot was updated by someone else.",
      status: 409,
      errorCode: "stale_version",
      meta: { code: "stale_version", currentUpdatedAt: new Date().toISOString() },
    });
    renderBoard();

    await savePhotos();

    expect(await screen.findByText("This lot was updated")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reload" })).toBeTruthy();
    expect(screen.queryByText(/The photos were not saved/)).toBeNull();
    // Nothing was saved, so the unsaved photos stay to be saved after the reload.
    expect(screen.getByRole("button", { name: "Save photos" })).toBeTruthy();
  });
});
