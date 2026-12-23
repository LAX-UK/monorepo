/** Public origin to the internal origin a delivery is sent to instead. */
export type DeliveryOriginOverrides = ReadonlyMap<string, string>;

export type DeliveryOriginOverridesResult =
  | { ok: true; overrides: DeliveryOriginOverrides }
  | { ok: false; errors: string[] };

function asOrigin(value: string, protocols: readonly string[]): string | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (!protocols.includes(url.protocol)) return null;
  // Equal to its own origin: no path, query, fragment, credentials or default-port spelling.
  return url.origin === value ? value : null;
}

/**
 * Parses `https://public.example=http://internal:3000,...`. Keys are https origins, values are
 * http(s) origins, both without a path; a key may appear once. Empty input means no overrides.
 */
export function parseDeliveryOriginOverrides(
  raw: string | undefined,
): DeliveryOriginOverridesResult {
  const overrides = new Map<string, string>();
  const errors: string[] = [];
  const entries = (raw ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  for (const entry of entries) {
    const separator = entry.indexOf("=");
    const from = separator < 0 ? null : asOrigin(entry.slice(0, separator).trim(), ["https:"]);
    const to =
      separator < 0 ? null : asOrigin(entry.slice(separator + 1).trim(), ["http:", "https:"]);
    if (!from || !to) {
      errors.push(
        `"${entry}" must be <https origin>=<http or https origin>, each without a path (for example https://lax.bid=http://web:3000)`,
      );
    } else if (overrides.has(from)) {
      errors.push(`${from} is listed more than once`);
    } else {
      overrides.set(from, to);
    }
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, overrides };
}

/**
 * The URL to send a delivery to: the endpoint with its origin replaced when that origin (scheme,
 * host and port) is exactly a key of `overrides`, path and query kept. Any other endpoint is
 * returned unchanged. Only the address changes; the stored endpoint stays what receivers expect.
 */
export function resolveDeliveryUrl(endpoint: string, overrides: DeliveryOriginOverrides): string {
  if (overrides.size === 0) return endpoint;
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return endpoint;
  }
  const internal = overrides.get(url.origin);
  if (!internal) return endpoint;
  const target = new URL(internal);
  // Setters (not a base-URL join) so a path such as `//host` cannot change the host.
  url.protocol = target.protocol;
  url.host = target.host;
  return url.origin === target.origin ? url.toString() : endpoint;
}
