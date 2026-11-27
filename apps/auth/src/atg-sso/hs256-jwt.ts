import { Buffer } from "node:buffer";
import { createHmac } from "node:crypto";

function base64Url(input: string | Buffer): string {
  return Buffer.from(input).toString("base64url");
}

/** Compact JWS with `{"alg":"HS256","typ":"JWT"}`. The key is raw HMAC bytes. */
export function signHs256Jwt(payload: Record<string, unknown>, key: Buffer): string {
  const header = base64Url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = base64Url(JSON.stringify(payload));
  const signingInput = `${header}.${body}`;
  const signature = createHmac("sha256", key).update(signingInput).digest("base64url");
  return `${signingInput}.${signature}`;
}
