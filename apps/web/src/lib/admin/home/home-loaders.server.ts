import "server-only";

import { parseAdminSaleReadinessItems } from "@/lib/data/http/admin-sale-readiness.schema";
import { AdminSessionExpiredError } from "@/lib/data/http/admin-session-expired";
import { authedServerFetch } from "@/lib/data/http/authed-server-fetch";
import {
  HOME_ALL_DEPARTMENTS,
  type HomeMetricsDto,
  type HomeSummaryDto,
  type HomeTodayDto,
  adminHomeLiveCountResponseSchema,
  adminHomeSalesDepartmentCountSchema,
  homeMetricsSchema,
  homeSummarySchema,
  homeTodaySchema,
} from "@auction/validators";
import type { z } from "zod";
import {
  HOME_FORBIDDEN,
  HOME_UNAVAILABLE,
  type HomeLoad,
  homeReady,
  settleHomeLoad,
} from "./home-load";
import type { HomeSalesData } from "./home-sales-data";
import type { HomeUrlState } from "./home-url-state";

/** The longest a Home read waits, so a slow endpoint costs one block, not the page. */
const HOME_READ_TIMEOUT_MS = 8_000;

/**
 * One Home read: GET `path`, take `data` from the envelope and parse it. A 403 is `forbidden`;
 * a 401 means the session has ended and throws `AdminSessionExpiredError` for the page to send the
 * person to sign in (`redirectIfSessionExpired`); everything else that is not a good, readable answer is `unavailable`.
 */
async function readHome<T>(path: string, parse: (data: unknown) => T | null): Promise<HomeLoad<T>> {
  return settleHomeLoad(async () => {
    const res = await authedServerFetch(path, { timeoutMs: HOME_READ_TIMEOUT_MS });
    if (res.status === 401) throw new AdminSessionExpiredError();
    if (res.status === 403) return HOME_FORBIDDEN;
    if (!res.ok) return HOME_UNAVAILABLE;
    const body = (await res.json().catch(() => null)) as { data?: unknown } | null;
    const parsed = parse(body?.data);
    return parsed === null ? HOME_UNAVAILABLE : homeReady(parsed);
  });
}

const parseWith =
  <S extends z.ZodTypeAny>(schema: S) =>
  (data: unknown): z.infer<S> | null => {
    const result = schema.safeParse(data);
    return result.success ? result.data : null;
  };

/** The figures and chart series for the chosen period and department. */
export function loadHomeMetrics(
  state: Pick<HomeUrlState, "period" | "dept">,
): Promise<HomeLoad<HomeMetricsDto>> {
  const query = new URLSearchParams({ period: state.period, dept: state.dept });
  return readHome(`/admin/home/metrics?${query}`, parseWith(homeMetricsSchema));
}

/** The queues (Needs you) and Assigned to you. */
export function loadHomeSummary(): Promise<HomeLoad<HomeSummaryDto>> {
  return readHome("/admin/home/summary", parseWith(homeSummarySchema));
}

/** Today's timeline. */
export function loadHomeToday(): Promise<HomeLoad<HomeTodayDto>> {
  return readHome("/admin/home/today", parseWith(homeTodaySchema));
}

/**
 * Live and coming-up sales of a department ("all" for every one), with every department's count.
 * One bad row, or counts that cannot be read, fail the read: a filter with wrong numbers is worse
 * than none.
 */
export function loadHomeSales(
  limit: number,
  department: string = HOME_ALL_DEPARTMENTS,
): Promise<HomeLoad<HomeSalesData>> {
  const query = new URLSearchParams({ limit: String(limit), dept: department });
  return readHome(`/admin/home/sales?${query}`, (data): HomeSalesData | null => {
    const body = data as {
      items?: unknown;
      total?: unknown;
      live?: unknown;
      departments?: unknown;
    } | null;
    if (!body || !Array.isArray(body.items) || !Array.isArray(body.departments)) return null;
    if (typeof body.total !== "number" || typeof body.live !== "number") return null;
    const rows = parseAdminSaleReadinessItems(body.items);
    if (rows.length !== body.items.length) return null;
    const departments = adminHomeSalesDepartmentCountSchema.array().safeParse(body.departments);
    return departments.success
      ? { rows, total: body.total, live: body.live, departments: departments.data }
      : null;
  });
}

/**
 * How many listed sales are live, and nothing else: one grouped count on the API, no rows. The
 * live strip's skeleton waits for it so a house with nothing live never sees the strip flash.
 */
export function loadHomeLiveCount(): Promise<HomeLoad<number>> {
  return readHome("/admin/home/sales/live-count", (data) => {
    const parsed = adminHomeLiveCountResponseSchema.safeParse(data);
    return parsed.success ? parsed.data.live : null;
  });
}
