import { createHash } from "node:crypto";
import { TEST_CLIENT_SECRET, TEST_DEK_KEY } from "@auction/accounting-zoho-books/testing";
import { describe, expect, it } from "vitest";
import {
  ZOHO_BOOKS_CONNECT_SCOPES,
  ZOHO_CONNECT_STATE_TTL_SECONDS,
} from "./zoho-books-connect.service.js";
import {
  ART_ORG,
  BID_ORG,
  REDIRECT_URI,
  buildConnectHarness,
  challengeOf,
  stateOf,
} from "./zoho-connect.test-support.js";

const USER = "staff-1";
const SESSION = "session-1";
const BID = "london_auction_xchange";
const ART = "london_art_exchange";

type Harness = ReturnType<typeof buildConnectHarness>;

async function consent(h: Harness, organizationId = BID_ORG, entity: string = BID) {
  const built = await h.service.buildConsentUrl({
    userId: USER,
    sessionId: SESSION,
    organizationId,
    entity,
  });
  if (!built.ok) throw new Error(`consent refused: ${built.code}`);
  return built.url;
}

/** Everything a token, a code, a state or a key could leak through. */
function secretsOf(h: Harness, extra: readonly string[]): string[] {
  return [
    ...h.zoho.issuedAccessTokens,
    ...h.zoho.issuedRefreshTokens,
    TEST_CLIENT_SECRET,
    TEST_DEK_KEY,
    ...extra,
  ];
}

describe("Books connect flow against a fake Zoho accounts host", () => {
  it("connects an organisation end to end and stores only the sealed refresh token", async () => {
    const h = buildConnectHarness();
    const url = await consent(h);
    const parsed = new URL(url);
    expect(`${parsed.origin}${parsed.pathname}`).toBe("https://accounts.zoho.eu/oauth/v2/auth");
    expect(parsed.searchParams.get("client_id")).toBe(h.config.clientId);
    expect(parsed.searchParams.get("redirect_uri")).toBe(REDIRECT_URI);
    expect(parsed.searchParams.get("access_type")).toBe("offline");
    expect(parsed.searchParams.get("scope")).toBe(ZOHO_BOOKS_CONNECT_SCOPES.join(","));
    expect(url).not.toContain(TEST_CLIENT_SECRET);

    const code = h.zoho.grantCode();
    const result = await h.service.complete({
      userId: USER,
      sessionId: SESSION,
      state: stateOf(url),
      code,
    });
    expect(result).toEqual({
      ok: true,
      organizationId: BID_ORG,
      organizationName: "Test Bid Organisation",
      entity: BID,
      replacedOrganizationIds: [],
    });

    const record = h.registry.records.get(BID_ORG);
    expect(record).toMatchObject({
      organizationName: "Test Bid Organisation",
      legalEntity: BID,
      connectedByUserId: USER,
    });
    const [refreshToken] = h.zoho.issuedRefreshTokens;
    expect(record?.refreshTokenSealed.startsWith("v1:")).toBe(true);
    expect(h.sealer.open(record?.refreshTokenSealed ?? "")).toBe(refreshToken);
    // No access token, code or plaintext refresh token is stored anywhere.
    const stored = JSON.stringify([...h.registry.records.values()]);
    for (const secret of [...h.zoho.issuedAccessTokens, refreshToken ?? "", code]) {
      expect(stored).not.toContain(secret);
    }
  });

  it("only ever talks to the EU accounts and Books hosts", async () => {
    const h = buildConnectHarness();
    const url = await consent(h);
    await h.service.complete({
      userId: USER,
      sessionId: SESSION,
      state: stateOf(url),
      code: h.zoho.grantCode(),
    });
    expect(h.zoho.requests.map((r) => new URL(r.url).host)).toEqual([
      "accounts.zoho.eu",
      "books.zoho.eu",
    ]);
  });

  it("writes no token, code, state or key to the logs, on success or on any failure", async () => {
    const h = buildConnectHarness({ appEnv: "test" });
    const sent: string[] = [];

    // success
    const ok = await consent(h);
    const okCode = h.zoho.grantCode();
    sent.push(stateOf(ok), okCode);
    await h.service.complete({
      userId: USER,
      sessionId: SESSION,
      state: stateOf(ok),
      code: okCode,
    });
    // wrong code, wrong person, replayed state, Art refused, bad input, unknown org
    const bad = await consent(h);
    sent.push(stateOf(bad), "1000.not-a-real-code.value");
    await h.service.complete({
      userId: USER,
      sessionId: SESSION,
      state: stateOf(bad),
      code: "1000.not-a-real-code.value",
    });
    const other = await consent(h);
    const otherCode = h.zoho.grantCode();
    sent.push(stateOf(other), otherCode);
    await h.service.complete({
      userId: "someone-else",
      sessionId: SESSION,
      state: stateOf(other),
      code: otherCode,
    });
    await h.service.complete({
      userId: USER,
      sessionId: SESSION,
      state: stateOf(ok),
      code: okCode,
    });
    await h.service.buildConsentUrl({
      userId: USER,
      sessionId: SESSION,
      organizationId: ART_ORG,
      entity: ART,
    });
    await h.service.buildConsentUrl({
      userId: USER,
      sessionId: SESSION,
      organizationId: "not-an-id",
      entity: BID,
    });
    const missing = await consent(h, "20199999999");
    sent.push(stateOf(missing));
    await h.service.complete({
      userId: USER,
      sessionId: SESSION,
      state: stateOf(missing),
      code: h.zoho.grantCode(),
    });
    h.registry.failing = true;
    const failing = await consent(h);
    sent.push(stateOf(failing));
    await h.service.complete({
      userId: USER,
      sessionId: SESSION,
      state: stateOf(failing),
      code: h.zoho.grantCode(),
    });

    expect(h.logger.entries.length).toBeGreaterThan(0);
    const logged = h.logger.dump();
    for (const secret of secretsOf(h, sent)) expect(logged).not.toContain(secret);
  });

  it("uses a state once, and a refused attempt still spends it", async () => {
    const h = buildConnectHarness();
    const url = await consent(h);
    const state = stateOf(url);
    const code = h.zoho.grantCode();
    expect((await h.service.complete({ userId: USER, sessionId: SESSION, state, code })).ok).toBe(
      true,
    );
    expect(
      await h.service.complete({
        userId: USER,
        sessionId: SESSION,
        state,
        code: h.zoho.grantCode(),
      }),
    ).toEqual({
      ok: false,
      code: "invalid_state",
    });

    const second = await consent(h);
    expect(
      await h.service.complete({
        userId: "someone-else",
        sessionId: SESSION,
        state: stateOf(second),
        code: h.zoho.grantCode(),
      }),
    ).toEqual({ ok: false, code: "invalid_state" });
    // The person it was meant for cannot use it afterwards either.
    expect(
      await h.service.complete({
        userId: USER,
        sessionId: SESSION,
        state: stateOf(second),
        code: h.zoho.grantCode(),
      }),
    ).toEqual({ ok: false, code: "invalid_state" });
  });

  it("expires a state after ten minutes", async () => {
    const h = buildConnectHarness();
    const url = await consent(h);
    await h.clock.advance(ZOHO_CONNECT_STATE_TTL_SECONDS * 1000 + 1);
    expect(
      await h.service.complete({
        userId: USER,
        sessionId: SESSION,
        state: stateOf(url),
        code: h.zoho.grantCode(),
      }),
    ).toEqual({ ok: false, code: "invalid_state" });
    expect(h.registry.records.size).toBe(0);
    expect(ZOHO_CONNECT_STATE_TTL_SECONDS).toBeLessThanOrEqual(600);
  });

  it("makes every state unguessable and different", async () => {
    const h = buildConnectHarness();
    const a = stateOf(await consent(h));
    const b = stateOf(await consent(h));
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).not.toBe(b);
  });

  it("stores nothing when Zoho refuses the code, or grants no refresh token", async () => {
    const refused = buildConnectHarness();
    const url = await consent(refused);
    expect(
      await refused.service.complete({
        userId: USER,
        sessionId: SESSION,
        state: stateOf(url),
        code: "1000.bogus.code",
      }),
    ).toEqual({ ok: false, code: "authorisation_refused" });
    expect(refused.registry.records.size).toBe(0);

    const online = buildConnectHarness({ withholdRefreshToken: true });
    const onlineUrl = await consent(online);
    expect(
      await online.service.complete({
        userId: USER,
        sessionId: SESSION,
        state: stateOf(onlineUrl),
        code: online.zoho.grantCode(),
      }),
    ).toEqual({ ok: false, code: "authorisation_refused" });
    expect(online.registry.records.size).toBe(0);
  });

  it("stores nothing when the authorising person has no access to that organisation", async () => {
    const h = buildConnectHarness();
    const url = await consent(h, "20199999999");
    expect(
      await h.service.complete({
        userId: USER,
        sessionId: SESSION,
        state: stateOf(url),
        code: h.zoho.grantCode(),
      }),
    ).toEqual({ ok: false, code: "organisation_not_available" });
    expect(h.registry.records.size).toBe(0);
  });

  it("reports a store that is down without keeping the connection", async () => {
    const h = buildConnectHarness();
    const url = await consent(h);
    h.registry.failing = true;
    expect(
      await h.service.complete({
        userId: USER,
        sessionId: SESSION,
        state: stateOf(url),
        code: h.zoho.grantCode(),
      }),
    ).toEqual({ ok: false, code: "store_unavailable" });
  });

  it("refuses malformed organisation ids and unknown entities before anything is stored", async () => {
    const h = buildConnectHarness();
    for (const [organizationId, entity] of [
      ["", BID],
      ["abc", BID],
      ["0020111816759", ART],
      ["20121345788; drop", BID],
      [BID_ORG, "somebody_else"],
    ] as const) {
      expect(
        await h.service.buildConsentUrl({
          userId: USER,
          sessionId: SESSION,
          organizationId,
          entity,
        }),
      ).toEqual({
        ok: false,
        code: "invalid_request",
      });
    }
    expect(h.states.entries.size).toBe(0);
  });

  it("asks Zoho for a PKCE S256 challenge and proves the verifier on the exchange", async () => {
    const h = buildConnectHarness({ newCodeVerifier: () => "verifier-1".repeat(5) });
    const url = await consent(h);
    const parsed = new URL(url);
    expect(parsed.searchParams.get("code_challenge_method")).toBe("S256");
    expect(challengeOf(url)).toBe(
      createHash("sha256").update("verifier-1".repeat(5)).digest("base64url"),
    );
    // The verifier itself is not in the link; it is kept with the state.
    expect(url).not.toContain("verifier-1");
    const result = await h.service.complete({
      userId: USER,
      sessionId: SESSION,
      state: stateOf(url),
      code: h.zoho.grantCode(challengeOf(url)),
    });
    expect(result.ok).toBe(true);
    const exchange = h.zoho.requests.find((r) => r.url.endsWith("/oauth/v2/token"));
    expect(new URLSearchParams(exchange?.body ?? "").get("code_verifier")).toBe(
      "verifier-1".repeat(5),
    );
  });

  it("refuses a code granted for a different PKCE challenge", async () => {
    const h = buildConnectHarness();
    const url = await consent(h);
    const result = await h.service.complete({
      userId: USER,
      sessionId: SESSION,
      state: stateOf(url),
      code: h.zoho.grantCode("someone-elses-challenge"),
    });
    expect(result).toEqual({ ok: false, code: "authorisation_refused" });
    expect(h.registry.records.size).toBe(0);
  });

  it("binds the state to the sign-in session as well as the person", async () => {
    const h = buildConnectHarness();
    const url = await consent(h);
    const code = h.zoho.grantCode(challengeOf(url));
    expect(
      await h.service.complete({
        userId: USER,
        sessionId: "session-2",
        state: stateOf(url),
        code,
      }),
    ).toEqual({ ok: false, code: "invalid_state" });
    expect(h.registry.records.size).toBe(0);
    // The state was spent by the attempt, so the right session cannot reuse it either.
    expect(
      await h.service.complete({ userId: USER, sessionId: SESSION, state: stateOf(url), code }),
    ).toEqual({ ok: false, code: "invalid_state" });
  });

  it("replaces another organisation connected for the same entity and reports it", async () => {
    const h = buildConnectHarness();
    h.registry.records.set("20000000001", {
      organizationId: "20000000001",
      organizationName: "Old",
      legalEntity: BID,
      connectedByUserId: USER,
      refreshTokenSealed: h.sealer.seal("old"),
    });
    const url = await consent(h);
    const result = await h.service.complete({
      userId: USER,
      sessionId: SESSION,
      state: stateOf(url),
      code: h.zoho.grantCode(challengeOf(url)),
    });
    expect(result).toMatchObject({ ok: true, replacedOrganizationIds: ["20000000001"] });
    expect([...h.registry.records.keys()]).toEqual([BID_ORG]);
  });

  it("names the staff member in every log line, on success and on refusal", async () => {
    const h = buildConnectHarness();
    const url = await consent(h);
    await h.service.complete({
      userId: USER,
      sessionId: SESSION,
      state: stateOf(url),
      code: h.zoho.grantCode(),
    });
    await h.service.buildConsentUrl({
      userId: USER,
      sessionId: SESSION,
      organizationId: "not-an-id",
      entity: BID,
    });
    await h.service.complete({ userId: USER, sessionId: SESSION, state: "", code: "" });
    await h.service.complete({ userId: USER, sessionId: SESSION, state: "gone", code: "c" });
    await h.service.disconnect({ organizationId: BID_ORG, actorUserId: USER });
    const failing = buildConnectHarness();
    failing.registry.disconnect = async () => {
      throw new Error("down");
    };
    await failing.service.disconnect({ organizationId: BID_ORG, actorUserId: USER });
    expect(h.logger.entries.length).toBeGreaterThanOrEqual(5);
    for (const entry of [...h.logger.entries, ...failing.logger.entries]) {
      expect(entry.fields.actorUserId).toBe(USER);
    }
  });

  it("disconnects an organisation", async () => {
    const h = buildConnectHarness();
    const url = await consent(h);
    await h.service.complete({
      userId: USER,
      sessionId: SESSION,
      state: stateOf(url),
      code: h.zoho.grantCode(),
    });
    expect(await h.service.disconnect({ organizationId: BID_ORG, actorUserId: USER })).toEqual({
      ok: true,
      removed: true,
    });
    expect(h.registry.records.size).toBe(0);
    expect(await h.service.disconnect({ organizationId: BID_ORG, actorUserId: USER })).toEqual({
      ok: true,
      removed: false,
    });
  });
});

describe("the Art organisation", () => {
  it.each(["test", "development", undefined])(
    "is refused on %s for either entity, before a state is stored or Zoho is asked",
    async (appEnv) => {
      const h = buildConnectHarness({ appEnv });
      for (const entity of [ART, BID]) {
        expect(
          await h.service.buildConsentUrl({
            userId: USER,
            sessionId: SESSION,
            organizationId: ART_ORG,
            entity,
          }),
        ).toEqual({ ok: false, code: "protected_organization" });
      }
      expect(h.states.entries.size).toBe(0);
      expect(h.zoho.requests).toHaveLength(0);
    },
  );

  it("is refused in production under the Bid entity, and accepted under London Art Exchange", async () => {
    const h = buildConnectHarness({ appEnv: "production" });
    expect(
      await h.service.buildConsentUrl({
        userId: USER,
        sessionId: SESSION,
        organizationId: ART_ORG,
        entity: BID,
      }),
    ).toEqual({ ok: false, code: "protected_organization" });
    const url = await consent(h, ART_ORG, ART);
    const result = await h.service.complete({
      userId: USER,
      sessionId: SESSION,
      state: stateOf(url),
      code: h.zoho.grantCode(),
    });
    expect(result).toMatchObject({ ok: true, organizationId: ART_ORG });
    expect(h.registry.records.get(ART_ORG)?.legalEntity).toBe(ART);
  });

  it("is checked again when the person returns, before the code is exchanged", async () => {
    const h = buildConnectHarness({ appEnv: "test" });
    // A state minted by something that skipped the first check.
    await h.states.put(
      "planted",
      { userId: USER, sessionId: SESSION, organizationId: ART_ORG, entity: ART },
      600,
    );
    expect(
      await h.service.complete({
        userId: USER,
        sessionId: SESSION,
        state: "planted",
        code: h.zoho.grantCode(),
      }),
    ).toEqual({ ok: false, code: "protected_organization" });
    expect(h.zoho.requests).toHaveLength(0);
    expect(h.registry.records.size).toBe(0);
  });

  it("accepts a non-Art organisation anywhere, under either entity", async () => {
    for (const appEnv of ["production", "test", "development"]) {
      for (const entity of [BID, ART]) {
        const h = buildConnectHarness({ appEnv });
        const url = await consent(h, BID_ORG, entity);
        expect(
          (
            await h.service.complete({
              userId: USER,
              sessionId: SESSION,
              state: stateOf(url),
              code: h.zoho.grantCode(),
            })
          ).ok,
        ).toBe(true);
      }
    }
  });
});
