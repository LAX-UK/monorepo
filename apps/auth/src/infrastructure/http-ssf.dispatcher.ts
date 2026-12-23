import type { SsfHttpDispatcher } from "../services/ssf.ports.js";
import { type DeliveryOriginOverrides, resolveDeliveryUrl } from "./delivery-origin-overrides.js";

export class HttpSsfDispatcher implements SsfHttpDispatcher {
  constructor(
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly originOverrides: DeliveryOriginOverrides = new Map(),
  ) {}

  async dispatch(endpoint: string, setToken: string, timeoutMs: number) {
    const response = await this.fetchImpl(resolveDeliveryUrl(endpoint, this.originOverrides), {
      method: "POST",
      headers: { "content-type": "application/secevent+jwt" },
      body: setToken,
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });
    return { status: response.status };
  }
}
