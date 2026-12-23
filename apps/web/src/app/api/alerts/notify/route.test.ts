import { beforeEach, describe, expect, it, vi } from "vitest";

const forwardAlertSignup = vi.fn();
vi.mock("@/lib/data/http/alerts.server", () => ({
  forwardAlertSignup: (...args: unknown[]) => forwardAlertSignup(...args),
}));

import { POST } from "./route";

beforeEach(() => forwardAlertSignup.mockReset());

const INTERNAL = "http://0.0.0.0:3000";

function submit(email: string) {
  return POST(
    new Request(`${INTERNAL}/api/alerts/notify`, {
      method: "POST",
      body: `email=${encodeURIComponent(email)}&source=web_home_cover`,
      headers: { "content-type": "application/x-www-form-urlencoded" },
    }),
  );
}

describe("/api/alerts/notify", () => {
  it("sends an empty form back to the alerts band with a relative Location", async () => {
    const res = await POST(new Request(`${INTERNAL}/api/alerts/notify`, { method: "POST" }));
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/?alerts=invalid#alerts");
    expect(forwardAlertSignup).not.toHaveBeenCalled();
  });

  it.each([
    [{ ok: true, status: 200 }, "submitted"],
    [{ ok: false, status: 429 }, "limited"],
    [{ ok: false, status: 500 }, "failed"],
  ])("reports the %j answer as %s, behind the proxy", async (answer, outcome) => {
    forwardAlertSignup.mockResolvedValue(answer);
    const res = await submit("ada@example.com");
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`/?alerts=${outcome}#alerts`);
  });
});
