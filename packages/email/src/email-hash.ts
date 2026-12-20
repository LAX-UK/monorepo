import crypto from "node:crypto";

/** The key an address is stored and looked up by: never the address itself. */
export function emailHash(email: string): string {
  return crypto.createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
}
