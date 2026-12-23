type Fetch = typeof globalThis.fetch;

/** How Identity reaches a product's `/internal/identity` routes with its machine credentials. */
export type IdentityMachineHttpOptions = {
  baseUrl: string | undefined;
  clientId: string | undefined;
  clientSecret: string | undefined;
  timeoutMs: number;
  fetch?: Fetch | undefined;
};

export type IdentityMachineGetResult =
  | { kind: "response"; status: number; body: unknown }
  | { kind: "not_configured" }
  | { kind: "timeout" }
  | { kind: "network" };

/**
 * One GET to a product's internal Identity route: the shared credentials headers, a hard
 * timeout and no retry (a person is usually waiting). The body is parsed as JSON, or null.
 * Callers decide what a status or body means.
 */
export async function identityMachineGet(
  options: IdentityMachineHttpOptions,
  path: string,
): Promise<IdentityMachineGetResult> {
  return identityMachineRequest(options, path, { method: "GET" });
}

/** One POST with a JSON body, under the same credentials, timeout and no-retry rules as the GET. */
export async function identityMachinePost(
  options: IdentityMachineHttpOptions,
  path: string,
  body: unknown,
): Promise<IdentityMachineGetResult> {
  return identityMachineRequest(options, path, { method: "POST", body });
}

async function identityMachineRequest(
  options: IdentityMachineHttpOptions,
  path: string,
  request: { method: "GET" } | { method: "POST"; body: unknown },
): Promise<IdentityMachineGetResult> {
  const { baseUrl, clientId, clientSecret } = options;
  if (!baseUrl || !clientId || !clientSecret) return { kind: "not_configured" };
  const doFetch = options.fetch ?? globalThis.fetch;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs);
  // A pending timer must never keep the process alive.
  timeout.unref?.();
  try {
    const response = await doFetch(`${baseUrl.replace(/\/$/, "")}${path}`, {
      method: request.method,
      headers: {
        "x-identity-client-id": clientId,
        "x-identity-client-secret": clientSecret,
        ...(request.method === "POST" ? { "content-type": "application/json" } : {}),
      },
      ...(request.method === "POST" ? { body: JSON.stringify(request.body) } : {}),
      signal: controller.signal,
    });
    const body = await response.json().catch(() => null);
    return { kind: "response", status: response.status, body };
  } catch {
    return controller.signal.aborted ? { kind: "timeout" } : { kind: "network" };
  } finally {
    clearTimeout(timeout);
  }
}
