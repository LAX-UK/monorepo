import { shopAdminSessionCookie } from "@/lib/session-cookie";
import type { ShopApiErrorCode } from "@auction/shop-contracts";
import { cookies } from "next/headers";
import { getShopAdminContainer } from "../container";
import { classifyAdminReadFailure } from "../domain/admin-read-failure";
import { encodeAdminResourcePath } from "../domain/admin-resource-path";

export type AdminFetchResult<T> =
  | { status: "ok"; data: T }
  | { status: "unauthorized" }
  | { status: "forbidden"; code?: ShopApiErrorCode | string }
  | { status: "not_found" }
  | { status: "failed" };

function readShopApiErrorCode(body: unknown): string | undefined {
  if (!body || typeof body !== "object") return undefined;
  const code = (body as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
}

async function forwardAdminGet(path: string): Promise<{ status: number; body: ArrayBuffer }> {
  const container = getShopAdminContainer();
  const cookieStore = await cookies();
  const sessionId = cookieStore.get(shopAdminSessionCookie(container.config))?.value ?? null;
  if (!sessionId) {
    return { status: 401, body: new ArrayBuffer(0) };
  }
  const bffPath = `/api/admin/${encodeAdminResourcePath(path.replace(/^\//, ""))}`;
  const result = await container.forwardAdminRequest({
    config: container.config,
    sessions: container.sessions,
    renewal: container.sessionRenewal,
    adminApi: container.adminApi,
    clock: container.clock,
    sessionId,
    bffPath,
    method: "GET",
    origin: null,
    csrfHeader: null,
    csrfCookie: null,
    body: undefined,
    forwardHeaders: { accept: "application/json" },
  });
  return { status: result.status, body: result.body };
}

export async function fetchAdminJson<T>(path: string): Promise<AdminFetchResult<T>> {
  try {
    const { status, body } = await forwardAdminGet(path);
    if (status === 401) return { status: "unauthorized" };
    if (status === 403) {
      const text = new TextDecoder().decode(body);
      let parsed: unknown;
      try {
        parsed = text.trim() ? JSON.parse(text) : undefined;
      } catch {
        parsed = undefined;
      }
      const code = readShopApiErrorCode(parsed);
      return code !== undefined ? { status: "forbidden", code } : { status: "forbidden" };
    }
    if (status === 404) return { status: "not_found" };
    if (status < 200 || status >= 300) return { status: "failed" };
    const text = new TextDecoder().decode(body);
    if (!text.trim()) return { status: "failed" };
    return { status: "ok", data: JSON.parse(text) as T };
  } catch (error) {
    const failure = classifyAdminReadFailure(error);
    if (failure.kind === "unauthorized") return { status: "unauthorized" };
    console.error("Admin read failed", { path, ...failure.log });
    return { status: "failed" };
  }
}

export type AdminSessionPayload = {
  subject: string;
  /** The primary role, for places with room for one. */
  role: string;
  /** Every role in force; capabilities are their union. */
  roles: string[];
  capabilities: string[];
  features: {
    payouts: boolean;
    thirdPartySales: boolean;
    originalSales: boolean;
    merchandise: boolean;
    /** Absent from an older shop-api, which records no gallery sales. */
    gallerySales?: boolean;
  };
};

export async function loadAdminSession(): Promise<AdminFetchResult<AdminSessionPayload>> {
  return fetchAdminJson<AdminSessionPayload>("session");
}
