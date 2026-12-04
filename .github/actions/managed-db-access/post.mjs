import { closeAccess, floorMs, withFloor } from "./access.mjs";
import { discoverAddress } from "./address.mjs";
import { createFirewallClient } from "./firewall-client.mjs";
import { fail, info, input, mask, numberInput, state } from "./github.mjs";

async function currentAddress() {
  try {
    return await discoverAddress();
  } catch {
    return null;
  }
}

async function cleanUp({ clusterId, saved, attempts, settleMs }) {
  if (!clusterId || !saved) return;
  mask(saved);
  // If the runner's address changed mid-job, clean up both.
  const now = await currentAddress();
  if (now) mask(now);
  const addresses = [...new Set([saved, now].filter(Boolean))];
  const client = createFirewallClient({ token: input("token") });
  await closeAccess({ client, clusterId, addresses, attempts, settleMs });
}

async function post() {
  const clusterId = input("cluster-id");
  mask(clusterId);
  const attempts = numberInput("max-attempts", 3, { min: 1, max: 10 });
  const settleMs = numberInput("settle-seconds", 3, { min: 0, max: 60 }) * 1000;
  await withFloor(() => cleanUp({ clusterId, saved: state("address"), attempts, settleMs }), {
    floor: floorMs(settleMs),
  });
  info("Database access for this run has been closed.");
}

post().catch(() => fail("Database access cleanup did not complete for this run."));
