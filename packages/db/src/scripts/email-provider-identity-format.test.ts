import { describe, expect, it, vi } from "vitest";
import {
  CONSOLE_LABEL,
  FINGERPRINT_LENGTH,
  LOOKBACK_HOURS,
  type SentMessage,
  collectIdentity,
  conclusion,
  isFailure,
  renderIdentityReport,
  tokenFingerprint,
} from "./email-provider-identity-format.js";

const TOKEN = "11111111-2222-3333-4444-555555555555";
const messages: SentMessage[] = [
  { messageId: "id-a", createdAt: new Date("2026-12-19T10:05:00Z") },
  { messageId: "id-b", createdAt: new Date("2026-12-19T09:00:00Z") },
];

const reply = (status: number, body: unknown = {}) =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body }) as Response;

/** Routes by path: /server, then /messages/outbound/{id}/details per id. */
function mockFetch(server: Response, details: Record<string, Response>) {
  return vi.fn(async (url: string | URL | Request) => {
    const path = String(url);
    if (path.endsWith("/server")) return server;
    const id = path.split("/messages/outbound/")[1]?.split("/")[0] ?? "";
    return details[id] ?? reply(422, { ErrorCode: 701 });
  }) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
}
const live = reply(200, { Name: "LAX BID TEST", DeliveryType: "Live" });

describe("tokenFingerprint", () => {
  it("matches the shared known-answer vector", () => {
    expect(tokenFingerprint("known-answer-token")).toBe("62e8b199");
  });
  it("is FINGERPRINT_LENGTH hex characters and differs between tokens", () => {
    expect(tokenFingerprint(TOKEN)).toMatch(new RegExp(`^[0-9a-f]{${FINGERPRINT_LENGTH}}$`));
    expect(tokenFingerprint("a")).not.toBe(tokenFingerprint("b"));
  });
});

describe("collectIdentity", () => {
  it("looks up each id with GET only and reports the latest delivery event", async () => {
    const fetchMock = mockFetch(live, {
      "id-a": reply(200, {
        MessageEvents: [
          { Type: "Transient", ReceivedAt: "2026-12-19T10:05:10Z" },
          { Type: "Delivered", ReceivedAt: "2026-12-19T10:05:20Z" },
        ],
      }),
      "id-b": reply(200, { MessageEvents: [] }),
    });
    const data = await collectIdentity(TOKEN, messages, fetchMock);
    expect(data).toMatchObject({ serverName: "LAX BID TEST", deliveryType: "Live" });
    expect(data.messages.map((m) => m.outcome)).toEqual([
      { found: true, latestEvent: "Delivered" },
      { found: true, latestEvent: "none yet" },
    ]);
    expect(conclusion(data)).toBe("The app sends through this server.");
    for (const call of fetchMock.mock.calls as [string, RequestInit][]) {
      expect(call[0]).toMatch(
        /^https:\/\/api\.postmarkapp\.com\/(server|messages\/outbound\/id-[ab]\/details)$/,
      );
      expect(call[1]).not.toHaveProperty("method");
      expect(call[1]).not.toHaveProperty("body");
      expect(call[1].headers).toMatchObject({ "X-Postmark-Server-Token": TOKEN });
      expect(call[1].signal).toBeInstanceOf(AbortSignal);
    }
  });

  it("concludes a different server when no id is found, and mixed otherwise", async () => {
    const none = await collectIdentity(TOKEN, messages, mockFetch(live, {}));
    expect(none.serverName).toBe("LAX BID TEST");
    expect(none.problem).toBeUndefined();
    expect(conclusion(none)).toBe(
      "The app sends through a different Postmark server than the GitHub secret.",
    );
    const entity404 = await collectIdentity(
      TOKEN,
      messages,
      mockFetch(live, { "id-a": reply(404), "id-b": reply(404) }),
    );
    expect(conclusion(entity404)).toContain("different Postmark server");
    const mixed = await collectIdentity(
      TOKEN,
      messages,
      mockFetch(live, { "id-a": reply(200, {}) }),
    );
    expect(conclusion(mixed)).toContain("Mixed: 1 of 2");
  });

  it.each([
    [401, {}],
    [422, { ErrorCode: 10 }],
  ])("reports 'token refused' on /server %i and counts as a failure", async (status, body) => {
    const data = await collectIdentity(TOKEN, messages, mockFetch(reply(status, body), {}));
    expect(data.refusedStatus).toBe(status);
    expect(isFailure(data)).toBe(true);
    expect(renderIdentityReport(data)).toContain(`Token refused (HTTP ${status})`);
  });

  it("does not treat an unrelated 422 on /server as a refused token", async () => {
    const data = await collectIdentity(
      TOKEN,
      messages,
      mockFetch(reply(422, { ErrorCode: 300 }), {}),
    );
    expect(data.refusedStatus).toBeUndefined();
    expect(data.problem).toContain("422");
  });

  it("keeps the server name when a details lookup fails for another reason", async () => {
    const data = await collectIdentity(TOKEN, messages, mockFetch(live, { "id-a": reply(401) }));
    expect(data.refusedStatus).toBeUndefined();
    expect(data.serverName).toBe("LAX BID TEST");
    expect(data.problem).toContain("401");
    expect(isFailure(data)).toBe(true);
  });

  it("classifies console- ids without looking them up", async () => {
    const rows: SentMessage[] = [
      { messageId: "console-1", createdAt: new Date("2026-12-19T10:05:00Z") },
      { messageId: "console-2", createdAt: new Date("2026-12-19T09:00:00Z") },
    ];
    const fetchMock = mockFetch(live, {});
    const data = await collectIdentity(TOKEN, rows, fetchMock);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(conclusion(data)).toBe("The app is not sending through Postmark.");
    const report = renderIdentityReport(data);
    expect(report).toContain(CONSOLE_LABEL);
    expect(report).not.toContain("console-1");

    const mixed = await collectIdentity(
      TOKEN,
      [...rows, ...messages],
      mockFetch(live, { "id-a": reply(200, {}), "id-b": reply(200, {}) }),
    );
    expect(conclusion(mixed)).toBe(
      "The app sends through this server. 2 more rows were from the console provider and not sent to Postmark.",
    );
  });

  it("builds the empty conclusion from LOOKBACK_HOURS", () => {
    expect(conclusion({ fingerprint: "x", messages: [] })).toContain(
      `last ${LOOKBACK_HOURS} hours`,
    );
  });

  it("treats 5xx and network errors as failures", async () => {
    const five = await collectIdentity(TOKEN, messages, mockFetch(reply(503), {}));
    expect(five.problem).toContain("503");
    expect(isFailure(five)).toBe(true);
    const down = await collectIdentity(TOKEN, messages, (async () => {
      throw new Error("timed out");
    }) as unknown as typeof fetch);
    expect(isFailure(down)).toBe(true);
  });
});

describe("renderIdentityReport", () => {
  it("shows time only, never the token or message ids", async () => {
    const data = await collectIdentity(
      TOKEN,
      messages,
      mockFetch(live, { "id-a": reply(200, {}) }),
    );
    const report = renderIdentityReport(data);
    expect(report).not.toContain(TOKEN);
    expect(report).not.toContain("id-a");
    expect(report).toContain(tokenFingerprint(TOKEN));
    expect(report).toContain("| Delivery type | Live |");
    expect(report).toMatch(/\| \d{2}:\d{2} \w+ \| yes \| none yet \|/);
    expect(report).toMatch(/\| no \| - \|/);
  });
});
