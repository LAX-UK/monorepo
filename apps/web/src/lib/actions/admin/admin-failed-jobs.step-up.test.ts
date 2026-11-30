import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchMock = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/observability/instrument-server-action", () => ({
  instrumentServerAction: async (_name: string, run: () => Promise<unknown>) => run(),
}));
vi.mock("@/lib/auth/assert-admin-action-capability", () => ({
  denyUnlessAdminCapability: async () => null,
}));
vi.mock("@/lib/data/http/authed-server-fetch", () => ({
  authedServerFetch: (...args: unknown[]) => fetchMock(...args),
}));
vi.mock("@/lib/auth/step-up/staff-step-up.server", () => ({
  isStaffStepUpResponse: async (res: Response) => {
    if (res.status !== 403) return false;
    return ((await res.clone().json()) as { code?: string }).code === "step_up_required";
  },
}));

const { retryFailedJobsAction, discardFailedJobsAction, restoreFailedJobsAction } = await import(
  "./admin-failed-jobs"
);

const ID = "4f0c1d2e-0000-4000-8000-00000000abcd";
const stale = () =>
  new Response(JSON.stringify({ error: "Recent sign-in required", code: "step_up_required" }), {
    status: 403,
    headers: { "Content-Type": "application/json" },
  });

describe("failed-job decisions and a stale staff sign-in", () => {
  beforeEach(() => fetchMock.mockReset());

  it.each([
    ["retry", () => retryFailedJobsAction({ ids: [ID], confirmRepeat: false })],
    ["discard", () => discardFailedJobsAction({ ids: [ID], reason: "duplicate" })],
    ["restore", () => restoreFailedJobsAction({ ids: [ID] })],
  ])("returns step_up_required for %s so the person is asked to sign in again", async (_n, run) => {
    fetchMock.mockResolvedValue(stale());
    expect(await run()).toMatchObject({ ok: false, status: 403, errorCode: "step_up_required" });
  });

  it("keeps the generic failure for any other refusal", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 500 }));
    expect(await retryFailedJobsAction({ ids: [ID], confirmRepeat: false })).toMatchObject({
      ok: false,
      status: 500,
      error: "The retry did not go through. Try again in a moment.",
    });
  });
});
