import type { Database } from "@auction/db";
import {
  DrizzleDirectBankRefundRepository,
  DrizzleUserRepository,
} from "@auction/persistence/repositories";
import type { Env } from "../env.js";
import { createBaseLogger } from "../lib/logger.js";
import { DirectBankRefundService } from "../services/direct-bank-refund/direct-bank-refund.service.js";
import type { ContainerPlatformServices } from "./create-platform-services.js";

export type ContainerDirectBankRefundServices = DirectBankRefundService;

/** Bank refunds to the source account: request, approve by a second person, record (staff, finance). */
export function createDirectBankRefundServices(input: {
  db: Database;
  env: Env;
  platform: Pick<ContainerPlatformServices, "transactionRunner">;
}): ContainerDirectBankRefundServices {
  return new DirectBankRefundService({
    refunds: new DrizzleDirectBankRefundRepository(input.db),
    transactions: input.platform.transactionRunner,
    users: new DrizzleUserRepository(input.db),
    log: createBaseLogger(input.env),
  });
}
