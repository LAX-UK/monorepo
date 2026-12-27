import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchMock = vi.fn();
const listMock = vi.fn();
vi.mock("@/lib/data/http/authed-fetch.server", () => ({ authedServerFetch: fetchMock }));
vi.mock("@/lib/data/http/dashboard.reader", () => ({ getServerMyWatchlist: listMock }));
vi.mock("@/lib/observability/instrument-server-action", () => ({
  instrumentServerAction: (_name: string, fn: () => unknown) => fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { clearEndedWatchedLotsAction, restoreWatchedLotsAction } = await import(
  "./clear-ended.actions"
);

beforeEach(() => {
  fetchMock.mockReset().mockResolvedValue({ ok: true });
  listMock.mockReset();
});

describe("clearEndedWatchedLotsAction", () => {
  it("takes no lot ids, so it can only act on the signed-in person's own list", () => {
    expect(clearEndedWatchedLotsAction.length).toBe(0);
  });

  it("reads the session's own list and deletes only ended lots from it", async () => {
    listMock.mockResolvedValue([
      { lotId: "ended-1", lot: { status: "ended" } },
      { lotId: "live-1", lot: { status: "active" } },
    ]);
    const result = await clearEndedWatchedLotsAction();
    expect(result).toEqual({ ok: true, removed: ["ended-1"] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/users/me/watchlist/ended-1", { method: "DELETE" });
  });

  it("changes nothing when the list cannot be read", async () => {
    listMock.mockRejectedValue(new Error("down"));
    const result = await clearEndedWatchedLotsAction();
    expect(result).toEqual({ ok: false, removed: [], reason: "unreadable" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("restoreWatchedLotsAction", () => {
  it("puts the lots back on the person's own list", async () => {
    const result = await restoreWatchedLotsAction(["a", "b"]);
    expect(result).toEqual({ restored: 2 });
    expect(fetchMock).toHaveBeenCalledWith(
      "/users/me/watchlist",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ lotId: "a" }) }),
    );
  });
});
