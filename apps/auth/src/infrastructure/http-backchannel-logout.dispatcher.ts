import type { BackchannelLogoutDispatcher } from "../services/backchannel-logout.ports.js";
import { type DeliveryOriginOverrides, resolveDeliveryUrl } from "./delivery-origin-overrides.js";

export class HttpBackchannelLogoutDispatcher implements BackchannelLogoutDispatcher {
  constructor(
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly originOverrides: DeliveryOriginOverrides = new Map(),
  ) {}

  async dispatch(endpoint: string, logoutToken: string, timeoutMs: number) {
    const response = await this.fetchImpl(resolveDeliveryUrl(endpoint, this.originOverrides), {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ logout_token: logoutToken }),
      signal: AbortSignal.timeout(timeoutMs),
      redirect: "manual",
    });
    return { status: response.status };
  }
}
