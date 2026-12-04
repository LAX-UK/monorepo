import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/api-base", () => ({ apiBaseUrl: () => "https://api.test" }));

const { confirmUnsubscribe } = await import("./email-unsubscribe.client");

describe("confirmUnsubscribe", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("reports success", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ ok: true }));
    expect(await confirmUnsubscribe("t")).toEqual({ ok: true });
  });

  it("explains that an essential email stays on when the API answers 409", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json({ ok: false, essential: true }, { status: 409 }),
    );
    const result = await confirmUnsubscribe("t");
    expect(result).toMatchObject({ ok: false });
    expect(JSON.stringify(result)).toMatch(/essential service email, so it stays on/);
  });

  it("keeps the general message for any other failure", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ ok: false }, { status: 400 }));
    expect(JSON.stringify(await confirmUnsubscribe("t"))).toMatch(/could not update/);
  });
});
