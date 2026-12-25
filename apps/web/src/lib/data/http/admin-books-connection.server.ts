import "server-only";

import type { BooksStatusDto } from "@/lib/admin/finance/books-connection.vm";
import { isStaffStepUpResponse } from "@/lib/auth/step-up/staff-step-up.server";
import { authedServerFetch } from "@/lib/data/http/authed-server-fetch";
import { readData, readDataEnvelope, readJsonBody } from "@/lib/data/http/envelope";
import { z } from "zod";

const BASE = "/admin/finance/integrations/books";

const connectionSchema = z.object({
  organizationId: z.string(),
  organizationName: z.string().nullable(),
  legalEntity: z.enum(["london_auction_xchange", "london_art_exchange"]).nullable(),
  connectedBy: z.object({ id: z.string(), name: z.string() }).nullable(),
  connectedAt: z.string().nullable(),
  lastRefreshedAt: z.string().nullable(),
  status: z.enum(["healthy", "needs_reauth"]),
  lastRefreshErrorCode: z.string().nullable(),
  orphan: z.boolean(),
});
const statusSchema: z.ZodType<BooksStatusDto> = z.object({
  configured: z.boolean(),
  entities: z.array(
    z.object({
      legalEntity: z.enum(["london_auction_xchange", "london_art_exchange"]),
      legalName: z.string(),
    }),
  ),
  connections: z.array(connectionSchema),
});
const consentUrlSchema = z.object({ url: z.string().url() });

/** The Books connection of the company this staff app serves. A 403 rejects with `forbidden`. */
export async function getBooksConnectionStatus(): Promise<BooksStatusDto> {
  const res = await authedServerFetch(`${BASE}/status`);
  return readData(res, statusSchema, {
    context: `GET ${BASE}/status`,
    notOkMessage: (status) =>
      status === 403 ? "forbidden" : `Books status unavailable: ${status}`,
  });
}

/**
 * Both companies' connections and the ones that belong to none (Finance › Zoho Books). A 403 rejects with the message `forbidden`.
 */
export async function getBooksManagementStatus(): Promise<BooksStatusDto> {
  const res = await authedServerFetch(`${BASE}/connections`);
  return readData(res, statusSchema, {
    context: `GET ${BASE}/connections`,
    notOkMessage: (status) =>
      status === 403 ? "forbidden" : `Books connections unavailable: ${status}`,
  });
}

export type BooksConsentUrlResult =
  | { kind: "url"; url: string }
  | { kind: "step_up_required" }
  | { kind: "rejected"; protectedOrganisation: boolean }
  | { kind: "unavailable" };

export async function getBooksConsentUrl(input: {
  organizationId: string;
  entity: string;
}): Promise<BooksConsentUrlResult> {
  const qs = new URLSearchParams({ organizationId: input.organizationId, entity: input.entity });
  const res = await authedServerFetch(`${BASE}/oauth/consent-url?${qs.toString()}`);
  if (await isStaffStepUpResponse(res)) return { kind: "step_up_required" };
  if (res.status === 400) {
    const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
    return { kind: "rejected", protectedOrganisation: body?.error === "protected_organization" };
  }
  if (!res.ok) return { kind: "unavailable" };
  const parsed = readDataEnvelope(
    await readJsonBody(res),
    consentUrlSchema,
    `GET ${BASE}/oauth/consent-url`,
  );
  return { kind: "url", url: parsed.url };
}
