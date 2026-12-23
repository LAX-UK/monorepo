import { describe, expect, it, vi } from "vitest";
import { createRelayLagWatch } from "./identity-outbox-relay-lag.js";
import { runIdentityOutboxRelayJob } from "./identity-outbox-relay.job.js";

const log = { debug: vi.fn(), warn: vi.fn(), error: vi.fn() };

function repo(result: object, oldest: Date | null = null) {
  return {
    relayBatch: vi.fn().mockResolvedValue({ relayed: 0, cursor: 5, ...result }),
    stalledSince: vi.fn().mockResolvedValue(oldest),
  };
}

const input = (r: ReturnType<typeof repo>, extra: object = {}) =>
  ({ identityOutboxRelayRepo: r, log, ...extra }) as never;

describe("identity outbox relay job", () => {
  it("warns with the blocking writers when a batch is held back", async () => {
    const blockers = [{ virtualTransaction: "3/1", pid: 42, openForMs: 90_000 }];
    await runIdentityOutboxRelayJob(input(repo({ blockedBy: blockers })));
    expect(log.warn).toHaveBeenCalledWith(
      expect.objectContaining({ blockers }),
      "identity outbox relay waiting for open writers",
    );
  });

  it("raises the lag alert when the oldest uncopied row is past the threshold", async () => {
    const raiseLagAlert = vi.fn();
    const now = new Date("2027-01-12T10:00:00Z");
    const oldest = new Date(now.getTime() - 6 * 60_000);
    await runIdentityOutboxRelayJob(
      input(repo({}, oldest), { lagWatch: createRelayLagWatch({ now: () => now }), raiseLagAlert }),
    );
    expect(raiseLagAlert).toHaveBeenCalledWith(6 * 60_000);
  });

  it("still raises the lag alert when the relay itself keeps throwing", async () => {
    const raiseLagAlert = vi.fn();
    const now = new Date("2027-01-12T10:00:00Z");
    const failing = repo({}, new Date(now.getTime() - 6 * 60_000));
    failing.relayBatch.mockRejectedValue(new Error("relay down"));
    await expect(
      runIdentityOutboxRelayJob(
        input(failing, { lagWatch: createRelayLagWatch({ now: () => now }), raiseLagAlert }),
      ),
    ).rejects.toThrow("relay down");
    expect(raiseLagAlert).toHaveBeenCalledWith(6 * 60_000);
  });

  it("raises nothing when caught up", async () => {
    const raiseLagAlert = vi.fn();
    await runIdentityOutboxRelayJob(
      input(repo({}), { lagWatch: createRelayLagWatch({ now: () => new Date() }), raiseLagAlert }),
    );
    expect(raiseLagAlert).not.toHaveBeenCalled();
  });
});
