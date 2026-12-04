import { openAccess } from "./access.mjs";
import { discoverAddress } from "./address.mjs";
import { createFirewallClient } from "./firewall-client.mjs";
import { fail, info, input, mask, numberInput, saveState } from "./github.mjs";

async function main() {
  const clusterId = input("cluster-id");
  const token = input("token");
  if (!clusterId || !token) throw new Error("invalid input");
  const attempts = numberInput("max-attempts", 3, { min: 1, max: 10 });
  const settleMs = numberInput("settle-seconds", 3, { min: 0, max: 60 }) * 1000;

  const address = await discoverAddress();
  mask(address);
  mask(clusterId);
  // Saved before any write so the post step can always clean up.
  saveState("address", address);
  saveState("cluster", clusterId);

  const client = createFirewallClient({ token });
  const uuids = await openAccess({ client, clusterId, address, attempts, settleMs });
  saveState("uuids", uuids.join(","));
  info("Database access for this run is ready.");
}

main().catch(() => fail("Database access could not be prepared for this run. Re-run the job."));
