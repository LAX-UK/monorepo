import type { Database } from "@auction/db";
import {
  DrizzleDirectBankRefundRepository,
  DrizzleUserRepository,
} from "@auction/persistence/repositories";
import type { Env } from "../env.js";
import { createBaseLogger } from "../lib/logger.js";
import { BankSourceSealer } from "../services/direct-bank-refund/bank-source-sealer.js";
import { DirectBankRefundService } from "../services/direct-bank-refund/direct-bank-refund.service.js";
import type { ContainerPlatformServices } from "./create-platform-services.js";

export type ContainerDirectBankRefundServices = DirectBankRefundService;

/** Bank refunds to the source account: request, approve by a second person, record (staff, finance). */
export function createDirectBankRefundServices(input: {
  db: Database;
  env: Env;
  platform: Pick<ContainerPlatformServices, "transactionRunner">;
}): ContainerDirectBankRefundServices {
  // Without its key the service still lists and approves nothing it cannot open: recording or
  // opening a sending account is refused, never stored or read in plain.
  const sealer = input.env.BANK_SOURCE_DEK_KEY
    ? BankSourceSealer.fromKey(input.env.BANK_SOURCE_DEK_KEY)
    : null;
  return new DirectBankRefundService({
    sealer,
    refunds: new DrizzleDirectBankRefundRepository(input.db),
    transactions: input.platform.transactionRunner,
    users: new DrizzleUserRepository(input.db),
    log: createBaseLogger(input.env),
  });
}
