import { beforeEach, describe, expect, it, vi } from "vitest";

const { fetchAdminJson, loadAdminSession } = vi.hoisted(() => ({
  fetchAdminJson: vi.fn(),
  loadAdminSession: vi.fn(),
}));
vi.mock("./load-admin-data", () => ({ fetchAdminJson, loadAdminSession }));

const { loadArtworkListPage, loadArtworkEditorPage } = await import("./load-artwork-pages");

const QUERY = {} as Parameters<typeof loadArtworkListPage>[0];
const ID = "44444444-4444-4444-8444-444444444444";

beforeEach(() => {
  vi.clearAllMocks();
  loadAdminSession.mockResolvedValue({ status: "ok", data: { capabilities: [] } });
});

describe("artwork pages › permission gate", () => {
  it("returns only the refusal for a list the API refuses, with no artwork data", async () => {
    fetchAdminJson.mockResolvedValue({ status: "forbidden" });
    const result = await loadArtworkListPage(QUERY);
    expect(result).toEqual({ status: "forbidden" });
  });

  it("does not look up an artist for a refused list", async () => {
    fetchAdminJson.mockResolvedValue({ status: "forbidden" });
    await loadArtworkListPage({ artist: ID } as never);
    expect(fetchAdminJson).toHaveBeenCalledTimes(1);
    expect(fetchAdminJson).not.toHaveBeenCalledWith(`artists/${ID}`);
  });

  it("returns only the refusal for an artwork the API refuses", async () => {
    fetchAdminJson.mockResolvedValue({ status: "forbidden" });
    expect(await loadArtworkEditorPage(ID)).toEqual({ status: "forbidden" });
  });

  it("sends a signed-out person to sign in, not to the denied state", async () => {
    fetchAdminJson.mockResolvedValue({ status: "unauthorized" });
    loadAdminSession.mockResolvedValue({ status: "unauthorized" });
    expect(await loadArtworkListPage(QUERY)).toEqual({ status: "unauthorized" });
  });
});
