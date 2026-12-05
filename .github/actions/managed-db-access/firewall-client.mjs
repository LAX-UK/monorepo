const DEFAULT_BASE = "https://api.digitalocean.com";
export const REQUEST_TIMEOUT_MS = 10_000;

/** status 0 means the request itself failed (network, timeout, redirect). */
export class ApiError extends Error {
  constructor(status) {
    super("request failed");
    this.status = status;
  }
}

export function isRetryable(error) {
  return (
    error instanceof ApiError && (error.status === 0 || error.status === 429 || error.status >= 500)
  );
}

async function send(fetchImpl, url, init) {
  try {
    return await fetchImpl(url, {
      ...init,
      redirect: "error",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new ApiError(0);
  }
}

/** Injectable client for the cluster trusted-source API (same for every engine). */
export function createFirewallClient({ token, fetchImpl = fetch, baseUrl = DEFAULT_BASE }) {
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const url = (clusterId) => `${baseUrl}/v2/databases/${encodeURIComponent(clusterId)}/firewall`;

  return {
    /** Returns the rule list, or null when the cluster no longer exists. */
    async getRules(clusterId) {
      const res = await send(fetchImpl, url(clusterId), { method: "GET", headers });
      if (res.status === 404) return null;
      if (!res.ok) throw new ApiError(res.status);
      let body;
      try {
        body = await res.json();
      } catch {
        throw new ApiError(0);
      }
      // A malformed answer is an error, never an empty list.
      if (!Array.isArray(body?.rules)) throw new ApiError(res.status);
      return body.rules;
    },
    async putRules(clusterId, rules) {
      if (rules.length === 0) throw new Error("refusing an empty write");
      const res = await send(fetchImpl, url(clusterId), {
        method: "PUT",
        headers,
        body: JSON.stringify({ rules }),
      });
      if (!res.ok) throw new ApiError(res.status);
    },
  };
}
