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
    <>
      <button type="button" onClick={() => onChange([])}>
        Remove photo
      </button>
      <button type="button" onClick={() => onChange([{ key: "k2", alt: "typed" }])}>
        Replace photo
      </button>
    </>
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

  it("sends the refreshed version on a second save by the same person", async () => {
    updateLot.mockResolvedValue({ ok: true });
    updateMarketing.mockResolvedValue({ ok: true });
    const { rerender } = renderBoard();
    await savePhotos();
    await waitFor(() => expect(updateLot).toHaveBeenCalledTimes(1));

    const REFRESHED = "2026-12-01T10:05:00.000Z";
    rerender(
      <LotImagesTabBoard
        lotId="lot-1"
        initialImages={[]}
        initialAlts={[]}
        loadedUpdatedAt={REFRESHED}
      />,
    );
    // Same photos as saved (none); make another change and save again.
    await userEvent.click(screen.getByRole("button", { name: "Remove photo" }));
    await userEvent.click(screen.getByRole("button", { name: "Save photos" }));

    await waitFor(() => expect(updateLot).toHaveBeenCalledTimes(2));
    expect(updateLot).toHaveBeenLastCalledWith("lot-1", {
      images: [],
      expectedUpdatedAt: REFRESHED,
    });
    expect(screen.queryByText("This lot was updated")).toBeNull();
  });

  it("shows no stale notice and keeps what was typed when the photos saved but the alt text did not", async () => {
    updateLot.mockResolvedValue({ ok: true });
    updateMarketing.mockResolvedValue({ ok: false, error: "nope" });
    const { rerender } = renderBoard();
    await userEvent.click(screen.getByRole("button", { name: "Replace photo" }));
    await userEvent.click(screen.getByRole("button", { name: "Save photos" }));
    expect(
      await screen.findByText(/The photos were saved, but their alt text was not/),
    ).toBeTruthy();

    // The refresh brings back the new photos with the old alt text.
    rerender(
      <LotImagesTabBoard
        lotId="lot-1"
        initialImages={["k2"]}
        initialAlts={[""]}
        loadedUpdatedAt="2026-12-01T10:05:00.000Z"
      />,
    );

    expect(screen.queryByText("This lot was updated")).toBeNull();
    // Still unsaved, so the person can retry.
    expect(screen.getByRole("button", { name: "Save photos" })).toBeTruthy();
  });
});
