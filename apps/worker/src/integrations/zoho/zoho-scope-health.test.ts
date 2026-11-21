import type { Logger } from "pino";
import { Registry } from "prom-client";
import { describe, expect, it, vi } from "vitest";
import {
  ZohoScopeHealth,
  bindZohoScopeMetrics,
  classifyZohoAccessRefusal,
} from "./zoho-scope-health.js";

// Bodies as Zoho CRM v8 sends them.
const scopeMismatch = JSON.stringify({
  code: "OAUTH_SCOPE_MISMATCH",
  details: {},
  message: "invalid oauth scope to access this URL",
  status: "error",
});
const invalidToken = JSON.stringify({
  code: "INVALID_TOKEN",
  details: {},
  message: "invalid oauth token",
  status: "error",
});
const noPermission = JSON.stringify({
  code: "NO_PERMISSION",
  details: { permissions: ["Crm_Implied_View_Products"] },
  message: "permission denied",
  status: "error",
});

describe("classifyZohoAccessRefusal", () => {
  it("reads a scope mismatch on 401 or 403 as a missing scope", () => {
    expect(classifyZohoAccessRefusal(401, scopeMismatch)).toBe("scope_missing");
    expect(classifyZohoAccessRefusal(403, scopeMismatch)).toBe("scope_missing");
    expect(classifyZohoAccessRefusal(401, JSON.stringify({ code: "INVALID_OAUTHSCOPE" }))).toBe(
      "scope_missing",
    );
  });

  it("reads Zoho's NO_PERMISSION as a profile permission, not a scope", () => {
    expect(classifyZohoAccessRefusal(403, noPermission)).toBe("no_permission");
  });

  it("leaves an expired or invalid token to the normal refresh", () => {
    expect(classifyZohoAccessRefusal(401, invalidToken)).toBeNull();
    expect(classifyZohoAccessRefusal(401, "")).toBeNull();
    expect(classifyZohoAccessRefusal(401, "<html>not json</html>")).toBeNull();
    expect(classifyZohoAccessRefusal(403, "null")).toBeNull();
  });

  it("ignores every status other than 401 and 403", () => {
    expect(classifyZohoAccessRefusal(400, scopeMismatch)).toBeNull();
    expect(classifyZohoAccessRefusal(500, scopeMismatch)).toBeNull();
    expect(classifyZohoAccessRefusal(200, scopeMismatch)).toBeNull();
  });

  it("does not trust a code that is not a plain refusal code", () => {
    expect(classifyZohoAccessRefusal(401, JSON.stringify({ code: 42 }))).toBeNull();
    expect(
      classifyZohoAccessRefusal(401, JSON.stringify({ code: "OAUTH_SCOPE_MISMATCH token=abc" })),
    ).toBeNull();
  });
});

describe("ZohoScopeHealth", () => {
  const scope = "ZohoCRM.modules.attachments.READ";

  function health(start = 1_000_000) {
    let nowMs = start;
    const log = { warn: vi.fn(), info: vi.fn() };
    const monitor = new ZohoScopeHealth({
      log: log as unknown as Logger,
      now: () => nowMs,
      holdMs: 60_000,
    });
    const advance = (ms: number) => {
      nowMs += ms;
    };
    return { monitor, log, advance };
  }

  it("logs one structured warning naming the scope, never a token, and holds the scope", () => {
    const { monitor, log } = health();
    monitor.recordRefused(scope, "scope_missing", "artwork_images");

    expect(log.warn).toHaveBeenCalledTimes(1);
    const [fields, message] = log.warn.mock.calls[0] as [Record<string, unknown>, string];
    expect(fields).toEqual({
      alert: "zoho_scope_missing",
      scope,
      refusal: "scope_missing",
      caller: "artwork_images",
    });
    expect(message).toContain(scope);
    expect(JSON.stringify(log.warn.mock.calls)).not.toMatch(/oauthtoken|token-/i);
    expect(monitor.isHeld(scope)).toBe(true);
    expect(monitor.isHeld("ZohoCRM.modules.products.READ")).toBe(false);
  });

  it("releases the hold after the hold period so a later pass checks again", () => {
    const { monitor, advance } = health();
    monitor.recordRefused(scope, "scope_missing", "artwork_images");
    advance(59_999);
    expect(monitor.isHeld(scope)).toBe(true);
    advance(1);
    expect(monitor.isHeld(scope)).toBe(false);
    // Still reported as missing until a call succeeds.
    expect(monitor.missingScopes().map((m) => m.scope)).toEqual([scope]);
  });

  it("lists the missing scopes for readiness and clears one once Zoho accepts it", async () => {
    const { monitor, log } = health();
    const reg = new Registry();
    bindZohoScopeMetrics(reg);

    monitor.recordRefused(scope, "scope_missing", "artwork_images");
    expect(monitor.missingScopes()).toEqual([
      {
        scope,
        refusal: "scope_missing",
        caller: "artwork_images",
        since: new Date(1_000_000).toISOString(),
      },
    ]);
    expect(await reg.metrics()).toContain(
      `auction_worker_zoho_missing_scope{scope="${scope}",refusal="scope_missing"} 1`,
    );

    monitor.recordGranted(scope);
    expect(monitor.missingScopes()).toEqual([]);
    expect(monitor.isHeld(scope)).toBe(false);
    expect(log.info).toHaveBeenCalledWith(
      { scope, caller: "artwork_images" },
      "zoho_scope_granted",
    );
    expect(await reg.metrics()).toContain(
      `auction_worker_zoho_missing_scope{scope="${scope}",refusal="scope_missing"} 0`,
    );
  });

  it("does nothing when a scope that was never refused works", () => {
    const { monitor, log } = health();
    monitor.recordGranted(scope);
    expect(log.info).not.toHaveBeenCalled();
    expect(monitor.missingScopes()).toEqual([]);
  });
});
