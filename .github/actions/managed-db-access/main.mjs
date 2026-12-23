import { floorMs, withFloor } from "./access.mjs";
import { createFirewallClient } from "./firewall-client.mjs";
import { booleanInput, fail, info, input, mask, numberInput } from "./github.mjs";
import { prepareAccess } from "./prepare.mjs";

async function main() {
  // Mask before anything else can print it.
  const clusterId = input("cluster-id");
  mask(clusterId);
  const token = input("token");
  if (!clusterId || !token) throw new Error("invalid input");
  const attempts = numberInput("max-attempts", 3, { min: 1, max: 10 });
  const settleMs = numberInput("settle-seconds", 3, { min: 0, max: 60 }) * 1000;
  const exportBootstrap = booleanInput("export-terraform-bootstrap", false);

  await withFloor(
    () =>
      prepareAccess({
        client: createFirewallClient({ token }),
        clusterId,
        attempts,
        settleMs,
        exportBootstrap,
      }),
    { floor: floorMs(settleMs) },
  );
  info("Database access for this run is ready.");
}

main().catch(() => fail("Database access could not be prepared for this run. Re-run the job."));
