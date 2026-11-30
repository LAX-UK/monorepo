import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/observability/instrument-server-action", () => ({
  instrumentServerAction: (_name: string, fn: () => unknown) => fn(),
}));
const authedServerFetch = vi.fn();
vi.mock("@/lib/data/http/authed-fetch.server", () => ({
  authedServerFetch: (...a: unknown[]) => authedServerFetch(...a),
}));

import { setOrgTwoFactorPolicyAction } from "./two-factor-policy.actions";

const answer = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("setOrgTwoFactorPolicyAction", () => {
  beforeEach(() => authedServerFetch.mockReset());

  it.each(["recent_auth_required", "credential_required"])(
    "passes the %s refusal on as an error code",
    async (code) => {
      authedServerFetch.mockResolvedValue(answer(403, { error: "x", code }));
      expect(await setOrgTwoFactorPolicyAction("org", false)).toEqual({
        ok: false,
        error: "Recent sign-in required",
        errorCode: code,
      });
    },
  );

  it("keeps the permission message for any other 403", async () => {
    authedServerFetch.mockResolvedValue(answer(403, { error: "forbidden" }));
    expect(await setOrgTwoFactorPolicyAction("org", false)).toEqual({
      ok: false,
      error: "You don't have permission to change this.",
    });
  });

  it("succeeds on 200", async () => {
    authedServerFetch.mockResolvedValue(answer(200, { data: {} }));
    expect(await setOrgTwoFactorPolicyAction("org", false)).toEqual({ ok: true });
  });
});
