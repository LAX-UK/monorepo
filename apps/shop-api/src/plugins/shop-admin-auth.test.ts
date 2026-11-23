import { SHOP_API_ERROR_CODES } from "@auction/shop-contracts";
import type { FastifyRequest } from "fastify";
import { describe, expect, it, vi } from "vitest";
import { ShopApiError } from "../errors/shop-api-error.js";
import { requireRecentAuthentication } from "./shop-admin-auth.js";

describe("requireRecentAuthentication", () => {
  it("rejects missing auth_time", () => {
    const request = {
      shopAdminAuth: {
        subject: "sub-1",
        scopes: ["shop.admin"],
        role: "finance" as const,
        authTime: undefined,
      },
    } as unknown as FastifyRequest;
    expect(() => requireRecentAuthentication(request, 900)).toThrow(ShopApiError);
    try {
      requireRecentAuthentication(request, 900);
    } catch (err) {
      expect(err).toBeInstanceOf(ShopApiError);
      expect((err as ShopApiError).code).toBe(SHOP_API_ERROR_CODES.STEP_UP_REQUIRED);
    }
  });

  it("accepts recent auth_time", () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const request = {
      shopAdminAuth: {
        subject: "sub-1",
        scopes: ["shop.admin"],
        role: "finance" as const,
        authTime: nowSec - 60,
      },
    } as unknown as FastifyRequest;
    expect(() => requireRecentAuthentication(request, 900)).not.toThrow();
  });

  it("logs who was refused and on which route, without the sign-in time or token", () => {
    const warn = vi.fn();
    const request = {
      shopAdminAuth: {
        subject: "sub-1",
        scopes: ["shop.admin"],
        role: "finance" as const,
        authTime: Math.floor(Date.now() / 1000) - 3600,
      },
      routeOptions: { url: "/admin/v1/refunds" },
      headers: { authorization: "Bearer secret-token" },
      log: { warn },
    } as unknown as FastifyRequest;
    expect(() => requireRecentAuthentication(request, 900)).toThrow(ShopApiError);
    expect(warn).toHaveBeenCalledWith(
      { subject: "sub-1", route: "/admin/v1/refunds" },
      "shop_admin_step_up_refused",
    );
    expect(JSON.stringify(warn.mock.calls)).not.toContain("secret-token");
  });

  it("logs nothing when the sign-in is recent", () => {
    const warn = vi.fn();
    const request = {
      shopAdminAuth: {
        subject: "sub-1",
        scopes: ["shop.admin"],
        role: "finance" as const,
        authTime: Math.floor(Date.now() / 1000) - 60,
      },
      log: { warn },
    } as unknown as FastifyRequest;
    requireRecentAuthentication(request, 900);
    expect(warn).not.toHaveBeenCalled();
  });
});
