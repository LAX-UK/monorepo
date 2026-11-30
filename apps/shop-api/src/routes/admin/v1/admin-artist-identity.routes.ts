import {
  type ArtistSeoWriteBody,
  ArtistSeoWriteBodySchema,
  ShopApiErrorBodySchema,
} from "@auction/shop-contracts";
import { Type } from "@sinclair/typebox";
import type { FastifyInstance } from "fastify";
import type { AdminRoutesDeps } from "../../../admin-route-deps.js";
import { requireIdempotencyKey } from "../../../plugins/require-idempotency-key.js";
import {
  requireRecentAuthentication,
  requireShopAdminSubject,
  requireShopStaffCapability,
} from "../../../plugins/shop-admin-auth.js";

const LinkBodySchema = Type.Object({
  email: Type.String({ format: "email" }),
});

const LinkResponseSchema = Type.Object({
  artistId: Type.String({ format: "uuid" }),
  identitySubjectId: Type.String(),
});

export async function registerAdminArtistIdentityRoutes(
  app: FastifyInstance,
  deps: AdminRoutesDeps,
) {
  app.post(
    "/artists/:artistId/identity-link",
    {
      schema: {
        tags: ["shop-admin"],
        params: Type.Object({ artistId: Type.String({ format: "uuid" }) }),
        body: LinkBodySchema,
        response: {
          200: LinkResponseSchema,
          401: ShopApiErrorBodySchema,
          403: ShopApiErrorBodySchema,
          404: ShopApiErrorBodySchema,
          409: ShopApiErrorBodySchema,
        },
      },
    },
    async (request) => {
      // The linked sign-in decides who can onboard Connect and so who receives the artist's
      // payouts. It is a payout decision, not a catalogue edit: it needs the payout capability and
      // a recent sign-in, like marking a payout paid.
      requireShopStaffCapability(request, "payout.mark_paid");
      requireRecentAuthentication(request, deps.stepUpMaxAuthAgeSeconds);
      const idempotencyKey = requireIdempotencyKey(request);
      const actorSubjectId = requireShopAdminSubject(request);
      const { artistId } = request.params as { artistId: string };
      const body = request.body as { email: string };
      return deps.linkArtistIdentity({
        artistId,
        email: body.email,
        actorSubjectId,
        idempotencyKey,
      });
    },
  );

  app.delete(
    "/artists/:artistId/identity-link",
    {
      schema: {
        tags: ["shop-admin"],
        params: Type.Object({ artistId: Type.String({ format: "uuid" }) }),
        response: {
          200: Type.Object({ artistId: Type.String({ format: "uuid" }) }),
          403: ShopApiErrorBodySchema,
          404: ShopApiErrorBodySchema,
        },
      },
    },
    async (request) => {
      // The linked sign-in decides who can onboard Connect and so who receives the artist's
      // payouts. It is a payout decision, not a catalogue edit: it needs the payout capability and
      // a recent sign-in, like marking a payout paid.
      requireShopStaffCapability(request, "payout.mark_paid");
      requireRecentAuthentication(request, deps.stepUpMaxAuthAgeSeconds);
      const idempotencyKey = requireIdempotencyKey(request);
      const actorSubjectId = requireShopAdminSubject(request);
      const { artistId } = request.params as { artistId: string };
      return deps.unlinkArtistIdentity({
        artistId,
        actorSubjectId,
        idempotencyKey,
      });
    },
  );

  app.put(
    "/artists/:artistId/seo",
    {
      schema: {
        tags: ["shop-admin"],
        params: Type.Object({ artistId: Type.String({ format: "uuid" }) }),
        body: ArtistSeoWriteBodySchema,
        response: {
          204: Type.Null(),
          403: ShopApiErrorBodySchema,
          404: ShopApiErrorBodySchema,
        },
      },
    },
    async (request, reply) => {
      requireShopStaffCapability(request, "catalogue.write");
      const { artistId } = request.params as { artistId: string };
      const body = request.body as ArtistSeoWriteBody;
      const updated = await deps.updateArtistSeo(artistId, body);
      if (!updated) {
        return reply.status(404).send({ code: "not_found", message: "Artist not found" });
      }
      return reply.status(204).send();
    },
  );
}
