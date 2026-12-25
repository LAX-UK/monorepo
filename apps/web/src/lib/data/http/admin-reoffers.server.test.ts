import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const authedServerFetch = vi.fn();
vi.mock("@/lib/data/http/authed-server-fetch", () => ({
  authedServerFetch: (...args: unknown[]) => authedServerFetch(...args),
}));

const INVOICE = "7f3a0a52-0b8e-4a63-b7a9-3c2a4b1f0d11";
const NEW_INVOICE = "0c2a8a52-3f58-4c9c-8d3a-3b0f3d2f4b11";

const answer = (status: number, data?: unknown) =>
  new Response(JSON.stringify(data === undefined ? {} : { data }), { status });

describe("getReinvoiceStatus", () => {
  let logged: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    authedServerFetch.mockReset();
    logged = vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => logged.mockRestore());

  it("reads the whole answer and the reduced one, logging nothing", async () => {
    const { getReinvoiceStatus } = await import("./admin-reoffers.server");
    authedServerFetch.mockResolvedValueOnce(
      answer(200, {
        state: "available",
        canAct: true,
        invoiceId: INVOICE,
        creditedInvoiceNumber: "INV-1",
        lotTitle: "Lot",
        buyerAccountName: "Buyer Ltd",
        totalMinor: 100,
        lateMoneyMinor: null,
      }),
    );
    expect(await getReinvoiceStatus(INVOICE)).toMatchObject({ canAct: true, totalMinor: 100 });
    authedServerFetch.mockResolvedValueOnce(
      answer(200, { state: "available", canAct: false, invoiceId: INVOICE }),
    );
    expect(await getReinvoiceStatus(INVOICE)).toEqual({
      state: "available",
      canAct: false,
      invoiceId: INVOICE,
    });
    authedServerFetch.mockResolvedValueOnce(
      answer(200, {
        state: "done",
        canAct: false,
        invoiceId: INVOICE,
        newInvoiceId: NEW_INVOICE,
        newInvoiceNumber: "INV-2",
      }),
    );
    expect(await getReinvoiceStatus(INVOICE)).toMatchObject({ state: "done", canAct: false });
    expect(logged).not.toHaveBeenCalled();
  });

  it("logs a read that really failed, and leaves the row out", async () => {
    const { getReinvoiceStatus } = await import("./admin-reoffers.server");
    authedServerFetch.mockResolvedValueOnce(answer(500));
    expect(await getReinvoiceStatus(INVOICE)).toBeNull();
    expect(logged).toHaveBeenCalledTimes(1);
  });
});
