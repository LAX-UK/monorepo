import { Sentry } from "@auction/observability";
import { SHOP_API_ERROR_CODES } from "@auction/shop-contracts";
import { ShopApiErrorBodySchema } from "@auction/shop-contracts";
import {
  AdminAccountingBookTodaySchema,
  AdminAccountingBooksStatusSchema,
  AdminAccountingDocumentParamsSchema,
  AdminAccountingQuerySchema,
  AdminAccountingRefusalSchema,
} from "@auction/shop-contracts/admin-accounting";
import type { AdminAccountingQuery } from "@auction/shop-contracts/admin-accounting";
import type { AccountingReleaseRefusal, AccountingTryAgainRefusal } from "@auction/types";
import type { FastifyInstance } from "fastify";
import type { AdminRoutesDeps } from "../../../admin-route-deps.js";
import { LAX_ADMIN_LEGAL_ENTITY } from "../../../application/accounting/lax-admin-accounting.js";
import { ShopApiError } from "../../../errors/shop-api-error.js";
import {
  requireRecentAuthentication,
  requireShopAdminSubject,
  requireShopStaffCapability,
  staffCan,
} from "../../../plugins/shop-admin-auth.js";

const SCHEMA = { tags: ["shop-admin"] };
const ERRORS = { 400: ShopApiErrorBodySchema, 403: ShopApiErrorBodySchema };
/** The same refusals, and the same statuses, as the Bid API's Accounting routes. */
const TRY_AGAIN_STATUS: Readonly<Record<AccountingTryAgainRefusal, 404 | 409 | 422>> = {
  not_found: 404,
  not_allowed: 409,
  unreadable: 422,
};
const RELEASE_STATUS: Readonly<Record<AccountingReleaseRefusal, 404 | 409 | 422>> = {
  not_found: 404,
  not_allowed: 409,
  unresolved: 409,
  unreadable: 422,
};
const ACT_ERRORS = {
  ...ERRORS,
  404: AdminAccountingRefusalSchema,
  409: AdminAccountingRefusalSchema,
  422: AdminAccountingRefusalSchema,
};

/** A LAX reference as `laxReference` builds it, as the Bid API's search checks it. */
const REFERENCE = /^LAX-[A-Za-z0-9-]+$/;

/** The reference to search for, trimmed; null when none was given. Refuses what is not one. */
export function referenceOf(raw: string | undefined): string | null {
  const reference = raw?.trim() ?? "";
  if (reference === "") return null;
  if (reference.length < 5 || reference.length > 128 || !REFERENCE.test(reference)) {
    throw new ShopApiError(
      SHOP_API_ERROR_CODES.VALIDATION,
      "Enter a lax reference, e.g. LAX-SHOP-INV-….",
      400,
    );
  }
  return reference;
}

/** Tags what the request does with the company it concerns, so Sentry rules can route on it. */
export function tagLegalEntity(): void {
  Sentry.getIsolationScope().setTag("legal_entity", LAX_ADMIN_LEGAL_ENTITY);
}

type AccountingDeps = Pick<
  AdminRoutesDeps,
  "accountingQueue" | "accountingBooksStatus" | "stepUpMaxAuthAgeSeconds"
>;

/**
 * Finance › Accounting for LAX Admin: the documents London Art Exchange Ltd sends to Zoho Books.
 *
 * - Reading the list, its counts and the Books connection: `accounting.read`.
 * - Trying a refused document again, booking it on today's date and releasing a parked one:
 *   `accounting.write` and a recent sign-in (`SHOP_ADMIN_STEP_UP_PATHS` lists each). None needs an
 *   `Idempotency-Key`: the
 *   service answers a document that is already queued as such and changes nothing, so a retry is
 *   safe by construction.
 *
 * The queue service is built on the `lax_admin` surface, so the company is fixed there: a
 * document of another company answers 404, not 403. Every response is `no-store` (it names
 * accounts) and carries the `legal_entity` Sentry tag.
 */
export async function registerAdminAccountingRoutes(
  parent: FastifyInstance,
  deps: AccountingDeps,
): Promise<void> {
  await parent.register(async (app) => {
    app.addHook("onRequest", async () => tagLegalEntity());
    app.addHook("onSend", async (_request, reply, payload) => {
      reply.header("cache-control", "no-store");
      return payload;
    });

    app.get(
      "/finance/accounting",
      {
        schema: {
          ...SCHEMA,
          querystring: AdminAccountingQuerySchema,
          response: { ...ERRORS },
        },
      },
      async (request) => {
        const auth = requireShopStaffCapability(request, "accounting.read");
        const query = request.query as AdminAccountingQuery;
        const page = await deps.accountingQueue.list({
          tab: query.tab ?? "needs_person",
          reference: referenceOf(query.reference),
          limit: query.limit ?? 50,
          offset: query.offset ?? 0,
          canAct: staffCan(auth, "accounting.write"),
        });
        return page;
      },
    );

    app.get(
      "/finance/accounting/books/status",
      {
        schema: {
          ...SCHEMA,
          response: { 200: AdminAccountingBooksStatusSchema, ...ERRORS },
        },
      },
      async (request) => {
        requireShopStaffCapability(request, "accounting.read");
        return deps.accountingBooksStatus.read();
      },
    );

    app.post(
      "/finance/accounting/:documentId/try-again",
      {
        schema: {
          ...SCHEMA,
          params: AdminAccountingDocumentParamsSchema,
          response: { ...ACT_ERRORS },
        },
      },
      async (request, reply) => {
        requireShopStaffCapability(request, "accounting.write");
        requireRecentAuthentication(request, deps.stepUpMaxAuthAgeSeconds);
        const { documentId } = request.params as { documentId: string };
        const answer = await deps.accountingQueue.tryAgain({
          documentId,
          actorUserId: requireShopAdminSubject(request),
        });
        if (!answer.ok) {
          return reply
            .code(TRY_AGAIN_STATUS[answer.refusal])
            .send({ error: answer.message, code: answer.refusal });
        }
        return answer.value;
      },
    );

    app.post(
      "/finance/accounting/:documentId/book-today",
      {
        schema: {
          ...SCHEMA,
          params: AdminAccountingDocumentParamsSchema,
          body: AdminAccountingBookTodaySchema,
          response: { ...ACT_ERRORS },
        },
      },
      async (request, reply) => {
        requireShopStaffCapability(request, "accounting.write");
        requireRecentAuthentication(request, deps.stepUpMaxAuthAgeSeconds);
        const { documentId } = request.params as { documentId: string };
        const { date } = request.body as { date: string };
        const answer = await deps.accountingQueue.bookToday({
          documentId,
          actorUserId: requireShopAdminSubject(request),
          date,
        });
        if (!answer.ok) {
          return reply
            .code(TRY_AGAIN_STATUS[answer.refusal])
            .send({ error: answer.message, code: answer.refusal });
        }
        return answer.value;
      },
    );

    app.post(
      "/finance/accounting/:documentId/release",
      {
        schema: {
          ...SCHEMA,
          params: AdminAccountingDocumentParamsSchema,
          response: { ...ACT_ERRORS },
        },
      },
      async (request, reply) => {
        requireShopStaffCapability(request, "accounting.write");
        requireRecentAuthentication(request, deps.stepUpMaxAuthAgeSeconds);
        const { documentId } = request.params as { documentId: string };
        const answer = await deps.accountingQueue.release({
          documentId,
          actorUserId: requireShopAdminSubject(request),
        });
        if (!answer.ok) {
          return reply
            .code(RELEASE_STATUS[answer.refusal])
            .send({ error: answer.message, code: answer.refusal });
        }
        return answer.value;
      },
    );
  });
}
