import { describe, expect, it } from "vitest";
import { envSchema, resolveStrictBidEligibilityEnabled } from "./env.js";

function productionEnvBase(overrides: Record<string, unknown> = {}) {
  return {
    NODE_ENV: "production",
    APP_ENV: "production",
    DATABASE_URL: "postgres://localhost/db",
    CHECK_IN_TOKEN_SECRET: "x".repeat(48),
    WEB_ORIGIN: "https://app.example.com",
    API_PUBLIC_URL: "https://api.example.com",
    OIDC_ISSUER_URL: "https://identity.example.com",
    IDENTITY_MACHINE_CLIENT_ID: "api-service",
    IDENTITY_MACHINE_CLIENT_SECRET: "identity-machine-secret-at-least-32-characters",
    CRON_INTERNAL_SECRET: "c".repeat(32),
    ALERT_LINK_SECRET: "a".repeat(40),
    OPS_SUPPORT_EMAIL: "support@example.com",
    OPS_ONCALL_EMAIL: "oncall@example.com",
    POSTMARK_WEBHOOK_BASIC_AUTH: "basic-auth",
    STRIPE_SECRET_KEY: "sk_live_test_key",
    STRIPE_PUBLISHABLE_KEY: "pk_live_test_key",
    STRIPE_CONNECT_WEBHOOK_SECRET: "whsec_connect",
    STRIPE_TRANSFERS_WEBHOOK_SECRET: "whsec_transfers",
    STRIPE_PAYMENTS_WEBHOOK_SECRET: "whsec_payments",
    VERIFF_API_KEY: "veriff-api-key",
    VERIFF_SHARED_SECRET: "veriff-shared-secret",
    TURNSTILE_SECRET_KEY: "turnstile-secret",
    VERIFY_ORIGIN: "true",
    API_SSR_CLIENT_IP_TOKEN: "s".repeat(32),
    ...overrides,
  };
}

describe("envSchema WEB_ORIGINS", () => {
  it("falls back to CORS_ALLOWED_ORIGINS when WEB_ORIGINS is unset", () => {
    const prev = process.env.CORS_ALLOWED_ORIGINS;
    process.env.CORS_ALLOWED_ORIGINS = "https://lax.bid,https://event.lax.bid";
    try {
      const parsed = envSchema.safeParse(productionEnvBase());
      expect(parsed.success).toBe(true);
      if (!parsed.success) return;
      expect(parsed.data.WEB_ORIGINS).toEqual(["https://lax.bid", "https://event.lax.bid"]);
    } finally {
      process.env.CORS_ALLOWED_ORIGINS = prev ?? "";
    }
  });
});

describe("envSchema identity audience migration", () => {
  it("defaults to the Bid resource and disables legacy lax-api", () => {
    const parsed = envSchema.safeParse(productionEnvBase());
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.JWT_AUDIENCE).toBe("lax-bid-api");
    expect(parsed.data.ALLOW_LEGACY_LAX_API_AUDIENCE).toBe(false);
  });

  it("requires an explicit compatibility flag to enable legacy acceptance", () => {
    const parsed = envSchema.safeParse(
      productionEnvBase({ ALLOW_LEGACY_LAX_API_AUDIENCE: "true" }),
    );
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.ALLOW_LEGACY_LAX_API_AUDIENCE).toBe(true);
  });
});

describe("envSchema production Veriff validation", () => {
  it("accepts production env when Veriff credentials are present", () => {
    const parsed = envSchema.safeParse(productionEnvBase());
    expect(parsed.success).toBe(true);
  });

  it("rejects production env when VERIFF_API_KEY is missing", () => {
    const parsed = envSchema.safeParse(productionEnvBase({ VERIFF_API_KEY: undefined }));
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    expect(parsed.error.flatten().fieldErrors.VERIFF_API_KEY).toContain(
      "VERIFF_API_KEY is required in production",
    );
  });

  it("rejects production env when TURNSTILE_SECRET_KEY is missing", () => {
    const parsed = envSchema.safeParse(productionEnvBase({ TURNSTILE_SECRET_KEY: undefined }));
    expect(parsed.success).toBe(false);
  });

  it("rejects production env when VERIFY_ORIGIN is false", () => {
    const parsed = envSchema.safeParse(productionEnvBase({ VERIFY_ORIGIN: "false" }));
    expect(parsed.success).toBe(false);
  });

  it("rejects production env when VERIFF_SHARED_SECRET is missing", () => {
    const parsed = envSchema.safeParse(productionEnvBase({ VERIFF_SHARED_SECRET: undefined }));
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    expect(parsed.error.flatten().fieldErrors.VERIFF_SHARED_SECRET).toContain(
      "VERIFF_SHARED_SECRET is required in production",
    );
  });
});

describe("strict bid eligibility rollout", () => {
  it("defaults off in production and on elsewhere", () => {
    expect(resolveStrictBidEligibilityEnabled({ APP_ENV: "production" })).toBe(false);
    expect(resolveStrictBidEligibilityEnabled({ APP_ENV: "test" })).toBe(true);
    expect(resolveStrictBidEligibilityEnabled({ APP_ENV: "development" })).toBe(true);
  });

  it("honours an explicit value", () => {
    expect(
      resolveStrictBidEligibilityEnabled({
        APP_ENV: "production",
        STRICT_BID_ELIGIBILITY_ENABLED: true,
      }),
    ).toBe(true);
    expect(
      resolveStrictBidEligibilityEnabled({
        APP_ENV: "development",
        STRICT_BID_ELIGIBILITY_ENABLED: false,
      }),
    ).toBe(false);
  });

  it.each(["1", "true", "yes", "on"])("parses %j as enabled at the HTTP env boundary", (value) => {
    const parsed = envSchema.safeParse(
      productionEnvBase({ STRICT_BID_ELIGIBILITY_ENABLED: value }),
    );
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.STRICT_BID_ELIGIBILITY_ENABLED).toBe(true);
  });
});

describe("ATG sync flag", () => {
  it("is off by default, including in production", () => {
    const parsed = envSchema.safeParse(productionEnvBase());
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.ATG_SYNC_ENABLED).toBe(false);
    expect(parsed.data.ATG_WHITE_LABEL_BASE_URL).toBeUndefined();
  });

  it("turns on only for an explicit true and treats an empty White Label URL as unset", () => {
    const parsed = envSchema.safeParse(
      productionEnvBase({ ATG_SYNC_ENABLED: "true", ATG_WHITE_LABEL_BASE_URL: "" }),
    );
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.ATG_SYNC_ENABLED).toBe(true);
    expect(parsed.data.ATG_WHITE_LABEL_BASE_URL).toBeUndefined();
  });
});

describe("envSchema ALERT_LINK_SECRET in production", () => {
  it("refuses the development default", () => {
    const result = envSchema.safeParse(productionEnvBase({ ALERT_LINK_SECRET: undefined }));
    expect(result.success).toBe(false);
  });

  it("accepts a real secret", () => {
    expect(envSchema.safeParse(productionEnvBase()).success).toBe(true);
  });
});

describe("envSchema trusted proxies", () => {
  it("trusts the platform's private range by default and Cloudflare's published edges", () => {
    const parsed = envSchema.safeParse(productionEnvBase());
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.API_TRUSTED_PROXY_CIDRS).toEqual(["10.0.0.0/8"]);
    expect(parsed.data.API_TRUSTED_CLOUDFLARE_PROXY_CIDRS).toContain("173.245.48.0/20");
  });

  it("refuses to start production without the web servers' client-ip token", () => {
    const result = envSchema.safeParse(productionEnvBase({ API_SSR_CLIENT_IP_TOKEN: undefined }));
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues.map((issue) => issue.path.join("."))).toContain(
      "API_SSR_CLIENT_IP_TOKEN",
    );
  });

  it("refuses a client-ip token shorter than 24 characters", () => {
    expect(
      envSchema.safeParse(productionEnvBase({ API_SSR_CLIENT_IP_TOKEN: "short" })).success,
    ).toBe(false);
  });

  it("does not require the client-ip token outside production", () => {
    const parsed = envSchema.safeParse(
      productionEnvBase({
        NODE_ENV: "development",
        APP_ENV: "development",
        STRIPE_SECRET_KEY: "sk_test_key",
        STRIPE_PUBLISHABLE_KEY: "pk_test_key",
        API_SSR_CLIENT_IP_TOKEN: undefined,
      }),
    );
    expect(parsed.success ? [] : parsed.error.issues).toEqual([]);
    if (!parsed.success) return;
    expect(parsed.data.API_SSR_CLIENT_IP_TOKEN).toBeUndefined();
  });

  it("reads a comma-separated override", () => {
    const parsed = envSchema.safeParse(
      productionEnvBase({ API_TRUSTED_PROXY_CIDRS: "10.0.0.0/8, 172.16.0.0/12" }),
    );
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.API_TRUSTED_PROXY_CIDRS).toEqual(["10.0.0.0/8", "172.16.0.0/12"]);
  });
});

describe("envSchema PRIVATE_SALE_RECORD_RETENTION_YEARS", () => {
  const years = (value: unknown) =>
    envSchema.safeParse(productionEnvBase({ PRIVATE_SALE_RECORD_RETENTION_YEARS: value }));

  it("refuses less than the five years the money laundering rules require", () => {
    expect(years("4").success).toBe(false);
  });

  it("accepts five or more, and defaults to five", () => {
    expect(years("5").success).toBe(true);
    expect(years("10").success).toBe(true);
    const parsed = years("");
    expect(parsed.success && parsed.data.PRIVATE_SALE_RECORD_RETENTION_YEARS).toBe(5);
  });
});

describe("envSchema private sale deadlines", () => {
  const parse = (extra: Record<string, unknown> = {}) =>
    envSchema.safeParse(productionEnvBase(extra));

  it("suggests 7 days to pay and 14 to collect until the owner decides", () => {
    const parsed = parse();
    expect(parsed.success && parsed.data.PRIVATE_SALE_PAYMENT_DUE_DAYS).toBe(7);
    expect(parsed.success && parsed.data.PRIVATE_SALE_COLLECTION_DUE_DAYS).toBe(14);
    const blank = parse({
      PRIVATE_SALE_PAYMENT_DUE_DAYS: "",
      PRIVATE_SALE_COLLECTION_DUE_DAYS: "",
    });
    expect(blank.success && blank.data.PRIVATE_SALE_PAYMENT_DUE_DAYS).toBe(7);
    expect(blank.success && blank.data.PRIVATE_SALE_COLLECTION_DUE_DAYS).toBe(14);
  });

  it("takes the owner's answer when it is set, and refuses nonsense", () => {
    const set = parse({
      PRIVATE_SALE_PAYMENT_DUE_DAYS: "10",
      PRIVATE_SALE_COLLECTION_DUE_DAYS: "21",
    });
    expect(set.success && set.data.PRIVATE_SALE_PAYMENT_DUE_DAYS).toBe(10);
    expect(set.success && set.data.PRIVATE_SALE_COLLECTION_DUE_DAYS).toBe(21);
    expect(parse({ PRIVATE_SALE_PAYMENT_DUE_DAYS: "0" }).success).toBe(false);
    expect(parse({ PRIVATE_SALE_COLLECTION_DUE_DAYS: "400" }).success).toBe(false);
  });
});

describe("envSchema addresses opened from private sale artwork refusals", () => {
  const parse = (extra: Record<string, unknown>) => envSchema.safeParse(productionEnvBase(extra));

  it("takes https addresses, or none", () => {
    expect(parse({}).success).toBe(true);
    const set = parse({
      LAX_ADMIN_PUBLIC_ORIGIN: "https://admin.example.com",
      ZOHO_CRM_RECORD_URL_TEMPLATE: "https://crm.example.com/tab/{module}/{recordId}",
    });
    expect(set.success).toBe(true);
    expect(parse({ LAX_ADMIN_PUBLIC_ORIGIN: "", ZOHO_CRM_RECORD_URL_TEMPLATE: "" }).success).toBe(
      true,
    );
  });

  it("refuses a scheme that is not https, other than http on this machine", () => {
    expect(parse({ LAX_ADMIN_PUBLIC_ORIGIN: "javascript:alert(1)" }).success).toBe(false);
    expect(parse({ LAX_ADMIN_PUBLIC_ORIGIN: "http://admin.example.com" }).success).toBe(false);
    expect(parse({ LAX_ADMIN_PUBLIC_ORIGIN: "http://localhost:3050" }).success).toBe(true);
    expect(
      parse({ ZOHO_CRM_RECORD_URL_TEMPLATE: "ftp://crm.example.com/{recordId}" }).success,
    ).toBe(false);
  });

  it("needs the record id in the Zoho template", () => {
    expect(
      parse({ ZOHO_CRM_RECORD_URL_TEMPLATE: "https://crm.example.com/tab/{module}" }).success,
    ).toBe(false);
  });
});

describe("api XERO_TOKEN_DEK_KEY", () => {
  const issues = (overrides: Record<string, unknown>) => {
    const result = envSchema.safeParse(productionEnvBase(overrides));
    return result.success
      ? []
      : result.error.issues.filter((i) => i.path[0] === "XERO_TOKEN_DEK_KEY");
  };
  const xero = {
    XERO_CLIENT_ID: "id",
    XERO_CLIENT_SECRET: "secret",
    XERO_REDIRECT_URI: "https://app.example.com/cb",
    XERO_WEBHOOK_KEY: "hook",
  };

  it("is required once Xero is configured, and must be a 32-byte key", () => {
    expect(issues(xero)).not.toHaveLength(0);
    expect(issues({ ...xero, XERO_TOKEN_DEK_KEY: "short" })).not.toHaveLength(0);
    expect(issues({ ...xero, XERO_TOKEN_DEK_KEY: "ab".repeat(32) })).toEqual([]);
  });

  it("is not needed when Xero is not configured", () => {
    expect(issues({})).toEqual([]);
  });
});

describe("api BANK_SOURCE_DEK_KEY", () => {
  const issues = (overrides: Record<string, unknown>) => {
    const result = envSchema.safeParse(productionEnvBase(overrides));
    return result.success
      ? []
      : result.error.issues.filter((i) => i.path[0] === "BANK_SOURCE_DEK_KEY");
  };

  it("is optional, but when set must be a 32-byte key", () => {
    expect(issues({})).toEqual([]);
    expect(issues({ BANK_SOURCE_DEK_KEY: "short" })).not.toHaveLength(0);
    expect(issues({ BANK_SOURCE_DEK_KEY: "ab".repeat(32) })).toEqual([]);
  });
});

describe("envSchema enquiry inbound replies", () => {
  it("is off by default and needs nothing else", () => {
    const parsed = envSchema.safeParse(productionEnvBase());
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.ENQUIRY_INBOUND_REPLIES_ENABLED).toBe(false);
  });

  it("refuses the flag without its address, token secret and webhook credentials", () => {
    const parsed = envSchema.safeParse(
      productionEnvBase({ ENQUIRY_INBOUND_REPLIES_ENABLED: "true" }),
    );
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    const messages = parsed.error.issues.map((i) => i.message).join(" ");
    for (const key of [
      "ENQUIRY_REPLY_TO_ADDRESS",
      "ENQUIRY_REPLY_TOKEN_SECRET",
      "POSTMARK_INBOUND_WEBHOOK_BASIC_AUTH",
    ]) {
      expect(messages).toContain(key);
    }
  });

  it("accepts the flag with all three", () => {
    const parsed = envSchema.safeParse(
      productionEnvBase({
        ENQUIRY_INBOUND_REPLIES_ENABLED: "true",
        ENQUIRY_REPLY_TO_ADDRESS: "replies@inbound.example.com",
        ENQUIRY_REPLY_TOKEN_SECRET: "t".repeat(40),
        POSTMARK_INBOUND_WEBHOOK_BASIC_AUTH: "inbound-user:inbound-password-123",
      }),
    );
    expect(parsed.success).toBe(true);
  });
});

describe("envSchema enquiry staff replies", () => {
  const inbound = {
    ENQUIRY_INBOUND_REPLIES_ENABLED: "true",
    ENQUIRY_REPLY_TO_ADDRESS: "replies@inbound.example.com",
    ENQUIRY_REPLY_TOKEN_SECRET: "t".repeat(40),
    POSTMARK_INBOUND_WEBHOOK_BASIC_AUTH: "inbound-user:inbound-password-123",
  };

  it("is off by default", () => {
    const parsed = envSchema.safeParse(productionEnvBase());
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.ENQUIRY_STAFF_REPLIES_ENABLED).toBe(false);
  });

  it("refuses to start on while inbound replies are off", () => {
    const parsed = envSchema.safeParse(
      productionEnvBase({ ENQUIRY_STAFF_REPLIES_ENABLED: "true" }),
    );
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    const issue = parsed.error.issues.find((i) => i.path[0] === "ENQUIRY_STAFF_REPLIES_ENABLED");
    expect(issue?.message).toContain("ENQUIRY_INBOUND_REPLIES_ENABLED");
  });

  it("refuses when inbound replies are explicitly off", () => {
    const parsed = envSchema.safeParse(
      productionEnvBase({
        ENQUIRY_STAFF_REPLIES_ENABLED: "true",
        ENQUIRY_INBOUND_REPLIES_ENABLED: "false",
      }),
    );
    expect(parsed.success).toBe(false);
  });

  it("starts with both on", () => {
    const parsed = envSchema.safeParse(
      productionEnvBase({ ...inbound, ENQUIRY_STAFF_REPLIES_ENABLED: "true" }),
    );
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.ENQUIRY_STAFF_REPLIES_ENABLED).toBe(true);
  });

  it("starts with inbound on and staff replies off", () => {
    const parsed = envSchema.safeParse(productionEnvBase(inbound));
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.ENQUIRY_STAFF_REPLIES_ENABLED).toBe(false);
  });
});

describe("API Stripe keys on a test stack", () => {
  const stripeIssues = (env: Record<string, unknown>) => {
    const result = envSchema.safeParse(productionEnvBase(env));
    if (result.success) return [];
    return result.error.issues
      .filter((issue) => String(issue.path[0]).startsWith("STRIPE_"))
      .map((issue) => issue.message);
  };

  it("refuses live keys when APP_ENV=test", () => {
    expect(
      stripeIssues({
        APP_ENV: "test",
        STRIPE_SECRET_KEY: "sk_live_key",
        STRIPE_PUBLISHABLE_KEY: "pk_live_key",
      }),
    ).toEqual([
      "STRIPE_SECRET_KEY must use a test key (sk_test_… or rk_test_…) unless APP_ENV=production",
      "STRIPE_PUBLISHABLE_KEY must use a test key (pk_test_…) unless APP_ENV=production",
    ]);
  });

  it("refuses live keys when APP_ENV is unset or development", () => {
    for (const appEnv of [undefined, "development"]) {
      expect(
        stripeIssues({
          // Undefined overrides the base's production, so the schema default applies.
          APP_ENV: appEnv,
          STRIPE_SECRET_KEY: "sk_live_key",
        }),
      ).toContain(
        "STRIPE_SECRET_KEY must use a test key (sk_test_… or rk_test_…) unless APP_ENV=production",
      );
    }
  });

  it("accepts live keys only with APP_ENV=production", () => {
    expect(stripeIssues({ APP_ENV: "production", STRIPE_SECRET_KEY: "sk_live_key" })).toEqual([]);
  });

  it("accepts test keys when APP_ENV=test", () => {
    expect(
      stripeIssues({
        APP_ENV: "test",
        STRIPE_SECRET_KEY: "sk_test_key",
        STRIPE_PUBLISHABLE_KEY: "pk_test_key",
      }),
    ).toEqual([]);
  });
});

describe("api Zoho notice settings", () => {
  const parse = (extra: Record<string, unknown>) => envSchema.safeParse(productionEnvBase(extra));

  it("accepts a notice without modifiedTime by default, during the transition", () => {
    const parsed = parse({});
    expect(parsed.success && parsed.data.ZOHO_ARTWORK_NOTICE_MODIFIED_TIME).toBe("accept_missing");
    const blank = parse({ ZOHO_ARTWORK_NOTICE_MODIFIED_TIME: "" });
    expect(blank.success && blank.data.ZOHO_ARTWORK_NOTICE_MODIFIED_TIME).toBe("accept_missing");
  });

  it("takes required, and refuses any other value", () => {
    const parsed = parse({ ZOHO_ARTWORK_NOTICE_MODIFIED_TIME: "required" });
    expect(parsed.success && parsed.data.ZOHO_ARTWORK_NOTICE_MODIFIED_TIME).toBe("required");
    expect(parse({ ZOHO_ARTWORK_NOTICE_MODIFIED_TIME: "optional" }).success).toBe(false);
  });

  it("gives the Zoho notice routes 600 requests a minute by default, and no fewer than 60", () => {
    const parsed = parse({});
    expect(parsed.success && parsed.data.ZOHO_NOTICE_RATE_LIMIT_PER_MINUTE).toBe(600);
    const set = parse({ ZOHO_NOTICE_RATE_LIMIT_PER_MINUTE: "1200" });
    expect(set.success && set.data.ZOHO_NOTICE_RATE_LIMIT_PER_MINUTE).toBe(1200);
    expect(parse({ ZOHO_NOTICE_RATE_LIMIT_PER_MINUTE: "59" }).success).toBe(false);
    expect(parse({ ZOHO_NOTICE_RATE_LIMIT_PER_MINUTE: "many" }).success).toBe(false);
  });
});

describe("envSchema client address diagnostic", () => {
  const token = "d".repeat(32);
  const issuePaths = (overrides: Record<string, unknown>) => {
    const parsed = envSchema.safeParse(productionEnvBase(overrides));
    return parsed.success ? [] : parsed.error.issues.map((issue) => issue.path.join("."));
  };

  it("is refused in production", () => {
    expect(issuePaths({ CLIENT_ADDRESS_DIAGNOSTIC_TOKEN: token })).toContain(
      "CLIENT_ADDRESS_DIAGNOSTIC_TOKEN",
    );
  });

  it("is allowed on the test site, which also runs NODE_ENV=production", () => {
    expect(issuePaths({ APP_ENV: "test", CLIENT_ADDRESS_DIAGNOSTIC_TOKEN: token })).not.toContain(
      "CLIENT_ADDRESS_DIAGNOSTIC_TOKEN",
    );
  });

  it("needs at least 32 characters", () => {
    expect(issuePaths({ APP_ENV: "test", CLIENT_ADDRESS_DIAGNOSTIC_TOKEN: "short" })).toContain(
      "CLIENT_ADDRESS_DIAGNOSTIC_TOKEN",
    );
  });
});

describe("LAX_AUCTIONS_RECORDING_FROM", () => {
  const parse = (value?: string) =>
    envSchema.safeParse(
      productionEnvBase(value === undefined ? {} : { LAX_AUCTIONS_RECORDING_FROM: value }),
    );

  it("is unset by default or when empty, which means recording has not started", () => {
    const parsed = parse();
    expect(parsed.success && parsed.data.LAX_AUCTIONS_RECORDING_FROM).toBeUndefined();
    const empty = parse("");
    expect(empty.success && empty.data.LAX_AUCTIONS_RECORDING_FROM).toBeUndefined();
  });

  it("accepts an ISO date-time and refuses anything else", () => {
    const ok = parse("2027-01-11T00:00:00Z");
    expect(ok.success && ok.data.LAX_AUCTIONS_RECORDING_FROM).toBe("2027-01-11T00:00:00Z");
    expect(parse("next Monday").success).toBe(false);
  });
});

describe("api Books settings and the Art organisation", () => {
  const ART = "20111816759";
  const settings = JSON.stringify({
    london_art_exchange: { organizationId: ART, environment: "live" },
    secretLookingValue: "do-not-print-this-value",
  });
  const issues = (env: Record<string, unknown>) => {
    const parsed = envSchema.safeParse(
      productionEnvBase({ ZOHO_BOOKS_ORG_CONFIG: settings, ...env }),
    );
    return parsed.success
      ? []
      : parsed.error.issues.filter((issue) => issue.path[0] === "ZOHO_BOOKS_ORG_CONFIG");
  };

  it("fails fast outside production with a message naming the id and no settings", () => {
    for (const APP_ENV of ["test", "development"]) {
      const found = issues({ APP_ENV });
      expect(found).toHaveLength(1);
      expect(found[0]?.message).toContain(ART);
      expect(found[0]?.message).toContain("APP_ENV=production");
      expect(found[0]?.message).not.toContain("do-not-print-this-value");
    }
  });

  it("counts an unset APP_ENV as not production", () => {
    const { APP_ENV: _unset, ...rest } = productionEnvBase({ ZOHO_BOOKS_ORG_CONFIG: settings });
    const parsed = envSchema.safeParse(rest);
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    expect(parsed.error.issues.some((i) => i.path[0] === "ZOHO_BOOKS_ORG_CONFIG")).toBe(true);
  });

  it("accepts the id in production, and other settings on test", () => {
    expect(issues({ APP_ENV: "production" })).toEqual([]);
    expect(
      issues({ APP_ENV: "test", ZOHO_BOOKS_ORG_CONFIG: JSON.stringify({ x: "9000000000001" }) }),
    ).toEqual([]);
  });
});

describe("envSchema MARKETING_CONSENT_CARRY", () => {
  const carry = (value?: string) =>
    envSchema.safeParse(
      productionEnvBase(value === undefined ? {} : { MARKETING_CONSENT_CARRY: value }),
    );

  it("defaults to off, also when set but empty", () => {
    expect(carry().success && carry().data?.MARKETING_CONSENT_CARRY).toBe("off");
    expect(carry("  ").success && carry("  ").data?.MARKETING_CONSENT_CARRY).toBe("off");
  });

  it("accepts record and send, and refuses anything else", () => {
    expect(carry("record").success && carry("record").data?.MARKETING_CONSENT_CARRY).toBe("record");
    expect(carry("send").success && carry("send").data?.MARKETING_CONSENT_CARRY).toBe("send");
    expect(carry("on").success).toBe(false);
  });
});

describe("envSchema large-bid confirmation", () => {
  it("defaults to shadow mode, which needs no secret", () => {
    const parsed = envSchema.safeParse(productionEnvBase());
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.BID_LARGE_CONFIRM_MODE).toBe("shadow");
    expect(parsed.data.BID_LARGE_CONFIRM_SECRET).toBeUndefined();
  });

  it("will not start in enforce mode without the signing secret", () => {
    const parsed = envSchema.safeParse(productionEnvBase({ BID_LARGE_CONFIRM_MODE: "enforce" }));
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    expect(parsed.error.issues.map((i) => i.path.join("."))).toContain("BID_LARGE_CONFIRM_SECRET");
  });

  it("starts in enforce mode with a secret of 32 characters or more", () => {
    const ok = envSchema.safeParse(
      productionEnvBase({
        BID_LARGE_CONFIRM_MODE: "enforce",
        BID_LARGE_CONFIRM_SECRET: "k".repeat(32),
      }),
    );
    expect(ok.success).toBe(true);
    const short = envSchema.safeParse(
      productionEnvBase({ BID_LARGE_CONFIRM_MODE: "enforce", BID_LARGE_CONFIRM_SECRET: "short" }),
    );
    expect(short.success).toBe(false);
  });

  it("treats an empty secret as not set, and refuses an unknown mode", () => {
    const empty = envSchema.safeParse(productionEnvBase({ BID_LARGE_CONFIRM_SECRET: "" }));
    expect(empty.success).toBe(true);
    const unknown = envSchema.safeParse(productionEnvBase({ BID_LARGE_CONFIRM_MODE: "off" }));
    expect(unknown.success).toBe(false);
  });
});
