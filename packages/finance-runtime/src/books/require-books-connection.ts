import {
  type ZohoApi,
  ZohoAuthError,
  type ZohoTokenStore,
  zohoFail,
} from "@auction/accounting-zoho-books";

/**
 * `api` with every create and update refused, before any request is made, while the organisation
 * has no connection or its connection needs reconnecting. The refusal is a rejection (nothing was
 * sent) with a fixed reason, `zoho_books_auth_not_connected` or `zoho_books_auth_reauth_required`,
 * so the document waits in Finance › Accounting "Needs a person" with the reason beside it, and is
 * sent when staff reconnect the organisation and try again.
 *
 * The client's own token handling refuses the same cases, but it keeps using an access token it
 * already holds until that expires; this check reads the stored status on every write, so a
 * reconnect flag raised by another replica stops this one at once. Reads are left to the client.
 */
export function requireBooksConnection(api: ZohoApi, store: ZohoTokenStore): ZohoApi {
  const refusal = async (organizationId: string): Promise<ZohoAuthError | null> => {
    let stored: Awaited<ReturnType<ZohoTokenStore["load"]>>;
    try {
      stored = await store.load(organizationId);
    } catch {
      return new ZohoAuthError({ code: "token_store_unavailable" });
    }
    if (!stored) return new ZohoAuthError({ code: "not_connected" });
    if (stored.status === "needs_reauth") return new ZohoAuthError({ code: "reauth_required" });
    return null;
  };
  return {
    get: (organizationId, path, query, options) => api.get(organizationId, path, query, options),
    getPdf: (organizationId, path, query, options) =>
      api.getPdf(organizationId, path, query, options),
    post: async (organizationId, path, body, query, options) => {
      const refused = await refusal(organizationId);
      return refused ? zohoFail(refused) : api.post(organizationId, path, body, query, options);
    },
    put: async (organizationId, path, body, query, options) => {
      const refused = await refusal(organizationId);
      return refused ? zohoFail(refused) : api.put(organizationId, path, body, query, options);
    },
  };
}

/**
 * An `api` that sends nothing: every call is refused with `zoho_books_auth_client_not_configured`,
 * for a process that is bound to write to Books but has no Books client settings. Documents wait
 * with that reason instead of the process failing to start or sending without a sign-in.
 */
export function booksClientNotConfigured(): ZohoApi {
  const refused = () =>
    Promise.resolve(zohoFail(new ZohoAuthError({ code: "client_not_configured" })));
  return { get: refused, getPdf: refused, post: refused, put: refused };
}
