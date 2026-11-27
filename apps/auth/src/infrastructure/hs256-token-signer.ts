import { Buffer } from "node:buffer";
import { createHmac } from "node:crypto";
import type { WhiteLabelTokenSigner } from "../services/white-label-sign-in/white-label-sign-in.ports.js";

function base64Url(input: string): string {
  return Buffer.from(input).toString("base64url");
}

/** Compact JWS with `{"alg":"HS256","typ":"JWT"}`, keyed with raw HMAC bytes. */
export class Hs256TokenSigner implements WhiteLabelTokenSigner {
  constructor(private readonly key: Buffer) {}

  sign(claims: Record<string, unknown>): string {
    const signingInput = `${base64Url(JSON.stringify({ alg: "HS256", typ: "JWT" }))}.${base64Url(
      JSON.stringify(claims),
    )}`;
    const signature = createHmac("sha256", this.key).update(signingInput).digest("base64url");
    return `${signingInput}.${signature}`;
  }
}
