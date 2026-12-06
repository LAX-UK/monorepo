import type { IEmailService } from "@auction/email";
import type {
  INotificationWriteRepository,
  ITransactionRunner,
} from "@auction/persistence/interfaces";
import type pino from "pino";
import { createIntervalLoop } from "../lib/interval-loop.js";
import type { ProjectorRunContext } from "./lib/projector.types.js";
import { createDefaultProjectorRegistry } from "./projector-registry.js";

const TICK_INTERVAL_MS = 1500;

export function createProjectorRunner(options: {
  transactionRunner: ITransactionRunner;
  notificationWriteRepo: INotificationWriteRepository;
  log: pino.Logger;
  heartbeat: () => Promise<void>;
  buildContext: () => ProjectorRunContext;
  /** transactional email outbox for impersonation notices. */
  emailService?: IEmailService;
  /**
   * Copies Identity's outbox into the domain event log. It runs on its own timer, because it can
   * wait for an open writer and must never hold up the projectors.
   */
  relayIdentityOutbox?: () => Promise<void>;
}) {
  const registry = createDefaultProjectorRegistry();

  const projectorLoop = createIntervalLoop({
    name: "projector tick",
    intervalMs: TICK_INTERVAL_MS,
    log: options.log,
    async step() {
      const ctx = options.buildContext();
      await registry.runAll(ctx);
      await options.heartbeat();
    },
  });

  const relay = options.relayIdentityOutbox;
  const relayLoop = relay
    ? createIntervalLoop({
        name: "identity outbox relay",
        intervalMs: TICK_INTERVAL_MS,
        log: options.log,
        step: relay,
      })
    : null;

  return {
    start() {
      relayLoop?.start();
      projectorLoop.start();
    },
    async stop() {
      await Promise.all([relayLoop?.stop(), projectorLoop.stop()]);
    },
  };
}
