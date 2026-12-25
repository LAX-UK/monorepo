import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("react", async () => {
  const actual = await vi.importActual<typeof import("react")>("react");
  return { ...actual, cache: <T>(fn: T) => fn };
});
const fetchAuthed = vi.hoisted(() => vi.fn());
vi.mock("@/lib/data/http/authed-server-fetch", () => ({ authedServerFetch: fetchAuthed }));

const { getAdminLaxAuctionsRecording, getAdminLaxAuctionsSummary } = await import(
  "./admin-lax-auctions-summary.server"
);

const STARTED = {
  recordingStarted: true,
  recordedFrom: "2027-01-11T09:00:00.000Z",
  weekStart: "2027-02-22",
  monthStart: "2027-02-01",
  joined: { week: 4, month: 23 },
  existing: { week: 6, month: 31 },
};

describe("getAdminLaxAuctionsSummary", () => {
  beforeEach(() => fetchAuthed.mockReset());

  it("parses 'not started'", async () => {
    fetchAuthed.mockResolvedValueOnce(Response.json({ data: { recordingStarted: false } }));
    expect(await getAdminLaxAuctionsSummary()).toEqual({ recordingStarted: false });
    expect(fetchAuthed).toHaveBeenCalledWith("/admin/clients/lax-auctions-summary");
  });

  it("parses a started summary", async () => {
    fetchAuthed.mockResolvedValueOnce(Response.json({ data: STARTED }));
    expect(await getAdminLaxAuctionsSummary()).toEqual(STARTED);
  });

  it("rejects a malformed weekStart", async () => {
    fetchAuthed.mockResolvedValueOnce(
      Response.json({ data: { ...STARTED, weekStart: "22/02/2027" } }),
    );
    await expect(getAdminLaxAuctionsSummary()).rejects.toThrow(/weekStart/);
  });

  it("rejects a recordedFrom that is not an instant", async () => {
    fetchAuthed.mockResolvedValueOnce(
      Response.json({ data: { ...STARTED, recordedFrom: "11 Jan 2027" } }),
    );
    await expect(getAdminLaxAuctionsSummary()).rejects.toThrow(/recordedFrom/);
  });

  it("throws 'forbidden' on 403", async () => {
    fetchAuthed.mockResolvedValueOnce(new Response("no", { status: 403 }));
    await expect(getAdminLaxAuctionsSummary()).rejects.toThrow("forbidden");
  });
});

describe("getAdminLaxAuctionsRecording", () => {
  beforeEach(() => fetchAuthed.mockReset());

  it("parses 'not started'", async () => {
    fetchAuthed.mockResolvedValueOnce(Response.json({ data: { recordingStarted: false } }));
    expect(await getAdminLaxAuctionsRecording()).toEqual({ recordingStarted: false });
    expect(fetchAuthed).toHaveBeenCalledWith("/admin/clients/lax-auctions-recording");
  });

  it("parses a started recording", async () => {
    const started = { recordingStarted: true, recordedFrom: "2027-01-11T09:00:00.000Z" };
    fetchAuthed.mockResolvedValueOnce(Response.json({ data: started }));
    expect(await getAdminLaxAuctionsRecording()).toEqual(started);
  });

  it("rejects a started recording without a valid start", async () => {
    fetchAuthed.mockResolvedValueOnce(
      Response.json({ data: { recordingStarted: true, recordedFrom: "soon" } }),
    );
    await expect(getAdminLaxAuctionsRecording()).rejects.toThrow(/recordedFrom/);
  });

  it("throws 'forbidden' on 403", async () => {
    fetchAuthed.mockResolvedValueOnce(new Response("no", { status: 403 }));
    await expect(getAdminLaxAuctionsRecording()).rejects.toThrow("forbidden");
  });
});
