import { floorMs, openAccess, withFloor } from "./access.mjs";
import { discoverAddress } from "./address.mjs";
import { createFirewallClient } from "./firewall-client.mjs";
import { fail, info, input, mask, numberInput, saveState } from "./github.mjs";

async function main() {
  // Mask before anything else can print it.
  const clusterId = input("cluster-id");
  mask(clusterId);
  const token = input("token");
  if (!clusterId || !token) throw new Error("invalid input");
  const attempts = numberInput("max-attempts", 3, { min: 1, max: 10 });
  const settleMs = numberInput("settle-seconds", 3, { min: 0, max: 60 }) * 1000;

  await withFloor(
    async () => {
      const address = await discoverAddress();
      mask(address);
      // The only saved state, in one form on every path, saved before any write.
      saveState("address", address);
      const client = createFirewallClient({ token });
      await openAccess({ client, clusterId, address, attempts, settleMs });
    },
    { floor: floorMs(settleMs) },
  );
  info("Database access for this run is ready.");
}

main().catch(() => fail("Database access could not be prepared for this run. Re-run the job."));
