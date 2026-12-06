/**
 * Records how Stripe test mode treats a transfer that names a charge as its source: more than the
 * charge, a charge that was partly refunded, several sales paid as several transfers, and a
 * transfer reversed in two parts. The JSON result is printed; a markdown table per scenario is
 * written to the file given with --markdown-file <path>.
 *
 *   STRIPE_SECRET_KEY=sk_test_... pnpm --filter @auction/api check:stripe-transfers
 *
 * Refuses to start unless the key is a test-mode secret key. Run from the "Stripe test-mode
 * transfer check" workflow. Never prints the key. Exits 1 when the run could not finish, a setup
 * step or the control transfer failed, or cleanup left something behind.
 */
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import Stripe from "stripe";
import { STRIPE_API_VERSION } from "../src/lib/stripe-client.js";
import { assertTestModeKey } from "./stripe-transfer-check/key-guard.js";
import { renderMarkdownSummary } from "./stripe-transfer-check/markdown-summary.js";
import { runCheck } from "./stripe-transfer-check/run-check.js";
import { StripeSdkTransferCheckPort } from "./stripe-transfer-check/stripe-sdk-port.js";
import { createRedactor, summaryFailed } from "./stripe-transfer-check/summary.js";

function argValue(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main(): Promise<void> {
  const key = assertTestModeKey(process.env.STRIPE_SECRET_KEY);
  const redact = createRedactor([key]);
  const stripe = new Stripe(key, {
    apiVersion: STRIPE_API_VERSION,
    typescript: true,
    maxNetworkRetries: 0,
  });
  const runId = randomUUID();
  const summary = await runCheck({
    port: new StripeSdkTransferCheckPort(stripe, runId),
    runId,
    stripeApiVersion: STRIPE_API_VERSION,
    secrets: [key],
  });
  console.log(redact(JSON.stringify(summary, null, 2)));
  const file = argValue("--markdown-file");
  if (file) writeFileSync(file, redact(renderMarkdownSummary(summary)));
  if (summaryFailed(summary)) process.exitCode = 1;
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(createRedactor()(message));
  process.exit(1);
});
