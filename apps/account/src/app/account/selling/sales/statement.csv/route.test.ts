import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const loadSellingPage = vi.fn();
const loadSalesSection = vi.fn();

vi.mock("@/server/application/load-selling", () => ({
  loadSellingPage: (...args: unknown[]) => loadSellingPage(...args),
}));
vi.mock("@/server/application/load-selling-sections", () => ({
  loadSalesSection: (...args: unknown[]) => loadSalesSection(...args),
}));

const { GET } = await import("./route");

const get = (query = "?period=last-tax-year") =>
  GET(new NextRequest(`https://account.test/account/selling/sales/statement.csv${query}`));

describe("GET /account/selling/sales/statement.csv", () => {
  beforeEach(() => {
    loadSellingPage.mockReset();
    loadSalesSection.mockReset();
    loadSellingPage.mockResolvedValue({ status: "ok", handle: { sid: "s" } });
  });

  it("serves the statement as a download", async () => {
    loadSalesSection.mockResolvedValue({ status: "ok", view: { rows: [] } });
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toMatch(
      /^attachment; filename="lax-sales-last-tax-year-/,
    );
  });

  it("sends a LAX Shop outage to the statement unavailable page, never a bare text page", async () => {
    loadSalesSection.mockResolvedValue({ status: "unavailable" });
    const res = await get();
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(
      "https://account.test/account/selling/sales/statement-unavailable?period=last-tax-year",
    );
  });

  it("sends a session outage to the same page", async () => {
    loadSellingPage.mockResolvedValue({ status: "unavailable" });
    const res = await get("");
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(
      "https://account.test/account/selling/sales/statement-unavailable",
    );
    expect(loadSalesSection).not.toHaveBeenCalled();
  });

  it("sends someone without the Sales tool to the Sales page, which says why it is closed", async () => {
    loadSellingPage.mockResolvedValue({ status: "forbidden" });
    const res = await get();
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("https://account.test/account/selling/sales");
  });

  it("still sends a signed-out person to sign in and back to Sales", async () => {
    loadSellingPage.mockResolvedValue({ status: "unsigned" });
    const res = await get();
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(
      "https://account.test/api/auth/login?returnTo=%2Faccount%2Fselling%2Fsales",
    );
  });
});
