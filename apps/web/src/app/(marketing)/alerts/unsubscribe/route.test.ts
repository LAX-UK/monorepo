import { beforeEach, describe, expect, it, vi } from "vitest";

const stopAlertsOneClick = vi.fn();
vi.mock("@/lib/data/http/alerts.server", () => ({
  stopAlertsOneClick: (...args: unknown[]) => stopAlertsOneClick(...args),
}));

import { GET, POST } from "./route";

beforeEach(() => stopAlertsOneClick.mockReset());

const INTERNAL = "http://0.0.0.0:3000";

describe("/alerts/unsubscribe", () => {
  it("answers a GET with a relative 303 to the stop page and changes nothing", () => {
    const res = GET(new Request(`${INTERNAL}/alerts/unsubscribe?t=abc.def`));
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/alerts/stop?t=abc.def");
    expect(stopAlertsOneClick).not.toHaveBeenCalled();
  });

  it("stops every topic on a one-click POST and answers 200 in plain text", async () => {
    stopAlertsOneClick.mockResolvedValue("done");
    const res = await POST(
      new Request(`${INTERNAL}/alerts/unsubscribe?t=abc.def`, {
        method: "POST",
        body: "List-Unsubscribe=One-Click",
        headers: { "content-type": "application/x-www-form-urlencoded" },
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/plain");
    expect(stopAlertsOneClick).toHaveBeenCalledWith("abc.def");
  });

  it("answers 400 for a link that does not work, or none", async () => {
    stopAlertsOneClick.mockResolvedValue("invalid");
    const bad = await POST(new Request(`${INTERNAL}/alerts/unsubscribe?t=bad`, { method: "POST" }));
    expect(bad.status).toBe(400);
    const none = await POST(new Request(`${INTERNAL}/alerts/unsubscribe`, { method: "POST" }));
    expect(none.status).toBe(400);
  });

  it("answers 503 when it could not be applied, so the mail provider retries", async () => {
    stopAlertsOneClick.mockResolvedValue("unavailable");
    const res = await POST(
      new Request(`${INTERNAL}/alerts/unsubscribe?t=abc.def`, { method: "POST" }),
    );
    expect(res.status).toBe(503);
  });
});
