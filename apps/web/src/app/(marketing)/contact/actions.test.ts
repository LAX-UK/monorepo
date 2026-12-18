import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/observability/instrument-server-action", () => ({
  instrumentServerAction: async (_name: string, run: () => Promise<unknown>) => run(),
}));
vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers({
      "x-forwarded-for": "203.0.113.9",
      referer: "https://lax.bid/contact?intent=press",
    }),
}));
// Each submission is its own visitor, so the form's own limit of four a minute is not in play.
let visitors = 0;
vi.mock("@/lib/contact/contact-request.server", () => ({
  visitorAddress: async () => `203.0.113.${++visitors}`,
  sourcePage: async () => "/contact?intent=press",
}));
const dispatch = vi.fn();
const enquirableLot = vi.fn();
vi.mock("@/lib/contact/http-contact-dispatcher.server", () => ({
  httpContactDispatcher: {
    dispatch: (input: unknown) => dispatch(input),
    enquirableLot: (id: string) => enquirableLot(id),
  },
}));

const { submitContactFormResult } = await import("./actions");
const { ContactDispatchError } = await import("@/lib/contact/contact-dispatcher");

const values = {
  firstName: "Ada",
  lastName: "Lovelace",
  email: "ada@example.com",
  topic: "press" as const,
  message: "A question about the next sale.",
  website: "",
};

describe("submitContactFormResult", () => {
  beforeEach(() => {
    dispatch.mockReset();
    enquirableLot.mockReset();
  });

  it("sends the enquiry with the page it came from and reports success", async () => {
    dispatch.mockResolvedValue(undefined);

    const result = await submitContactFormResult(values);

    expect(result).toEqual({ ok: true });
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        intent: "general",
        name: "Ada Lovelace",
        topic: "press",
        sourcePage: "/contact?intent=press",
      }),
    );
  });

  it("answers with a failure, never a success, when the enquiry is not delivered", async () => {
    dispatch.mockRejectedValue(new ContactDispatchError("down", 502));

    const result = await submitContactFormResult(values);

    expect(result).toMatchObject({ ok: false, status: 502 });
  });

  it("tells a signed-in sender whose account could not be confirmed what to do", async () => {
    dispatch.mockRejectedValue(new ContactDispatchError("refused", 403, "account_not_confirmed"));

    const result = await submitContactFormResult(values);

    expect(result).toMatchObject({
      ok: false,
      status: 403,
      error:
        "We could not confirm your account. Sign out and send the enquiry as a guest, or try again.",
    });
  });

  it("asks the visitor to wait when the API rate limits them", async () => {
    dispatch.mockRejectedValue(new ContactDispatchError("limited", 429));

    const result = await submitContactFormResult(values);

    expect(result).toMatchObject({ ok: false, error: expect.stringContaining("Too many") });
  });

  it("does not send a honeypot submission, and says nothing about it", async () => {
    const result = await submitContactFormResult({ ...values, website: "https://spam.test" });

    expect(result).toEqual({ ok: true });
    expect(dispatch).not.toHaveBeenCalled();
  });

  describe("an enquiry about a lot", () => {
    const lotId = "6f1c1c1e-8a53-4c0a-9d56-0c1f7d6b2a10";
    const lot = {
      lotId,
      lotNumber: 12,
      title: "Untitled (Blue)",
      artistName: "Jane Doe",
      saleTitle: "Modern and Post-War Art",
      picturePath: null,
    };

    it("sends the lot intent with the lot id only, and the lot page as where it came from", async () => {
      enquirableLot.mockResolvedValue(lot);
      dispatch.mockResolvedValue(undefined);

      const result = await submitContactFormResult({ ...values, topic: "buying" }, lotId);

      expect(result).toEqual({ ok: true });
      expect(enquirableLot).toHaveBeenCalledWith(lotId);
      const sent = dispatch.mock.calls[0]?.[0] as Record<string, unknown>;
      expect(sent).toMatchObject({
        intent: "lot",
        lotId,
        name: "Ada Lovelace",
        email: "ada@example.com",
        message: "A question about the next sale.",
        sourcePage: `/lot/untitled-blue/${lotId}`,
      });
      expect(sent).not.toHaveProperty("topic");
      expect(sent).not.toHaveProperty("title");
    });

    it("sends a general enquiry when the lot is no longer one the page offers Enquire for", async () => {
      enquirableLot.mockResolvedValue(null);
      dispatch.mockResolvedValue(undefined);

      const result = await submitContactFormResult(values, lotId);

      expect(result).toEqual({ ok: true });
      expect(dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          intent: "general",
          topic: "press",
          sourcePage: "/contact?intent=press",
        }),
      );
    });

    it("sends a general enquiry for an id that is not a lot id, without asking the API", async () => {
      dispatch.mockResolvedValue(undefined);

      await submitContactFormResult(values, "not-a-lot");

      expect(enquirableLot).not.toHaveBeenCalled();
      expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ intent: "general" }));
    });

    it("sends a general enquiry when the card was removed (no lot id)", async () => {
      dispatch.mockResolvedValue(undefined);

      await submitContactFormResult(values);

      expect(enquirableLot).not.toHaveBeenCalled();
      expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ intent: "general" }));
    });
  });
});
