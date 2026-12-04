const DEFAULT_BASE = "https://api.digitalocean.com";

export class ApiError extends Error {
  constructor(status) {
    super("request failed");
    this.status = status;
  }
}

/** Injectable client for the cluster trusted-source API (same for every engine). */
export function createFirewallClient({ token, fetchImpl = fetch, baseUrl = DEFAULT_BASE }) {
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const url = (clusterId) => `${baseUrl}/v2/databases/${encodeURIComponent(clusterId)}/firewall`;

  return {
    /** Returns the rule list, or null when the cluster no longer exists. */
    async getRules(clusterId) {
      const res = await fetchImpl(url(clusterId), { method: "GET", headers });
      if (res.status === 404) return null;
      if (!res.ok) throw new ApiError(res.status);
      const body = await res.json();
      return Array.isArray(body?.rules) ? body.rules : [];
    },
    async putRules(clusterId, rules) {
      if (rules.length === 0) throw new Error("refusing an empty write");
      const res = await fetchImpl(url(clusterId), {
        method: "PUT",
        headers,
        body: JSON.stringify({ rules }),
      });
      if (!res.ok) throw new ApiError(res.status);
    },
  };
}
