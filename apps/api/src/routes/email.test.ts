import { describe, expect, it, vi } from "vitest";
import { createUnsubscribeToken } from "../lib/email-unsubscribe-token.js";
import { EssentialEmailError } from "../services/email-unsubscribe.service.js";
import { createEmailRoutes } from "./email.js";

const secret = "test-unsubscribe-secret-long-enough";

function app(applyToken: (token: string) => Promise<void> = async () => undefined) {
  return createEmailRoutes({
    env: { EMAIL_UNSUBSCRIBE_SECRET: secret, WEB_ORIGIN: "https://lax.bid/" },
    userService: { getById: async () => ({ id: "u1", email: "ada@example.com" }) },
    emailUnsubscribeService: { applyToken },
  } as never);
}

const typeToken = (notificationType: "outbid" | "lot_won" | "lot_ended_seller") =>
  createUnsubscribeToken({ scope: "type", userId: "u1", notificationType }, secret);

describe("email unsubscribe routes", () => {
  it.each([
    ["outbid", "Outbid"],
    ["lot_won", "You won a lot"],
  ] as const)(
    "explains that the %s email stays on, with a link to preferences",
    async (type, name) => {
      const res = await app().request(`/unsubscribe?t=${encodeURIComponent(typeToken(type))}`);
      const html = await res.text();
      expect(html).toContain("This email stays on");
      expect(html).toContain(`The "${name}" email is an essential service message`);
      expect(html).toContain('href="https://lax.bid/settings#alerts"');
      expect(html).not.toContain("<form");
    },
  );

  it("still offers the confirm button for an optional type", async () => {
    const res = await app().request(
      `/unsubscribe?t=${encodeURIComponent(typeToken("lot_ended_seller"))}`,
    );
    expect(await res.text()).toContain("<form");
  });

  it("reports an essential email in the preview", async () => {
    const res = await app().request(
      `/unsubscribe/preview?t=${encodeURIComponent(typeToken("outbid"))}`,
    );
    expect(((await res.json()) as { data: unknown }).data).toMatchObject({
      essential: true,
      notificationType: "outbid",
    });
  });

  it("answers 409 when asked to switch off an essential email", async () => {
    const applyToken = vi.fn(async () => {
      throw new EssentialEmailError();
    });
    const res = await app(applyToken).request(
      `/unsubscribe?t=${encodeURIComponent(typeToken("lot_won"))}`,
      { method: "POST" },
    );
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ ok: false, essential: true });
  });
});
