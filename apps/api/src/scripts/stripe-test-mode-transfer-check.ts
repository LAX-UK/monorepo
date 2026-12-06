/**
 * Records how Stripe test mode treats a transfer that names a charge as its source: more than the
 * charge, a charge that was partly refunded, several sales paid as several transfers, and a
 * transfer reversed in two parts. The result is printed as JSON and written to the summary file
 * when --summary-file <path> is given.
 *
 *   STRIPE_SECRET_KEY=sk_test_... pnpm --filter @auction/api check:stripe-transfers
 *
 * Refuses to start unless the key is a test-mode secret key. Run from the "Stripe test-mode
 * transfer check" workflow. Never prints the key.
 */
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import Stripe from "stripe";
import { STRIPE_API_VERSION } from "../lib/stripe-client.js";
import { assertTestModeKey } from "./stripe-transfer-check/key-guard.js";
import { runCheck } from "./stripe-transfer-check/run-check.js";
import { StripeSdkTransferCheckPort } from "./stripe-transfer-check/stripe-sdk-port.js";
import { redactKeys } from "./stripe-transfer-check/summary.js";

function argValue(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main(): Promise<void> {
  const key = assertTestModeKey(process.env.STRIPE_SECRET_KEY);
  const stripe = new Stripe(key, {
    apiVersion: STRIPE_API_VERSION,
    typescript: true,
    maxNetworkRetries: 0,
  });
  const summary = await runCheck({
    port: new StripeSdkTransferCheckPort(stripe),
    runId: randomUUID(),
    stripeApiVersion: STRIPE_API_VERSION,
  });
  const json = JSON.stringify(summary, null, 2);
  console.log(json);
  const file = argValue("--summary-file");
  if (file) writeFileSync(file, `${json}\n`);
  if (summary.fatal) process.exitCode = 1;
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(redactKeys(message));
  process.exit(1);
});
