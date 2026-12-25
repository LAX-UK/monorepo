import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const authedServerFetch = vi.fn();
vi.mock("@/lib/data/http/authed-server-fetch", () => ({ authedServerFetch }));

const CODE = "1000.codevalue.secretpart";
const STATE = "statevalue1234567890";

function callback(search = `?code=${CODE}&state=${STATE}&accounts-server=https%3A%2F%2Fevil.test`) {
  return new NextRequest(`http://localhost:3000/admin/finance/accounting/books-callback${search}`);
}

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

let logged: string;
beforeEach(() => {
  authedServerFetch.mockReset();
  logged = "";
  vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    logged += JSON.stringify(args);
  });
});
afterEach(() => vi.restoreAllMocks());

describe("GET /admin/finance/accounting/books-callback", () => {
  it("passes only code and state to the API and redirects to the connected notice", async () => {
    authedServerFetch.mockResolvedValue(json({ ok: true }, 200));
    const { GET } = await import("./route");

    const res = await GET(callback());

    const [path, init] = authedServerFetch.mock.calls[0] as [string, { body: string }];
    expect(path).toBe("/admin/finance/integrations/books/oauth/complete");
    expect(JSON.parse(init.body)).toEqual({ state: STATE, code: CODE });
    const location = new URL(res.headers.get("location") ?? "");
    expect(location.pathname).toBe("/admin/integrations/zoho-books");
    expect(location.search).toBe("?books=connected");
  }, 30_000);

  it("redirects with a fixed code and never carries the code, the state or the API's text", async () => {
    authedServerFetch.mockResolvedValue(
      json({ error: "invalid_state", detail: `refresh ${CODE}` }, 400),
    );
    const { GET } = await import("./route");

    const res = await GET(callback());

    const href = res.headers.get("location") ?? "";
    expect(new URL(href).search).toBe("?books=error_invalid_state");
    for (const secret of [CODE, STATE, "evil.test"]) {
      expect(href).not.toContain(secret);
      expect(logged).not.toContain(secret);
    }
    expect(logged).toContain("invalid_state");
  });

  it("sends nothing to the API when code or state is missing", async () => {
    const { GET } = await import("./route");

    const res = await GET(callback("?state=s1"));

    expect(authedServerFetch).not.toHaveBeenCalled();
    expect(new URL(res.headers.get("location") ?? "").search).toBe("?books=error_missing_code");
  });

  it("tells a stale sign-in apart from 'not allowed'", async () => {
    authedServerFetch.mockResolvedValueOnce(
      json({ error: "Recent sign-in required", code: "step_up_required" }, 403),
    );
    const { GET } = await import("./route");
    expect(new URL((await GET(callback())).headers.get("location") ?? "").search).toBe(
      "?books=error_step_up_required",
    );
    authedServerFetch.mockResolvedValueOnce(json({ error: "Forbidden" }, 403));
    expect(new URL((await GET(callback())).headers.get("location") ?? "").search).toBe(
      "?books=error_not_authorised",
    );
  });
});
