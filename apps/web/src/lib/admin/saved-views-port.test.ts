import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  adminCreateSavedViewAction: vi.fn(),
  adminRenameSavedViewAction: vi.fn(),
  adminReorderSavedViewsAction: vi.fn(),
  adminDeleteSavedViewAction: vi.fn(),
}));
vi.mock("@/lib/actions/admin/admin-saved-views", () => actions);

import { createSavedViewsPort } from "./saved-views-port";

const row = { id: "a", label: "Drafts", query: "status=draft" };

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  for (const action of Object.values(actions)) action.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const answer = (body: unknown, status = 200) =>
  fetchMock.mockResolvedValueOnce(Response.json(body, { status }));

describe("the Bid admin saved views port", () => {
  const port = createSavedViewsPort("bid-admin.lots");

  it("loads its own list with a plain GET, never a server action", async () => {
    answer({ ok: true, data: [row] });

    expect(await port.load()).toEqual([row]);
    expect(fetchMock).toHaveBeenCalledWith("/api/admin/saved-views?listKey=bid-admin.lots", {
      credentials: "same-origin",
      cache: "no-store",
    });
    for (const action of Object.values(actions)) expect(action).not.toHaveBeenCalled();
  });

  it("loads an empty list when the person has no views", async () => {
    answer({ ok: true, data: [] });

    expect(await port.load()).toEqual([]);
  });

  it("creates for its own list", async () => {
    actions.adminCreateSavedViewAction.mockResolvedValue({ ok: true, data: row });

    expect(await port.create({ label: "Drafts", query: "status=draft" })).toEqual(row);
    expect(actions.adminCreateSavedViewAction).toHaveBeenCalledWith({
      listKey: "bid-admin.lots",
      label: "Drafts",
      query: "status=draft",
    });
  });

  it("renames, reorders and deletes", async () => {
    actions.adminRenameSavedViewAction.mockResolvedValue({ ok: true, data: row });
    actions.adminReorderSavedViewsAction.mockResolvedValue({ ok: true });
    actions.adminDeleteSavedViewAction.mockResolvedValue({ ok: true });

    expect(await port.rename("a", "Drafts")).toEqual(row);
    expect(actions.adminRenameSavedViewAction).toHaveBeenCalledWith("a", { label: "Drafts" });
    await port.reorder(["b", "a"]);
    expect(actions.adminReorderSavedViewsAction).toHaveBeenCalledWith({
      listKey: "bid-admin.lots",
      ids: ["b", "a"],
    });
    await port.remove("a");
    expect(actions.adminDeleteSavedViewAction).toHaveBeenCalledWith("a");
  });

  it.each([
    ["duplicate_label", "duplicate"],
    ["limit_reached", "limit"],
    ["order_changed", "stale"],
  ])("turns the API's %s into a %s error with its words", async (errorCode, code) => {
    actions.adminCreateSavedViewAction.mockResolvedValue({
      ok: false,
      error: "Say this.",
      status: 409,
      errorCode,
    });

    await expect(port.create({ label: "x", query: "" })).rejects.toMatchObject({
      name: "SavedViewsError",
      code,
      message: "Say this.",
    });
  });

  it("treats a missing view as changed elsewhere", async () => {
    actions.adminDeleteSavedViewAction.mockResolvedValue({
      ok: false,
      error: "View not found",
      status: 404,
    });

    await expect(port.remove("a")).rejects.toMatchObject({ code: "stale" });
  });

  it("gives a plain failure for anything else, and when the server cannot be reached", async () => {
    answer({ ok: false, error: "internal detail", status: 500 }, 500);
    await expect(port.load()).rejects.toMatchObject({
      code: "failed",
      message: "Something went wrong. Try again.",
    });

    fetchMock.mockRejectedValueOnce(new TypeError("network"));
    await expect(port.load()).rejects.toMatchObject({ code: "failed" });

    fetchMock.mockResolvedValueOnce(new Response("<html>gateway</html>", { status: 502 }));
    await expect(port.load()).rejects.toMatchObject({ code: "failed" });

    actions.adminRenameSavedViewAction.mockRejectedValueOnce(new Error("network"));
    await expect(port.rename("a", "x")).rejects.toMatchObject({ code: "failed" });
  });
});
