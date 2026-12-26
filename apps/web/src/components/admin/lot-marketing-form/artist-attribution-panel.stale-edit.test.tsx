import { ArtistAttributionPanel } from "@/components/admin/lot-marketing-form/artist-attribution-panel";
import type { ArtistProfile } from "@auction/types";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const updateLot = vi.fn();
vi.mock("@/lib/actions/admin", () => ({
  adminUpdateLotResultAction: (...args: unknown[]) => updateLot(...args),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/ui/notify", () => ({ notify: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@auction/staff-ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@auction/staff-ui")>()),
  // The picker's search is not under test: a button stands in for choosing an artist.
  EntityPicker: ({
    onValueChange,
  }: { onValueChange: (o: { id: string; label: string } | null) => void }) => (
    <button type="button" onClick={() => onValueChange({ id: "artist-2", label: "Second" })}>
      Choose artist
    </button>
  ),
}));

const LOADED = "2026-12-01T10:00:00.000Z";
const artists = [{ id: "artist-1", displayName: "First", slug: "first" }] as ArtistProfile[];

describe("changing the attribution over someone else's change", () => {
  beforeEach(() => updateLot.mockReset());

  it("sends the loaded version with the new artist", async () => {
    updateLot.mockResolvedValue({ ok: true });
    render(
      <ArtistAttributionPanel
        lotId="lot-1"
        artists={artists}
        artistId="artist-1"
        loadedUpdatedAt={LOADED}
        onSaved={vi.fn()}
      />,
    );

    await userEvent.click(screen.getByRole("button", { name: "Choose artist" }));

    await waitFor(() =>
      expect(updateLot).toHaveBeenCalledWith("lot-1", {
        artistId: "artist-2",
        expectedUpdatedAt: LOADED,
      }),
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
    const onSaved = vi.fn();
    render(
      <ArtistAttributionPanel
        lotId="lot-1"
        artists={artists}
        artistId="artist-1"
        loadedUpdatedAt={LOADED}
        onSaved={onSaved}
      />,
    );

    await userEvent.click(screen.getByRole("button", { name: "Choose artist" }));

    expect(await screen.findByText("This lot was updated")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reload" })).toBeTruthy();
    expect(screen.queryByText("The artist was not changed")).toBeNull();
    expect(onSaved).not.toHaveBeenCalled();
  });
});
