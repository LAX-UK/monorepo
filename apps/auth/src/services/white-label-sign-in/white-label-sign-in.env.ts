import { Buffer } from "node:buffer";
import { z } from "zod";

function emptyToUndefined(val: unknown): unknown {
  return val === "" || val === null ? undefined : val;
}

function commaList(val: unknown): unknown {
  if (typeof val !== "string" || val.trim() === "") return undefined;
  return val
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .filter((part) => part.length > 0);
}

/**
 * Environment for signing people in to LAX Auctions (the auction platform's white-label site)
 * with their LAX account. Off unless `ATG_SSO_ENABLED=true`; when on, the secret, issuer,
 * tenant and identity URL are required so a half-configured service refuses to start.
 */
export const atgSsoEnvShape = {
  ATG_SSO_ENABLED: z
    .preprocess((val) => val === "true" || val === true, z.boolean())
    .default(false),
  ATG_SSO_SHARED_SECRET: z.preprocess(emptyToUndefined, z.string().optional()),
  /** How the shared secret's text becomes HMAC key bytes: as written (utf8) or hex-decoded. */
  ATG_SSO_SECRET_ENCODING: z.preprocess(emptyToUndefined, z.enum(["utf8", "hex"]).default("utf8")),
  ATG_SSO_ISSUER: z.preprocess(emptyToUndefined, z.string().optional()),
  ATG_SSO_TENANT_ID: z.preprocess(emptyToUndefined, z.string().optional()),
  /** Marketplace identity base URL; the token goes to `{url}/signin-sso`. */
  ATG_SSO_IDENTITY_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
  /**
   * Hosts a sign-in may return to and a sign-out may go back to (comma-separated). The FIRST host
   * is the white-label site itself, used to resolve relative return paths; it must match the
   * host of ATG_WHITE_LABEL_BASE_URL on Bid.
   */
  ATG_SSO_RETURN_HOSTS: z.preprocess(commaList, z.array(z.string()).default(["auctions.lax.bid"])),
} as const;

type AtgSsoEnvValues = {
  ATG_SSO_ENABLED: boolean;
  ATG_SSO_SHARED_SECRET?: string | undefined;
  ATG_SSO_SECRET_ENCODING: "utf8" | "hex";
  ATG_SSO_ISSUER?: string | undefined;
  ATG_SSO_TENANT_ID?: string | undefined;
  ATG_SSO_IDENTITY_URL?: string | undefined;
  ATG_SSO_RETURN_HOSTS: string[];
};

/** Floor that catches a truncated or placeholder secret. */
const MIN_SECRET_BYTES = 16;

export function refineAtgSsoEnv(e: AtgSsoEnvValues, ctx: z.RefinementCtx): void {
  if (!e.ATG_SSO_ENABLED) return;
  const required = [
    "ATG_SSO_SHARED_SECRET",
    "ATG_SSO_ISSUER",
    "ATG_SSO_TENANT_ID",
    "ATG_SSO_IDENTITY_URL",
  ] as const;
  for (const key of required) {
    if (!e[key]?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${key} is required when ATG_SSO_ENABLED=true`,
        path: [key],
      });
    }
  }
  if (e.ATG_SSO_IDENTITY_URL && !e.ATG_SSO_IDENTITY_URL.startsWith("https://")) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "ATG_SSO_IDENTITY_URL must use https",
      path: ["ATG_SSO_IDENTITY_URL"],
    });
  }
  const secret = e.ATG_SSO_SHARED_SECRET?.trim();
  if (secret) {
    if (e.ATG_SSO_SECRET_ENCODING === "hex" && !/^(?:[0-9a-fA-F]{2})+$/.test(secret)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "ATG_SSO_SHARED_SECRET must be hex when ATG_SSO_SECRET_ENCODING=hex",
        path: ["ATG_SSO_SHARED_SECRET"],
      });
    } else {
      const bytes =
        e.ATG_SSO_SECRET_ENCODING === "hex" ? secret.length / 2 : Buffer.byteLength(secret);
      if (bytes < MIN_SECRET_BYTES) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `ATG_SSO_SHARED_SECRET must be at least ${MIN_SECRET_BYTES} bytes`,
          path: ["ATG_SSO_SHARED_SECRET"],
        });
      }
    }
  }
  if (e.ATG_SSO_RETURN_HOSTS.length === 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "ATG_SSO_RETURN_HOSTS needs at least one host when ATG_SSO_ENABLED=true",
      path: ["ATG_SSO_RETURN_HOSTS"],
    });
  }
}
