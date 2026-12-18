import "server-only";

import { getServerApiBase } from "@/lib/data/http/hc-server";
import {
  ComposableServerRequestHeaders,
  deriveSsrOrigin,
  withBidApiBearer,
} from "@/lib/data/http/server-request-headers";
import { sendWithSsrKeyRetry } from "@/lib/data/http/ssr-key-retry.server";
import { currentVisitorIpHeaders } from "@/lib/http/visitor-ip.server";
import type { EnquirerOrganisation } from "@/lib/private-sales/enquiring-as";
import {
  type AboutLot,
  ContactDispatchError,
  type ContactDispatcher,
  type EnquiryDraft,
  type EnquiryPayload,
  type EnquiryReceipt,
} from "./contact-dispatcher";

const REQUEST_TIMEOUT_MS = 10_000;

/** Origin, the visitor's address and, when they are signed in, their session. */
async function requestHeaders(rejectedBearer?: string): Promise<Headers> {
  // The visitor's address, so the API limits them and not the web server every visitor shares.
  const [origin, clientAddress] = await Promise.all([deriveSsrOrigin(), currentVisitorIpHeaders()]);
  return new ComposableServerRequestHeaders([
    withBidApiBearer(rejectedBearer === undefined ? {} : { rejected: rejectedBearer }),
  ]).build({
    "content-type": "application/json",
    origin,
    ...clientAddress,
  });
}

async function send(method: "GET" | "POST", path: string, body?: unknown): Promise<Response> {
  let response: Response;
  try {
    const payload = body === undefined ? {} : { body: JSON.stringify(body) };
    response = await sendWithSsrKeyRetry({
      buildHeaders: requestHeaders,
      send: (headers) =>
        fetch(`${getServerApiBase()}${path}`, {
          method,
          headers,
          ...payload,
          cache: "no-store",
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        }),
    });
  } catch {
    throw new ContactDispatchError("The enquiry service could not be reached.");
  }
  if (response.ok) return response;
  const code = await response
    .json()
    .then((json: { code?: unknown }) => (typeof json.code === "string" ? json.code : undefined))
    .catch(() => undefined);
  throw new ContactDispatchError("The enquiry service refused the message.", response.status, code);
}

/** The named fields of the response's `data`, each empty when the API did not give it. */
async function readData<K extends string>(
  response: Response,
  keys: readonly K[],
): Promise<Record<K, string>> {
  const json = (await response.json().catch(() => null)) as {
    data?: Record<string, unknown>;
  } | null;
  const data = json?.data ?? {};
  return Object.fromEntries(
    keys.map((key) => [key, typeof data[key] === "string" ? data[key] : ""]),
  ) as Record<K, string>;
}

/** Sends each enquiry to the API, which stores it for the specialists. */
export const httpContactDispatcher: ContactDispatcher = {
  async dispatch(input: EnquiryPayload): Promise<EnquiryReceipt> {
    return readData(await send("POST", "/contact-enquiries", input), ["reference", "replyBy"]);
  },

  async startDraft(): Promise<EnquiryDraft> {
    return readData(await send("POST", "/contact-enquiries/drafts"), ["draftToken", "expiresAt"]);
  },

  async enquirableLot(lotId: string): Promise<AboutLot | null> {
    try {
      const response = await send("GET", `/contact-enquiries/lots/${encodeURIComponent(lotId)}`);
      const json = (await response.json().catch(() => null)) as {
        data?: { lot?: Partial<AboutLot> | null };
      } | null;
      const lot = json?.data?.lot;
      if (!lot || typeof lot.lotId !== "string" || typeof lot.title !== "string") return null;
      return {
        lotId: lot.lotId,
        lotNumber: typeof lot.lotNumber === "number" ? lot.lotNumber : null,
        title: lot.title,
        artistName: typeof lot.artistName === "string" ? lot.artistName : null,
        saleTitle: typeof lot.saleTitle === "string" ? lot.saleTitle : "",
        picturePath: typeof lot.picturePath === "string" ? lot.picturePath : null,
      };
    } catch {
      // A bad, stale or unreachable lot never blocks the form: it is a general enquiry.
      return null;
    }
  },

  async organisations(): Promise<EnquirerOrganisation[]> {
    const response = await send("GET", "/contact-enquiries/organisations");
    const json = (await response.json().catch(() => null)) as {
      data?: EnquirerOrganisation[];
    } | null;
    return Array.isArray(json?.data) ? json.data : [];
  },
};
