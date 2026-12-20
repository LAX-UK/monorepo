import { type IncomingMessage, type Server, type ServerResponse, createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { InMemoryCallBudget } from "../call-budget.js";
import { ZohoBooksClient } from "../client.js";
import { createFetchTransport } from "../fetch-transport.js";
import { inProcessZohoBooksLimits } from "../limits.js";
import type { TransportRequest } from "../ports.js";
import { systemClock } from "../system-clock.js";
import {
  BID_ORG_ID,
  InMemoryTokenStore,
  SimulatedBooks,
  TEST_REFRESH_TOKEN,
  runDocumentPdfContract,
  testConfig,
  testOrgConfigs,
} from "../testing/index.js";
import { createZohoBooksAdapter } from "./index.js";

/** What the fake server answers instead of the simulated Books, when a test sets it. */
type Override = (request: TransportRequest) => {
  status: number;
  headers: Record<string, string>;
  bytes: Uint8Array;
};

/**
 * A real HTTP server on the loopback in front of the simulated Books, and the real fetch transport
 * and client talking to it over a socket: the binary read, the content-type and size checks and
 * the headers sent are exercised as they would be against Books, with nothing leaving the machine.
 */
describe("Books adapter over a fake HTTP server", () => {
  let server: Server;
  let port: number;
  let books: SimulatedBooks;
  let override: Override | undefined;
  const seen: TransportRequest[] = [];

  beforeAll(async () => {
    server = createServer((req, res) => {
      void serve(req, res);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    port = (server.address() as AddressInfo).port;
  });
  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  async function serve(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const body = Buffer.concat(chunks).toString("utf8");
    const request: TransportRequest = {
      method: req.method as TransportRequest["method"],
      url: `https://books.zoho.eu${req.url}`,
      headers: req.headers as Record<string, string>,
      ...(body ? { body } : {}),
    };
    seen.push(request);
    const isApi = req.url?.startsWith("/api/") ?? false;
    const answer = (isApi ? override?.(request) : undefined) ?? (await books.send(request));
    const bytes = "bytes" in answer && answer.bytes ? answer.bytes : Buffer.from(answer.body);
    res.writeHead(answer.status, {
      "content-length": bytes.byteLength,
      ...(answer.body ? { "content-type": "application/json" } : {}),
      ...answer.headers,
    });
    res.end(Buffer.from(bytes));
  }

  /** Sends to the local server whatever host the client was built to call. */
  const toLocalServer: typeof fetch = (input, init) => {
    const url = new URL(String(input));
    return fetch(`http://127.0.0.1:${port}${url.pathname}${url.search}`, init);
  };

  async function connect(config = testConfig()) {
    const orgs = testOrgConfigs();
    books = new SimulatedBooks(orgs);
    override = undefined;
    seen.length = 0;
    const client = new ZohoBooksClient({
      config,
      transport: createFetchTransport({
        maxResponseBytes: config.maxResponseBytes,
        fetchImpl: toLocalServer,
      }),
      tokenStore: new InMemoryTokenStore(),
      clock: systemClock,
      ...inProcessZohoBooksLimits(),
    });
    const organizationIds = Object.values(orgs).map((o) => o?.organizationId as string);
    for (const id of organizationIds) await client.registerRefreshToken(id, TEST_REFRESH_TOKEN);
    return { client, orgs, organizationIds };
  }

  runDocumentPdfContract({ describe, it, expect }, async () => {
    const { client, orgs, organizationIds } = await connect();
    const budget = new InMemoryCallBudget(systemClock, testConfig().dailyCallBudget);
    return {
      ports: createZohoBooksAdapter({
        api: client,
        orgs,
        budget,
        writes: { mode: "test_org", organizationIds },
      }),
      rehearsal: false,
    };
  });

  const PAGE = new TextEncoder().encode("%PDF-1.4\n%%EOF\n");
  const pdfAnswer = (bytes: Uint8Array, contentType = "application/pdf"): Override => {
    return () => ({ status: 200, headers: { "content-type": contentType }, bytes });
  };

  it("reads the PDF as bytes, asking for application/pdf", async () => {
    const { client } = await connect();
    override = pdfAnswer(PAGE);
    const result = await client.getPdf(BID_ORG_ID, "/invoices/1", { accept: "pdf" });
    expect(result).toEqual({ ok: true, value: { bytes: PAGE, contentType: "application/pdf" } });
    expect(seen.at(-1)?.headers.accept).toBe("application/pdf");
    expect(seen.at(-1)?.url).toContain("accept=pdf");
  });

  it("keeps every byte of a binary page, not only text", async () => {
    const { client } = await connect();
    const binary = Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x00, 0xff, 0xfe, 0x80, 0x0a]);
    override = pdfAnswer(binary);
    const result = await client.getPdf(BID_ORG_ID, "/invoices/1");
    expect(result.ok && Array.from(result.value.bytes)).toEqual(Array.from(binary));
  });

  it("refuses a page over the size limit", async () => {
    const { client } = await connect(testConfig({ maxPdfBytes: 8 }));
    override = pdfAnswer(PAGE);
    const result = await client.getPdf(BID_ORG_ID, "/invoices/1");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.certainty).toBe("unknown");
  });

  it("refuses an answer that is not a PDF", async () => {
    const { client } = await connect();
    override = pdfAnswer(new TextEncoder().encode("<html></html>"), "text/html");
    const result = await client.getPdf(BID_ORG_ID, "/invoices/1");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.certainty).toBe("unknown");
  });
});
