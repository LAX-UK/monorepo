import { describe, expect, it, vi } from "vitest";
import type { Container } from "../container.js";
import type { IAuthenticator } from "../services/interfaces/authenticator.js";
import { createMarketingRoutes } from "./marketing.js";

const snapshot = {
  version: 1,
  lastTouch: {
    capturedAt: "2026-01-01T00:00:00.000Z",
    landingPath: "/campaign",
    utmSource: "newsletter",
  },
};

function setup(input?: {
  authenticated?: boolean;
  enabled?: boolean;
  linkedProvider?: boolean;
  oauthSource?: "apple" | "credential" | "google";
}) {
  const attributionStore = { put: vi.fn(), get: vi.fn(), delete: vi.fn() };
  const marketingEventService = { emit: vi.fn(), stage: vi.fn(), enqueue: vi.fn() };
  const authOAuthAccountReader = {
    hasLinkedProvider: vi.fn().mockResolvedValue(input?.linkedProvider !== false),
  };
  const oauthAttributionStore = {
    markNewUser: vi.fn(),
    completeNewUserAccount: vi.fn(),
    resolveOutcome: vi
      .fn()
      .mockResolvedValue(input?.oauthSource === "credential" ? "login" : "signup"),
  };
  const marketingConsentRecorder = { record: vi.fn(), revokeAllFor: vi.fn().mockResolvedValue(1) };
  const container = {
    marketingConsentRecorder,
    env: {
      NODE_ENV: "production",
      SGTM_ENDPOINT_URL: "https://gtm.example",
      GA4_MEASUREMENT_ID: "G-TEST",
      META_PIXEL_ID: "pixel",
      META_CAPI_ACCESS_TOKEN: "token",
      MARKETING_ATTRIBUTION_ENABLED: input?.enabled === false ? "false" : "true",
    },
    attributionStore,
    authOAuthAccountReader,
    marketingEventService,
    oauthAttributionStore,
    clickIdStore: { put: vi.fn(), get: vi.fn() },
    userSuspensionChecker: { isSuspended: vi.fn().mockResolvedValue(false) },
  } as unknown as Container;
  const authenticator: IAuthenticator = {
    getSessionUser: vi
      .fn()
      .mockResolvedValue(
        input?.authenticated === false
          ? null
          : { id: "user-1", role: "client", scopes: ["bid.write"] },
      ),
  };
  return {
    routes: createMarketingRoutes(container, authenticator),
    attributionStore,
    marketingConsentRecorder,
    marketingEventService,
    oauthAttributionStore,
  };
}

describe("marketing attribution routes", () => {
  it("requires authentication", async () => {
    const { routes } = setup({ authenticated: false });
    const response = await routes.request("/attribution", {
      method: "PUT",
      headers: { "Content-Type": "application/json", "x-lax-consent-marketing": "1" },
      body: JSON.stringify({ snapshot }),
    });
    expect(response.status).toBe(401);
  });

  it("persists only with consent and an enabled flag", async () => {
    const { routes, attributionStore } = setup();
    const denied = await routes.request("/attribution", {
      method: "PUT",
      headers: { "Content-Type": "application/json", "x-lax-consent-marketing": "0" },
      body: JSON.stringify({ snapshot }),
    });
    expect(denied.status).toBe(204);
    expect(attributionStore.put).not.toHaveBeenCalled();

    const accepted = await routes.request("/attribution", {
      method: "PUT",
      headers: { "Content-Type": "application/json", "x-lax-consent-marketing": "1" },
      body: JSON.stringify({ snapshot }),
    });
    expect(accepted.status).toBe(204);
    expect(attributionStore.put).toHaveBeenCalledWith("user-1", snapshot);
  });

  it("allows deletion without marketing consent", async () => {
    const { routes, attributionStore } = setup();
    const response = await routes.request("/attribution", { method: "DELETE" });
    expect(response.status).toBe(204);
    expect(attributionStore.delete).toHaveBeenCalledWith("user-1");
  });

  it("revokes the signed-in person's open consent records on DELETE /consent-records", async () => {
    const { routes, marketingConsentRecorder } = setup();
    const first = await routes.request("/consent-records", { method: "DELETE" });
    const second = await routes.request("/consent-records", { method: "DELETE" });
    expect(first.status).toBe(204);
    expect(second.status).toBe(204);
    expect(marketingConsentRecorder.revokeAllFor).toHaveBeenCalledTimes(2);
    expect(marketingConsentRecorder.revokeAllFor).toHaveBeenCalledWith(
      "user-1",
      "withdrawn",
      expect.any(Date),
    );
  });

  it("revokes only records chosen before the cookie's chosenAt, from the query or the body", async () => {
    const { routes, marketingConsentRecorder } = setup();
    const chosenAt = "2026-12-10T09:00:00.000Z";
    const viaQuery = await routes.request(`/consent-records?chosenAt=${chosenAt}`, {
      method: "DELETE",
    });
    const viaBody = await routes.request("/consent-records", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chosenAt }),
    });
    expect(viaQuery.status).toBe(204);
    expect(viaBody.status).toBe(204);
    expect(marketingConsentRecorder.revokeAllFor).toHaveBeenNthCalledWith(
      1,
      "user-1",
      "withdrawn",
      new Date(chosenAt),
    );
    expect(marketingConsentRecorder.revokeAllFor).toHaveBeenNthCalledWith(
      2,
      "user-1",
      "withdrawn",
      new Date(chosenAt),
    );
  });

  it("rejects an invalid or far-future chosenAt on DELETE /consent-records", async () => {
    const { routes, marketingConsentRecorder } = setup();
    const future = new Date(Date.now() + 10 * 60_000).toISOString();
    for (const value of ["yesterday", future]) {
      const response = await routes.request(
        `/consent-records?chosenAt=${encodeURIComponent(value)}`,
        { method: "DELETE" },
      );
      expect(response.status).toBe(400);
    }
    const nearFuture = new Date(Date.now() + 60_000).toISOString();
    const ok = await routes.request(`/consent-records?chosenAt=${nearFuture}`, {
      method: "DELETE",
    });
    expect(ok.status).toBe(204);
    expect(marketingConsentRecorder.revokeAllFor).toHaveBeenCalledTimes(1);
  });

  it("lets a revoke failure surface so the web retries", async () => {
    const { routes, marketingConsentRecorder } = setup();
    marketingConsentRecorder.revokeAllFor.mockRejectedValueOnce(new Error("db down"));
    const response = await routes.request("/consent-records", { method: "DELETE" });
    expect(response.status).toBeGreaterThanOrEqual(500);
  });

  it("answers DELETE /consent-records only for a signed-in person", async () => {
    const { routes, marketingConsentRecorder } = setup({ authenticated: false });
    const response = await routes.request("/consent-records", { method: "DELETE" });
    expect(response.status).toBe(401);
    expect(marketingConsentRecorder.revokeAllFor).not.toHaveBeenCalled();
  });

  it("emits an idempotent Lead only for a verified, recent OAuth signup", async () => {
    const { routes, marketingEventService } = setup({ oauthSource: "google" });
    const response = await routes.request("/oauth-outcome", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-lax-consent-marketing": "1",
        "x-lax-consent-analytics": "1",
      },
      body: JSON.stringify({ provider: "google" }),
    });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      data: { event: "signup", method: "google" },
    });
    expect(marketingEventService.emit).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Lead",
        eventId: "oauth-lead:user-1",
        customData: { method: "oauth" },
      }),
    );
  });

  it("classifies existing OAuth users as login without emitting Lead", async () => {
    const { routes, marketingEventService } = setup({ oauthSource: "credential" });
    const response = await routes.request("/oauth-outcome", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-lax-consent-marketing": "1",
        "x-lax-consent-analytics": "1",
      },
      body: JSON.stringify({ provider: "google" }),
    });
    await expect(response.json()).resolves.toEqual({
      data: { event: "login", method: "google" },
    });
    expect(marketingEventService.emit).not.toHaveBeenCalled();
  });

  it("does not emit a signup Lead without both consents", async () => {
    const { routes, marketingEventService } = setup({ oauthSource: "google" });
    const response = await routes.request("/oauth-outcome", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-lax-consent-marketing": "1",
        "x-lax-consent-analytics": "0",
      },
      body: JSON.stringify({ provider: "google" }),
    });
    expect(response.status).toBe(200);
    expect(marketingEventService.emit).not.toHaveBeenCalled();
  });

  it("rejects a provider that is not linked to the authenticated user", async () => {
    const { routes } = setup({ linkedProvider: false });
    const response = await routes.request("/oauth-outcome", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider: "google" }),
    });
    expect(response.status).toBe(403);
  });

  it("suppresses replayed OAuth outcome events", async () => {
    const { routes, marketingEventService, oauthAttributionStore } = setup();
    oauthAttributionStore.resolveOutcome.mockResolvedValue("ignored");
    const response = await routes.request("/oauth-outcome", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-lax-consent-marketing": "1",
        "x-lax-consent-analytics": "1",
      },
      body: JSON.stringify({ provider: "google" }),
    });
    await expect(response.json()).resolves.toEqual({
      data: { event: "ignored", method: "google" },
    });
    expect(marketingEventService.emit).not.toHaveBeenCalled();
  });
});
