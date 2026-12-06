import { captureBackgroundError } from "@auction/observability";
import type { Logger } from "pino";
import type {
  IIdentityOutboxRelayRepository,
  IdentityOutboxRelayObserver,
} from "../interfaces/identity-outbox-relay.repository.js";
import { recordIdentityOutboxRelayLagSeconds } from "../lib/delivery-metrics.js";
import type { RelayLagWatch } from "./identity-outbox-relay-lag.js";

type RelayJobInput = {
  identityOutboxRelayRepo: IIdentityOutboxRelayRepository;
  log: Logger;
  /** Reacts to the batch inside the relay's transaction; see {@link IdentityOutboxRelayObserver}. */
  observer?: IdentityOutboxRelayObserver;
  /** Judges how far the relay trails the outbox; without it no lag is reported. */
  lagWatch?: RelayLagWatch;
  /** Raises the lag alert; defaults to Sentry. */
  raiseLagAlert?: (lagMs: number) => void;
};

export async function runIdentityOutboxRelayJob(
  input: RelayJobInput,
): Promise<{ relayed: number; cursor: number }> {
  try {
    const result = await input.identityOutboxRelayRepo.relayBatch(input.observer);
    if (result.relayed > 0) {
      input.log.debug(
        { relayed: result.relayed, cursor: result.cursor },
        "identity outbox relay batch",
      );
    }
    if (result.blockedBy && result.blockedBy.length > 0) {
      input.log.warn(
        { cursor: result.cursor, blockers: result.blockedBy },
        "identity outbox relay waiting for open writers",
      );
    }
    return { relayed: result.relayed, cursor: result.cursor };
  } finally {
    // In a `finally`, so a relay that keeps throwing still raises the lag alert. A failure of the
    // check itself is logged and never hides the relay's own error.
    if (input.lagWatch) {
      await reportLag(input, input.lagWatch).catch((err) =>
        input.log.error({ err }, "identity outbox relay lag check failed"),
      );
    }
  }
}

async function reportLag(input: RelayJobInput, lagWatch: RelayLagWatch): Promise<void> {
  const verdict = lagWatch.assess(await input.identityOutboxRelayRepo.stalledSince());
  recordIdentityOutboxRelayLagSeconds(verdict.lagMs / 1000);
  if (!verdict.alert) return;
  input.log.error({ lagMs: verdict.lagMs }, "identity outbox relay is behind the outbox");
  (input.raiseLagAlert ?? defaultLagAlert)(verdict.lagMs);
}

function defaultLagAlert(lagMs: number): void {
  captureBackgroundError("identity-outbox-relay", new Error("identity_outbox_relay_lagging"), {
    extra: { lagMs },
    fingerprint: ["identity_outbox_relay_lagging"],
  });
}
