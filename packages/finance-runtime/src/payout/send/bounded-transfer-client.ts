import { STRIPE_TRANSFER_REQUEST_TIMEOUT_MS } from "@auction/domain";
import type { ConnectTransferListClient, ConnectTransfersClient } from "@auction/stripe-connect";
import type Stripe from "stripe";

/**
 * The transfer calls of a send with an explicit request timeout, so the longest a transfer step can
 * take is known (see `LONGEST_TRANSFER_STEP_MS`). A request that times out may still have been made
 * by Stripe: it is an unknown outcome, looked up before anything is made again.
 */
export function boundedTransferClient(
  stripe: Stripe,
  timeoutMs: number = STRIPE_TRANSFER_REQUEST_TIMEOUT_MS,
): ConnectTransferListClient & ConnectTransfersClient {
  return {
    transfers: {
      list: (params) =>
        stripe.transfers.list(params, { timeout: timeoutMs }) as unknown as ReturnType<
          ConnectTransferListClient["transfers"]["list"]
        >,
      create: (params, options) =>
        stripe.transfers.create(params, {
          ...options,
          timeout: timeoutMs,
        }) as unknown as ReturnType<ConnectTransfersClient["transfers"]["create"]>,
    },
  };
}
