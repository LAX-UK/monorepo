/**
 * The storage key behind a stored media value: a key as stored, or an address on our own media
 * host. Null for a value on any other host.
 */
export function storageKeyOf(value: string, mediaBaseUrl: string): string | null {
  const key = value.trim();
  if (!key) return null;
  if (!/^https?:\/\//i.test(key)) return key.replace(/^\/+/, "");
  const base = `${mediaBaseUrl.replace(/\/+$/, "")}/`;
  return key.startsWith(base) ? key.slice(base.length) || null : null;
}
