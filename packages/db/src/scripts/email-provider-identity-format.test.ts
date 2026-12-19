import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  collectIdentity,
  isPostmarkTestToken,
  renderIdentityReport,
  tokenFingerprint,
} from "./email-provider-identity-format.js";

const TOKEN = "11111111-2222-3333-4444-555555555555";
const streams = { transactional: "outbound", broadcast: "broadcast" };

const reply = (status: number, body: unknown) =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body }) as Response;

function mockFetch(server: Response, list: Response) {
  return vi.fn(async (url: string | URL | Request) =>
    String(url).endsWith("/server") ? server : list,
  ) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
}

describe("tokenFingerprint", () => {
  it("is the first 8 hex characters of the SHA-256", () => {
    const expected = createHash("sha256").update(TOKEN).digest("hex").slice(0, 8);
    expect(tokenFingerprint(TOKEN)).toBe(expected);
    expect(tokenFingerprint(TOKEN)).toMatch(/^[0-9a-f]{8}$/);
  });
  it("differs between tokens", () => {
    expect(tokenFingerprint("a")).not.toBe(tokenFingerprint("b"));
  });
});

describe("isPostmarkTestToken", () => {
  it("matches only the documented test token", () => {
    expect(isPostmarkTestToken("POSTMARK_API_TEST")).toBe(true);
    expect(isPostmarkTestToken(TOKEN)).toBe(false);
  });
});

describe("collectIdentity", () => {
  it("reports server identity and stream existence, sending the token as a header only", async () => {
    const fetchMock = mockFetch(
      reply(200, { Name: "LAX BID TEST", ID: 123, DeliveryType: "Live" }),
      reply(200, { MessageStreams: [{ ID: "outbound" }] }),
    );
    const data = await collectIdentity(TOKEN, streams, fetchMock);
    expect(data).toMatchObject({
      serverName: "LAX BID TEST",
      serverId: "123",
      deliveryType: "Live",
    });
    expect(data.streams).toEqual([
      { role: "transactional", name: "outbound", exists: true },
      { role: "broadcast", name: "broadcast", exists: false },
    ]);
    const call = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(call[0]).toBe("https://api.postmarkapp.com/server");
    expect(call[1].headers).toMatchObject({
      Accept: "application/json",
      "X-Postmark-Server-Token": TOKEN,
    });
  });

  it.each([401, 422])("reports a refused token on %i", async (status) => {
    const data = await collectIdentity(
      TOKEN,
      streams,
      mockFetch(reply(status, {}), reply(status, {})),
    );
    expect(data.refusedStatus).toBe(status);
    expect(renderIdentityReport(data)).toContain(
      `Postmark refused the app's token (HTTP ${status})`,
    );
  });

  it("reports other failures plainly", async () => {
    const data = await collectIdentity(TOKEN, streams, mockFetch(reply(500, {}), reply(500, {})));
    expect(data.problem).toContain("500");
  });
});

describe("renderIdentityReport", () => {
  const ok = async (token: string, deliveryType = "Live") =>
    collectIdentity(
      token,
      streams,
      mockFetch(
        reply(200, { Name: "LAX BID TEST", ID: 7, DeliveryType: deliveryType }),
        reply(200, { MessageStreams: [{ ID: "outbound" }, { ID: "broadcast" }] }),
      ),
    );

  it("never prints the token and shows the fingerprint", async () => {
    const report = renderIdentityReport(await ok(TOKEN));
    expect(report).not.toContain(TOKEN);
    expect(report).toContain(tokenFingerprint(TOKEN));
    expect(report).toContain("| Token is Postmark's test token (POSTMARK_API_TEST) | no |");
    expect(report).toContain("| Server name | LAX BID TEST |");
    expect(report).toContain("| transactional | outbound | yes |");
  });

  it("warns for the test token and for a Sandbox server", async () => {
    expect(renderIdentityReport(await ok("POSTMARK_API_TEST"))).toContain(
      "test token. Mail is accepted",
    );
    expect(renderIdentityReport(await ok(TOKEN, "Sandbox"))).toContain("Sandbox mode");
  });
});
