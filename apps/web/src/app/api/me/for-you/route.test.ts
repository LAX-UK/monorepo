import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getCurrent = vi.fn();
const loadForYouRow = vi.fn();
vi.mock("@/lib/data/container.server", () => ({
  getServerDataContainer: async () => ({ session: { getCurrent } }),
}));
vi.mock("@/lib/home-sections/for-you.server", () => ({
  loadForYouRow: (...a: unknown[]) => loadForYouRow(...a),
}));

import { DashboardFetchError } from "@/lib/dashboard/dashboard-fetch-errors";
import { GET } from "./route";

const row = { department: "Paintings", lots: [] };

beforeEach(() => {
  getCurrent.mockReset();
  loadForYouRow.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("GET /api/me/for-you", () => {
  it("answers 401 to a signed-out visitor and reads nothing", async () => {
    getCurrent.mockResolvedValue(null);
    const res = await GET();
    expect(res.status).toBe(401);
    expect(loadForYouRow).not.toHaveBeenCalled();
  });

  it("returns the signed-in buyer's row, never cached", async () => {
    getCurrent.mockResolvedValue({ id: "u-ok" });
    loadForYouRow.mockResolvedValue(row);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({ data: row });
  });

  it("returns null data when there is no qualifying interest", async () => {
    getCurrent.mockResolvedValue({ id: "u-none" });
    loadForYouRow.mockResolvedValue(null);
    expect(await (await GET()).json()).toEqual({ data: null });
  });

  it("falls back to no row when the read fails", async () => {
    getCurrent.mockResolvedValue({ id: "u-fail" });
    loadForYouRow.mockRejectedValue(new Error("down"));
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: null });
  });

  it.each([403, 404])(
    "answers no row, without an error log, for an account the API refuses (%i)",
    async (status) => {
      getCurrent.mockResolvedValue({ id: `u-refused-${status}` });
      loadForYouRow.mockRejectedValue(
        new DashboardFetchError({ slice: "settings", status, code: null }),
      );
      const res = await GET();
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ data: null });
      expect(console.error).not.toHaveBeenCalled();
    },
  );

  it("still logs other failures, such as the API being down", async () => {
    getCurrent.mockResolvedValue({ id: "u-500" });
    loadForYouRow.mockRejectedValue(
      new DashboardFetchError({ slice: "settings", status: 500, code: null }),
    );
    await GET();
    expect(console.error).toHaveBeenCalled();
  });

  it("limits each buyer to 30 reads a minute, per buyer", async () => {
    getCurrent.mockResolvedValue({ id: "u-limit" });
    loadForYouRow.mockResolvedValue(null);
    for (let i = 0; i < 30; i++) expect((await GET()).status).toBe(200);
    const limited = await GET();
    expect(limited.status).toBe(429);
    expect(limited.headers.get("Retry-After")).toBe("60");
    getCurrent.mockResolvedValue({ id: "u-other" });
    expect((await GET()).status).toBe(200);
  });
});
