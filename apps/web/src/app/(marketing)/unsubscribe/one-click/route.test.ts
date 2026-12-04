import { beforeEach, describe, expect, it, vi } from "vitest";

const unsubscribeOneClick = vi.fn();
vi.mock("@/lib/data/http/email-unsubscribe.server", () => ({
  unsubscribeOneClick: (...args: unknown[]) => unsubscribeOneClick(...args),
}));

import { GET, POST } from "./route";

beforeEach(() => unsubscribeOneClick.mockReset());

const INTERNAL = "http://0.0.0.0:3000";

const post = (url: string, body = "") =>
  POST(
    new Request(url, {
      method: "POST",
      body,
      headers: { "content-type": "application/x-www-form-urlencoded" },
    }),
  );

describe("/unsubscribe/one-click", () => {
  it("sends a GET to the confirmation page with a relative Location, even behind the proxy", () => {
    const res = GET(new Request(`${INTERNAL}/unsubscribe/one-click?t=abc.def`));
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/unsubscribe?t=abc.def");
    expect(unsubscribeOneClick).not.toHaveBeenCalled();
  });

  it("unsubscribes on a one-click POST and answers 200 in plain text", async () => {
    unsubscribeOneClick.mockResolvedValue("done");
    const res = await post(
      `${INTERNAL}/unsubscribe/one-click?t=abc.def`,
      "List-Unsubscribe=One-Click",
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/plain");
    expect(unsubscribeOneClick).toHaveBeenCalledWith("abc.def");
  });

  it("answers 200 again on a repeat", async () => {
    unsubscribeOneClick.mockResolvedValue("done");
    await post(`${INTERNAL}/unsubscribe/one-click?t=abc.def`);
    const again = await post(`${INTERNAL}/unsubscribe/one-click?t=abc.def`);
    expect(again.status).toBe(200);
  });

  it("keeps an essential email on", async () => {
    unsubscribeOneClick.mockResolvedValue("essential");
    const res = await post(`${INTERNAL}/unsubscribe/one-click?t=abc.def`);
    expect(res.status).toBe(409);
  });

  it("answers 400 for an invalid link, or none, without saying why", async () => {
    unsubscribeOneClick.mockResolvedValue("invalid");
    const bad = await post(`${INTERNAL}/unsubscribe/one-click?t=bad`);
    expect(bad.status).toBe(400);
    expect(await bad.text()).toBe("Invalid unsubscribe link");
    unsubscribeOneClick.mockClear();
    const none = await post(`${INTERNAL}/unsubscribe/one-click`);
    expect(none.status).toBe(400);
    expect(unsubscribeOneClick).not.toHaveBeenCalled();
  });

  it("answers 503 when the unsubscribe could not be applied, so the mail provider retries", async () => {
    unsubscribeOneClick.mockResolvedValue("unavailable");
    const res = await post(`${INTERNAL}/unsubscribe/one-click?t=abc.def`);
    expect(res.status).toBe(503);
  });
});
