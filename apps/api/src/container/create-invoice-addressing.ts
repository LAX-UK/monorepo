import type { Database } from "@auction/db";
import { DrizzleInvoiceDetailsRepository } from "@auction/persistence/repositories";
import type { Env } from "../env.js";
import { createBaseLogger } from "../lib/logger.js";
import { InvoiceAddressingService } from "../services/invoice-addressing.js";
import type { ContainerRepositories } from "./create-repositories.js";

/**
 * The one bill-to resolver: the accounting writer and the payment-due email read the same
 * name, address and VAT number for a payment.
 */
export function createInvoiceAddressing(input: {
  env: Env;
  db: Database;
  repos: ContainerRepositories;
}): InvoiceAddressingService {
  const { env, db, repos } = input;
  return new InvoiceAddressingService(
    repos.paymentRepo,
    repos.legalEntityRepository,
    repos.addressRepo,
    new DrizzleInvoiceDetailsRepository(db),
    createBaseLogger(env).child({ component: "invoice_addressing" }),
  );
}
