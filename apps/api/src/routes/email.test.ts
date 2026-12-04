import { describe, expect, it, vi } from "vitest";
import { createUnsubscribeToken } from "../lib/email-unsubscribe-token.js";
import {
  EssentialEmailError,
  InvalidUnsubscribeLinkError,
} from "../services/email-unsubscribe.service.js";
import { createEmailRoutes } from "./email.js";

const secret = "test-unsubscribe-secret-long-enough";

const info = vi.fn();

function app(applyToken: (token: string) => Promise<unknown> = async () => typeTokenPayload) {
  return createEmailRoutes(
    {
      env: { EMAIL_UNSUBSCRIBE_SECRET: secret, WEB_ORIGIN: "https://lax.bid/" },
      userService: { getById: async () => ({ id: "u1", email: "ada@example.com" }) },
      emailUnsubscribeService: { applyToken },
    } as never,
    { info } as never,
  );
}

const typeTokenPayload = {
  scope: "type",
  userId: "u1",
  notificationType: "lot_ended_seller",
} as const;

const typeToken = (notificationType: "outbid" | "lot_won" | "lot_ended_seller") =>
  createUnsubscribeToken({ scope: "type", userId: "u1", notificationType }, secret);

describe("email unsubscribe routes", () => {
  it("sends a GET to the web page with the token and changes nothing", async () => {
    const applyToken = vi.fn(async () => typeTokenPayload);
    const token = typeToken("lot_ended_seller");
    const res = await app(applyToken).request(`/unsubscribe?t=${encodeURIComponent(token)}`);
    expect(res.status).toBe(303);
    const location = new URL(res.headers.get("location") ?? "");
    expect(location.origin).toBe("https://lax.bid");
    expect(location.pathname).toBe("/unsubscribe");
    expect(location.searchParams.get("t")).toBe(token);
    expect(applyToken).not.toHaveBeenCalled();
  });

  it("switches off on a POST with the token alone, and answers 200", async () => {
    const applyToken = vi.fn(async () => typeTokenPayload);
    const token = typeToken("lot_ended_seller");
    const res = await app(applyToken).request(
      `/unsubscribe?t=${encodeURIComponent(token)}&via=one_click`,
      {
        method: "POST",
        body: "List-Unsubscribe=One-Click",
        headers: { "content-type": "application/x-www-form-urlencoded" },
      },
    );
    expect(res.status).toBe(200);
    expect(applyToken).toHaveBeenCalledWith(token);
    expect(info).toHaveBeenCalledWith(
      expect.objectContaining({ event: "email_unsubscribed", via: "one_click", scope: "type" }),
      expect.any(String),
    );
  });

  it("answers 400 and changes nothing for an invalid token", async () => {
    const applyToken = vi.fn(async () => {
      throw new InvalidUnsubscribeLinkError();
    });
    const res = await app(applyToken).request("/unsubscribe?t=bad.token", { method: "POST" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: "Invalid unsubscribe token" });
  });

  it("does not call a store failure a bad link", async () => {
    const applyToken = vi.fn(async () => {
      throw new Error("db down");
    });
    const res = await app(applyToken).request("/unsubscribe?t=abc.def", { method: "POST" });
    expect(res.status).toBe(500);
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
