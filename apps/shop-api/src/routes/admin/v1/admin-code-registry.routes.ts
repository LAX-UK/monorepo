import {
  type AdminCodeRegistryArtistBody,
  AdminCodeRegistryArtistBodySchema,
  type AdminCodeRegistryCollectionBody,
  AdminCodeRegistryCollectionBodySchema,
  AdminCodeRegistryErrorSchema,
  type AdminCodeRegistryMakerBody,
  AdminCodeRegistryMakerBodySchema,
  AdminCodeRegistrySchema,
  AdminCodeRegistryWriteResultSchema,
  ShopApiErrorBodySchema,
} from "@auction/shop-contracts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { AdminRoutesDeps } from "../../../admin-route-deps.js";
import { requireIdempotencyKey } from "../../../plugins/require-idempotency-key.js";
import {
  requireRecentAuthentication,
  requireShopAdminSubject,
  requireShopStaffCapability,
} from "../../../plugins/shop-admin-auth.js";

const tags = ["shop-admin"];
/** A code and an 80-character name, at up to four bytes a character. */
const BODY_LIMIT = 2_048;

const WRITE_ERRORS = {
  400: AdminCodeRegistryErrorSchema,
  403: ShopApiErrorBodySchema,
  409: AdminCodeRegistryErrorSchema,
} as const;

/**
 * LAX's code registries in LAX Admin (design zoho-catalogue-master 10.2).
 *
 * - Reading: `artwork_register.read`, with From Zoho.
 * - Adding an artist, collection or maker code: `artwork_code_registry.manage`, Administrator
 *   only, with a recent sign-in (`SHOP_ADMIN_STEP_UP_PATHS` lists `/admin/v1/artwork-code-registry`).
 *
 * There is no rename, move or remove: entries are append-only, because stock codes are, or may be,
 * issued under them. Every write takes an `Idempotency-Key` and writes its audit row with it.
 */
export async function registerAdminCodeRegistryRoutes(
  app: FastifyInstance,
  deps: Pick<AdminRoutesDeps, "codeRegistry" | "stepUpMaxAuthAgeSeconds">,
) {
  /** Who is adding, and the key that makes a retry safe. Called after the checks below. */
  const actorOf = (request: FastifyRequest) => ({
    actorSubjectId: requireShopAdminSubject(request),
    idempotencyKey: requireIdempotencyKey(request),
  });

  app.get(
    "/artwork-code-registry",
    { schema: { tags, response: { 200: AdminCodeRegistrySchema, 403: ShopApiErrorBodySchema } } },
    async (request) => {
      requireShopStaffCapability(request, "artwork_register.read");
      return deps.codeRegistry.read();
    },
  );

  app.post(
    "/artwork-code-registry/artists",
    {
      bodyLimit: BODY_LIMIT,
      schema: {
        tags,
        body: AdminCodeRegistryArtistBodySchema,
        response: { 200: AdminCodeRegistryWriteResultSchema, ...WRITE_ERRORS },
      },
    },
    async (request) => {
      requireShopStaffCapability(request, "artwork_code_registry.manage");
      requireRecentAuthentication(request, deps.stepUpMaxAuthAgeSeconds);
      const actor = actorOf(request);
      const body = request.body as AdminCodeRegistryArtistBody;
      return deps.codeRegistry.addArtist({ ...actor, ...body });
    },
  );

  app.post(
    "/artwork-code-registry/collections",
    {
      bodyLimit: BODY_LIMIT,
      schema: {
        tags,
        body: AdminCodeRegistryCollectionBodySchema,
        response: { 200: AdminCodeRegistryWriteResultSchema, ...WRITE_ERRORS },
      },
    },
    async (request) => {
      requireShopStaffCapability(request, "artwork_code_registry.manage");
      requireRecentAuthentication(request, deps.stepUpMaxAuthAgeSeconds);
      const actor = actorOf(request);
      const body = request.body as AdminCodeRegistryCollectionBody;
      return deps.codeRegistry.addCollection({ ...actor, ...body });
    },
  );

  app.post(
    "/artwork-code-registry/makers",
    {
      bodyLimit: BODY_LIMIT,
      schema: {
        tags,
        body: AdminCodeRegistryMakerBodySchema,
        response: { 200: AdminCodeRegistryWriteResultSchema, ...WRITE_ERRORS },
      },
    },
    async (request) => {
      requireShopStaffCapability(request, "artwork_code_registry.manage");
      requireRecentAuthentication(request, deps.stepUpMaxAuthAgeSeconds);
      const actor = actorOf(request);
      const body = request.body as AdminCodeRegistryMakerBody;
      return deps.codeRegistry.addMaker({ ...actor, ...body });
    },
  );
}
