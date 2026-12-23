import type { Database } from "@auction/db";
import type { VatPolicy } from "@auction/shop-domain";
import type {
  CancelGallerySaleCommand,
  PayGallerySaleCommand,
  RecordGallerySaleCommand,
} from "../../application/ports/gallery-sale.writer.js";
import type { ShopUnitOfWorkFactory } from "../../application/ports/shop-unit-of-work.js";
import { idempotentAdminCommand } from "../idempotent-admin-command.js";
import type { ShopDomainEventPublisherMode } from "../shop-domain-event-publisher.js";
import { createDrizzleGallerySaleWriter } from "./drizzle-gallery-sale.writer.js";

/**
 * The gallery sale commands LAX Admin's routes call: each one runs the writer in one shop
 * transaction behind the admin idempotency key, so the artwork's advisory lock, the `FOR UPDATE`
 * pick of the print and the paid transition hold until commit, and two staff selling the last
 * print get one sale and one 409.
 */
export function createGallerySaleCommands(deps: {
  uow: ShopUnitOfWorkFactory;
  domainEventMode: ShopDomainEventPublisherMode;
  vatPolicy: VatPolicy | null;
}) {
  const writer = (tx: Database) =>
    createDrizzleGallerySaleWriter(tx, {
      domainEventMode: deps.domainEventMode,
      vatPolicy: deps.vatPolicy,
    });
  return {
    recordSale: idempotentAdminCommand(
      { uow: deps.uow },
      {
        commandType: "gallery_sale.record",
        run: (tx, command: RecordGallerySaleCommand) => writer(tx).recordSale(command),
      },
    ),
    markPaidInFull: idempotentAdminCommand(
      { uow: deps.uow },
      {
        commandType: "gallery_sale.pay",
        run: (tx, command: PayGallerySaleCommand) => writer(tx).markPaidInFull(command),
      },
    ),
    cancelReserved: idempotentAdminCommand(
      { uow: deps.uow },
      {
        commandType: "gallery_sale.cancel",
        run: (tx, command: CancelGallerySaleCommand) => writer(tx).cancelReserved(command),
      },
    ),
  };
}
