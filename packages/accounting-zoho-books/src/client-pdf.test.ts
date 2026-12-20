import { describe, expect, it } from "vitest";
import { TEST_ORG, createClientHarness, isApiRequest, zohoErrorReply } from "./testing/index.js";

const PDF = new TextEncoder().encode("%PDF-1.4\n% secret-looking-page-text\n%%EOF\n");
const pdfReply = (bytes: Uint8Array = PDF, contentType = "application/pdf") => ({
  status: 200,
  bytes,
  headers: { "content-type": contentType },
});

async function fetchPdf(
  reply: Parameters<ReturnType<typeof createClientHarness>["transport"]["enqueue"]>[0],
) {
  const h = createClientHarness();
  await h.connect();
  h.transport.enqueue(reply, isApiRequest);
  const result = await h.clock.settle(h.client.getPdf(TEST_ORG, "/invoices/42", { accept: "pdf" }));
  return { h, result };
}

describe("getPdf", () => {
  it("asks for a PDF, with a size limit, and returns the bytes", async () => {
    const { h, result } = await fetchPdf(pdfReply());
    expect(result).toEqual({ ok: true, value: { bytes: PDF, contentType: "application/pdf" } });
    const sent = h.transport.requests.find(isApiRequest);
    expect(sent?.headers.accept).toBe("application/pdf");
    expect(sent?.binary).toEqual({ maxBytes: h.config.maxPdfBytes });
    expect(sent?.url).toBe(
      `https://books.zoho.eu/api/v3/invoices/42?accept=pdf&organization_id=${TEST_ORG}`,
    );
  });

  it("accepts a content type with parameters", async () => {
    const { result } = await fetchPdf(pdfReply(PDF, "Application/PDF; charset=binary"));
    expect(result.ok).toBe(true);
  });

  it("never logs the bytes of the page", async () => {
    const { h } = await fetchPdf(pdfReply());
    expect(h.logger.dump()).not.toContain("secret-looking");
    const logged = h.logger.entries.find((e) => e.event === "zoho_books.response");
    expect(logged?.fields).toMatchObject({ status: 200, sizeBytes: PDF.byteLength });
    expect(logged?.fields).not.toHaveProperty("body");
  });

  it.each([
    [
      "JSON with a 200",
      {
        status: 200,
        bytes: new TextEncoder().encode('{"code":0}'),
        headers: { "content-type": "application/json" },
      },
    ],
    ["no content type", { status: 200, bytes: PDF, headers: {} }],
    ["an HTML page", pdfReply(PDF, "text/html")],
    ["an empty body", pdfReply(new Uint8Array())],
  ])("is unknown when Books answers %s", async (_name, reply) => {
    const { result } = await fetchPdf(reply);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.certainty).toBe("unknown");
  });

  it("reads a Zoho error sent with a 200 as the refusal it is", async () => {
    const { result } = await fetchPdf({
      status: 200,
      bytes: new TextEncoder().encode('{"code":4151,"message":"x"}'),
      headers: { "content-type": "application/json" },
    });
    expect(!result.ok && result.error.code).toBe("period_locked");
  });

  it("classifies a failure status like any other call", async () => {
    const { result } = await fetchPdf({
      status: 404,
      bytes: new TextEncoder().encode('{"code":1002,"message":"missing"}'),
      headers: { "content-type": "application/json" },
    });
    expect(!result.ok && result.error.kind).toBe("not_found");
  });

  it("refuses a reply over the limit as unknown", async () => {
    const h = createClientHarness({ config: { maxPdfBytes: 16 } });
    await h.connect();
    h.transport.enqueue(pdfReply(), isApiRequest);
    const result = await h.clock.settle(h.client.getPdf(TEST_ORG, "/invoices/42"));
    expect(!result.ok && result.error.code).toBe("response_too_large");
    expect(!result.ok && result.error.certainty).toBe("unknown");
  });

  it("retries a read like any GET", async () => {
    const h = createClientHarness();
    await h.connect();
    h.transport.enqueue(zohoErrorReply(503, 0), isApiRequest);
    h.transport.enqueue(pdfReply(), isApiRequest);
    const result = await h.clock.settle(h.client.getPdf(TEST_ORG, "/invoices/42"));
    expect(result.ok).toBe(true);
  });

  it("refuses a PDF request that is not a GET before sending", async () => {
    const h = createClientHarness();
    await h.connect();
    const result = await h.clock.settle(
      h.client.request({ organizationId: TEST_ORG, method: "POST", path: "/invoices", pdf: true }),
    );
    expect(!result.ok && result.error.code).toBe("pdf_needs_get");
    expect(h.transport.requests.filter(isApiRequest)).toHaveLength(0);
  });
});
