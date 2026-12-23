import { Counter, Gauge, Registry, collectDefaultMetrics } from "prom-client";

export function createAuthMetrics() {
  const registry = new Registry();
  collectDefaultMetrics({ register: registry, prefix: "auction_auth_" });
  const counter = <T extends string>(name: string, help: string, labelNames: readonly T[]) =>
    new Counter({
      name,
      help,
      labelNames,
      registers: [registry],
    });
  return {
    registry,
    refreshRotationOutcomes: counter(
      "auction_auth_refresh_rotation_outcomes_total",
      "OIDC refresh rotation outcomes, including grace and reuse detection.",
      ["outcome"],
    ),
    issuerHttpOutcomes: counter(
      "auction_auth_issuer_http_outcomes_total",
      "Bounded authentication and token endpoint outcomes.",
      ["operation", "status"],
    ),
    identityLifecycleOperations: counter(
      "auction_auth_identity_lifecycle_operations_total",
      "Successful privileged Identity lifecycle operations.",
      ["operation"],
    ),
    tokenExchangeOutcomes: counter(
      "auction_auth_token_exchange_outcomes_total",
      "RFC 8693 token exchange outcomes.",
      ["outcome"],
    ),
    tokenExchangeSessionlessTokens: counter(
      "auction_auth_token_exchange_sessionless_tokens_total",
      "Token exchanges accepted for a subject token that carries no sign-in.",
      ["client_id"],
    ),
    ssfDeliveryOutcomes: counter(
      "auction_auth_ssf_delivery_outcomes_total",
      "First-party SSF push delivery outcomes.",
      ["outcome"],
    ),
    backchannelDeliveryOutcomes: counter(
      "auction_auth_backchannel_delivery_outcomes_total",
      "OIDC back-channel logout delivery outcomes.",
      ["outcome"],
    ),
    socialPolicyReadFailures: counter(
      "auction_auth_social_policy_read_failures_total",
      "Reads of the staff, two-step or email facts a Google or Apple sign-in depends on that failed. The sign-in is stopped, so a rise means Google and Apple sign-in is failing for everyone.",
      [],
    ),
    signingKeyCreatedTimestampSeconds: new Gauge({
      name: "auction_auth_signing_key_created_timestamp_seconds",
      help: "Unix time the active auth signing key was created, by key id. Compute the age in PromQL as time() minus this value and alert when it exceeds the rotation window.",
      labelNames: ["kid"],
      registers: [registry],
    }),
    authAtRestPending: new Gauge({
      name: "auction_auth_at_rest_pending",
      help: "1 when legacy plaintext auth material remains in the database; 0 when complete.",
      registers: [registry],
    }),
  };
}
