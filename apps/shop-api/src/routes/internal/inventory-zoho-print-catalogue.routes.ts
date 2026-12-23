import {
  INVENTORY_INTERNAL_PREFIX,
  PRINT_CATALOGUE_APPLY_SUBROUTE,
  PRINT_CATALOGUE_MASTER_IS_LAX,
  PRINT_CATALOGUE_MASTER_SUBROUTE,
  type PrintCatalogueMasterAnswer,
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
 *
 * One owner per field: while LAX Shop masters the print catalogue (`PRINT_CATALOGUE_MASTER=lax`)
 * Shop Admin edits these fields, so a live `zoho_master` apply is refused (409
 * `print_catalogue_master_is_lax`) and the worker leaves the record unapplied (`apply_failed`, the
 * next pass retries it). A dry run writes nothing and the revert's copy-back
 * (`reverted_from_zoho_master`) is how LAX takes the fields back, so both stay allowed.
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
      if (
        deps.printCatalogueMaster === "lax" &&
        parsed.data.reason === "zoho_master" &&
        parsed.data.dryRun !== true
      ) {
        return reply.status(409).send({
          error: PRINT_CATALOGUE_MASTER_IS_LAX,
          message:
            "LAX Shop still masters the print catalogue (PRINT_CATALOGUE_MASTER=lax), so it does not take Zoho's values.",
        });
      }
      return reply.send(await deps.printCatalogue.apply(parsed.data));
    },
  );

  // Read only: which side masters the print catalogue here, for the cut-over preflight.
  app.get(
    `${INVENTORY_INTERNAL_PREFIX}${PRINT_CATALOGUE_MASTER_SUBROUTE}`,
    async (request, reply) => {
      const status = inventoryMachineStatus(request, deps.machine);
      if (status === 503) {
        return reply.status(503).send({
          error: "not_configured",
          message: "Applying Zoho's print catalogue to LAX Shop is not set up.",
        });
      }
      if (status === 401) return reply.status(401).send({ error: "unauthorized" });
      reply.header("cache-control", "no-store");
      const answer: PrintCatalogueMasterAnswer = {
        printCatalogueMaster: deps.printCatalogueMaster,
      };
      return reply.send(answer);
    },
  );
}
