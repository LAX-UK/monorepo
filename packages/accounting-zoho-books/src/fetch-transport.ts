import type { TransportRequest, TransportResponse, ZohoTransport } from "./ports.js";

/**
 * The real transport, over `fetch`. It never follows a redirect (the token must not travel to a
 * host we did not choose) and refuses a body larger than `maxResponseBytes`. Never used in tests.
 */
export function createFetchTransport(options: {
  readonly maxResponseBytes: number;
  readonly fetchImpl?: typeof fetch;
}): ZohoTransport {
  const doFetch = options.fetchImpl ?? globalThis.fetch;
  return {
    async send(request: TransportRequest, signal: AbortSignal): Promise<TransportResponse> {
      const init: RequestInit = {
        method: request.method,
        headers: { ...request.headers },
        redirect: "manual",
        signal,
      };
      if (request.body !== undefined) init.body = request.body;
      const response = await doFetch(request.url, init);
      const limit = request.binary?.maxBytes ?? options.maxResponseBytes;
      const declared = Number(response.headers.get("content-length") ?? "0");
      if (declared > limit) {
        await response.body?.cancel();
        throw new Error("response_too_large");
      }
      const chunks = await readCapped(response, limit);
      const headers: Record<string, string> = {};
      response.headers.forEach((value, key) => {
        headers[key.toLowerCase()] = value;
      });
      return request.binary
        ? { status: response.status, headers, body: "", bytes: joinChunks(chunks) }
        : { status: response.status, headers, body: decodeChunks(chunks) };
    },
  };
}

async function readCapped(response: Response, maxBytes: number): Promise<Uint8Array[]> {
  if (!response.body) return [];
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error("response_too_large");
    }
    chunks.push(value);
  }
  return chunks;
}

function joinChunks(chunks: readonly Uint8Array[]): Uint8Array {
  const bytes = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0));
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

function decodeChunks(chunks: readonly Uint8Array[]): string {
  const decoder = new TextDecoder();
  return chunks.map((chunk) => decoder.decode(chunk, { stream: true })).join("") + decoder.decode();
}
