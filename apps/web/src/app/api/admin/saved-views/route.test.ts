import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getUser = vi.fn();
const list = vi.fn();

vi.mock("@/lib/data/http/session.server", () => ({
  getServerSessionUser: () => getUser(),
}));
vi.mock("@/lib/data/write-container.server", () => ({
  getWriteContainer: () => ({ adminSavedViews: { list } }),
}));

import { GET } from "./route";

const call = (query: string) =>
  GET(new NextRequest(`https://lax.test/api/admin/saved-views?${query}`));

describe("GET /api/admin/saved-views", () => {
  beforeEach(() => {
    getUser.mockReset().mockResolvedValue({ id: "staff-1" });
    list.mockReset();
  });

  it("returns the person's views for the list, never cached", async () => {
    list.mockResolvedValue({
      ok: true,
      status: 200,
      data: [{ id: "v1", label: "Drafts", query: "status=draft", listKey: "bid-admin.lots" }],
    });

    const res = await call("listKey=bid-admin.lots");

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(list).toHaveBeenCalledWith("bid-admin.lots");
    expect(await res.json()).toEqual({
      ok: true,
      data: [{ id: "v1", label: "Drafts", query: "status=draft" }],
    });
  });

  it("asks a signed-out visitor to sign in, without reaching the API", async () => {
    getUser.mockResolvedValue(null);

    const res = await call("listKey=bid-admin.lots");

    expect(res.status).toBe(401);
    expect(list).not.toHaveBeenCalled();
  });

  it("refuses a list it does not know", async () => {
    const res = await call("listKey=nope");

    expect(res.status).toBe(400);
    expect(list).not.toHaveBeenCalled();
  });

  it("passes the API's refusal on with its status and code", async () => {
    list.mockResolvedValue({
      ok: false,
      status: 403,
      message: "You cannot keep views for this list",
      code: "missing_capability",
    });

    const res = await call("listKey=bid-admin.lots");

    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({
      ok: false,
      error: "You cannot keep views for this list",
      errorCode: "missing_capability",
    });
  });
});
