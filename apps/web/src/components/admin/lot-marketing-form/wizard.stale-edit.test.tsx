import { AdminLotMarketingForm } from "@/components/admin/lot-marketing-form/wizard";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const updateMarketing = vi.fn();
vi.mock("@/lib/actions/admin", () => ({
  adminUpdateLotMarketingDetailsResultAction: (...args: unknown[]) => updateMarketing(...args),
  adminUpdateLotResultAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/lib/ui/notify", () => ({ notify: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/admin/lot-marketing-form/artist-attribution-panel", () => ({
  ArtistAttributionPanel: () => null,
}));
vi.mock("@/components/forms/document-upload-field", () => ({
  DocumentUploadField: () => null,
}));
vi.mock("@/components/admin/use-guarded-navigation", () => ({
  useGuardedNavigation: () => ({ guardedPush: vi.fn() }),
}));
vi.mock("@/components/admin/form-dirty-guard", () => ({ FormDirtyGuard: () => null }));

const LOADED = "2026-12-01T10:00:00.000Z";

function renderForm(loadedUpdatedAt: string | null = LOADED) {
  return render(
    <AdminLotMarketingForm
      lotId="lot-1"
      marketingDetails={{ estimate: { low: "100.00", high: "200.00", currency: "GBP" } }}
      artists={[]}
      artistId={null}
      {...(loadedUpdatedAt ? { loadedUpdatedAt } : {})}
    />,
  );
}

async function saveWithNote() {
  const note = screen.getByRole("textbox", { name: /^Note/ });
  await userEvent.type(note, "Painted in 1912");
  await userEvent.click(screen.getByRole("button", { name: "Save catalogue copy" }));
}

describe("saving catalogue copy over someone else's change", () => {
  beforeEach(() => updateMarketing.mockReset());

  it("sends the loaded version with the save", async () => {
    updateMarketing.mockResolvedValue({ ok: true });
    renderForm();

    await saveWithNote();

    await waitFor(() =>
      expect(updateMarketing).toHaveBeenCalledWith(
        "lot-1",
        expect.objectContaining({ artistNote: "Painted in 1912", expectedUpdatedAt: LOADED }),
      ),
    );
  });

  it("sends no version where the page loaded none", async () => {
    updateMarketing.mockResolvedValue({ ok: true });
    renderForm(null);

    await saveWithNote();

    await waitFor(() => expect(updateMarketing).toHaveBeenCalled());
    expect(updateMarketing.mock.calls[0]?.[1]).not.toHaveProperty("expectedUpdatedAt");
  });

  it("says the lot was updated, with a Reload, instead of a failure, on a stale_version refusal", async () => {
    updateMarketing.mockResolvedValue({
      ok: false,
      error: "This lot was updated by someone else.",
      status: 409,
      errorCode: "stale_version",
      meta: { code: "stale_version", currentUpdatedAt: new Date().toISOString() },
    });
    renderForm();

    await saveWithNote();

    expect(await screen.findByText("This lot was updated")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reload" })).toBeTruthy();
    expect(screen.queryByText("The catalogue copy was not saved")).toBeNull();
  });

  it("sends the refreshed version on a second save by the same person, and says nothing", async () => {
    updateMarketing.mockResolvedValue({ ok: true });
    const marketingDetails = { estimate: { low: "100.00", high: "200.00", currency: "GBP" } };
    const props = { lotId: "lot-1", artists: [], artistId: null };
    const { rerender } = render(
      <AdminLotMarketingForm
        {...props}
        marketingDetails={marketingDetails}
        loadedUpdatedAt={LOADED}
      />,
    );
    await saveWithNote();
    await waitFor(() => expect(updateMarketing).toHaveBeenCalledTimes(1));

    // The refresh after the save: the page now holds the saved copy and the new version.
    const REFRESHED = "2026-12-01T10:05:00.000Z";
    rerender(
      <AdminLotMarketingForm
        {...props}
        marketingDetails={{ ...marketingDetails, artistNote: "Painted in 1912" }}
        loadedUpdatedAt={REFRESHED}
      />,
    );
    await userEvent.type(screen.getByRole("textbox", { name: /^Note/ }), " in oil");
    await userEvent.click(screen.getByRole("button", { name: "Save catalogue copy" }));

    await waitFor(() => expect(updateMarketing).toHaveBeenCalledTimes(2));
    expect(updateMarketing.mock.calls[1]?.[1]).toEqual(
      expect.objectContaining({
        artistNote: "Painted in 1912 in oil",
        expectedUpdatedAt: REFRESHED,
      }),
    );
    expect(screen.queryByText("This lot was updated")).toBeNull();
  });
});
