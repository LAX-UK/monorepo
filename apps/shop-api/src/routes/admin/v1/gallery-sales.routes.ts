import {
  AdminGallerySaleResultSchema,
  type AdminPayGallerySaleBody,
  AdminPayGallerySaleBodySchema,
  type AdminRecordGallerySaleBody,
  AdminRecordGallerySaleBodySchema,
  ShopApiErrorBodySchema,
} from "@auction/shop-contracts";
import { Type } from "@sinclair/typebox";
import type { FastifyInstance } from "fastify";
import type { AdminRoutesDeps } from "../../../admin-route-deps.js";
import { requireIdempotencyKey } from "../../../plugins/require-idempotency-key.js";
import {
  requireShopAdminSubject,
  requireShopStaffCapability,
} from "../../../plugins/shop-admin-auth.js";

/** The errors a gallery sale answers with, as the third-party sale beside it does. */
const ERRORS = {
  400: ShopApiErrorBodySchema,
  403: ShopApiErrorBodySchema,
  404: ShopApiErrorBodySchema,
  409: ShopApiErrorBodySchema,
} as const;

const OrderParamsSchema = Type.Object({ orderId: Type.String({ format: "uuid" }) });

/**
 * LAX Admin › Record a sale made outside the shop › Sold by LAX in the gallery (design 2.3). A
 * gallery sale makes a shop order, so it takes `order.write`, the capability that changes orders.
 */
export async function registerAdminGallerySaleRoutes(app: FastifyInstance, deps: AdminRoutesDeps) {
  app.post(
    "/gallery-sales",
    {
      schema: {
        tags: ["shop-admin"],
        body: AdminRecordGallerySaleBodySchema,
        response: { 200: AdminGallerySaleResultSchema, ...ERRORS },
      },
    },
    async (request) => {
      requireShopStaffCapability(request, "order.write");
      const idempotencyKey = requireIdempotencyKey(request);
      const subject = requireShopAdminSubject(request);
      const body = request.body as AdminRecordGallerySaleBody;
      return deps.gallerySales.recordSale(
        { ...body, actorSubjectId: subject },
        { idempotencyKey, actorSubjectId: subject },
      );
    },
  );

  app.post(
    "/gallery-sales/:orderId/payment",
    {
      schema: {
        tags: ["shop-admin"],
        params: OrderParamsSchema,
        body: AdminPayGallerySaleBodySchema,
        response: { 200: AdminGallerySaleResultSchema, ...ERRORS },
      },
    },
    async (request) => {
      requireShopStaffCapability(request, "order.write");
      const idempotencyKey = requireIdempotencyKey(request);
      const subject = requireShopAdminSubject(request);
      const { orderId } = request.params as { orderId: string };
      const body = request.body as AdminPayGallerySaleBody;
      return deps.gallerySales.markPaidInFull(
        { orderId, ...body, actorSubjectId: subject },
        { idempotencyKey, actorSubjectId: subject },
      );
    },
  );

  app.post(
    "/gallery-sales/:orderId/cancel",
    {
      schema: {
        tags: ["shop-admin"],
        params: OrderParamsSchema,
        response: { 200: AdminGallerySaleResultSchema, ...ERRORS },
      },
    },
    async (request) => {
      requireShopStaffCapability(request, "order.write");
      const idempotencyKey = requireIdempotencyKey(request);
      const subject = requireShopAdminSubject(request);
      const { orderId } = request.params as { orderId: string };
      return deps.gallerySales.cancelReserved(
        { orderId, actorSubjectId: subject },
        { idempotencyKey, actorSubjectId: subject },
      );
    },
  );
}
