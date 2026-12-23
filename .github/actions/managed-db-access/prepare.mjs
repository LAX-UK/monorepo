import { openAccess } from "./access.mjs";
import { discoverAddress } from "./address.mjs";
import { exportEnv, mask, saveState } from "./github.mjs";

export const BOOTSTRAP_ENV_NAME = "TF_VAR_bootstrap_trusted_ips";

/** The Terraform list-of-strings form of one address. */
export const bootstrapEnvValue = (address) => JSON.stringify([address]);

/**
 * The main step's work, on one path for every outcome: find the address, mask it, save it for the
 * post step, optionally hand it to the later steps as a Terraform variable, then open access.
 */
export async function prepareAccess({
  client,
  clusterId,
  attempts,
  settleMs,
  exportBootstrap = false,
  discover = discoverAddress,
  github = { mask, saveState, exportEnv },
  open = openAccess,
}) {
  const address = await discover();
  github.mask(address);
  // The only saved state, in one form on every path, saved before any write.
  github.saveState("address", address);
  if (exportBootstrap) github.exportEnv(BOOTSTRAP_ENV_NAME, bootstrapEnvValue(address));
  await open({ client, clusterId, address, attempts, settleMs });
}
