import {
  INVENTORY_INTERNAL_PREFIX,
  PRINT_CATALOGUE_APPLY_SUBROUTE,
  printCatalogueApplyRequestSchema,
} from "@auction/artwork-register-contracts";
import type { FastifyInstance } from "fastify";
import type { InventoryRouteDeps } from "../../inventory-route-deps.js";
import { inventoryMachineStatus } from "./machine-client-auth.js";

/**
 * The worker's live inbound print sync applies a Zoho `Print_Products` run to its LAX Shop prints
 * listing (design zoho-catalogue-master 2.2, PR 3b), and the revert after the flip copies Zoho's
 * values back the same way. Machine-authenticated with the inventory credential. LAX Shop's rules
 * decide; a refusal is an answer (200, `refused`), which the worker turns into a hold.
 */
export async function registerInventoryZohoPrintCatalogueRoutes(
  app: FastifyInstance,
  deps: InventoryRouteDeps,
): Promise<void> {
  app.post(
    `${INVENTORY_INTERNAL_PREFIX}${PRINT_CATALOGUE_APPLY_SUBROUTE}`,
    async (request, reply) => {
      const status = inventoryMachineStatus(request, deps.machine);
      if (status === 503) {
        return reply.status(503).send({
          error: "not_configured",
          message: "Applying Zoho's print catalogue to LAX Shop is not set up.",
        });
      }
      if (status === 401) return reply.status(401).send({ error: "unauthorized" });

      const parsed = printCatalogueApplyRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply
          .status(400)
          .send({ error: "invalid_request", message: "The request was not understood." });
      }
      reply.header("cache-control", "no-store");
      return reply.send(await deps.printCatalogue.apply(parsed.data));
    },
  );
}
