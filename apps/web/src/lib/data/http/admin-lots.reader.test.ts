import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const fetchAuthed = vi.hoisted(() => vi.fn());
vi.mock("@/lib/data/http/authed-server-fetch", () => ({ authedServerFetch: fetchAuthed }));

const { getAdminLotList } = await import("./admin-lots.reader");

function requestedQuery(): URLSearchParams {
  const url = String(fetchAuthed.mock.calls[0]?.[0]);
  return new URLSearchParams(url.split("?")[1]);
}

describe("getAdminLotList image resolution", () => {
  beforeEach(() => {
    fetchAuthed.mockReset();
    fetchAuthed.mockResolvedValue(Response.json({ data: [] }));
  });

  it("lets the API resolve images by default", async () => {
    await getAdminLotList({ artistId: "a1" });
    expect(requestedQuery().has("resolveImages")).toBe(false);
  });

  it("opts out of resolution only when asked explicitly", async () => {
    await getAdminLotList({ resolveImages: false });
    expect(requestedQuery().get("resolveImages")).toBe("0");
  });
});
