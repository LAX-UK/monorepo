import {
  type DeletionEligibilityProduct,
  type ProductDeletionEligibility,
  deletionEligibilityPath,
  productDeletionEligibilitySchema,
} from "@auction/identity-contracts";
import type { ProductDeletionEligibilityProbe } from "../services/account-deletion.ports.js";
import { identityMachineGet } from "./identity-machine-http.js";

export class ProductDeletionEligibilityUnavailableError extends Error {
  constructor(
    readonly product: DeletionEligibilityProduct,
    readonly code:
      | "not_configured"
      | "timeout"
      | "network"
      | "rejected"
      | "unavailable"
      | "invalid_response",
    readonly status?: number,
  ) {
    super(`product_deletion_eligibility_${code}`);
    this.name = "ProductDeletionEligibilityUnavailableError";
  }
}

export type HttpProductDeletionEligibilityProbeOptions = {
  /** Internal base URL of each product's API; a product with none cannot be asked. */
  baseUrls: Partial<Record<DeletionEligibilityProduct, string | undefined>>;
  clientId: string | undefined;
  clientSecret: string | undefined;
  timeoutMs: number;
  fetch?: typeof globalThis.fetch | undefined;
};

/**
 * Calls the same `/internal/identity/...` boundary the other product probes use, with the
 * shared Identity machine credentials. There is deliberately no retry: a person is waiting on
 * the answer, and "try again" is a better outcome for them than a long hang. A refusal, a slow
 * answer or a malformed body all reject, so deletion is never allowed on silence.
 */
export class HttpProductDeletionEligibilityProbe implements ProductDeletionEligibilityProbe {
  constructor(private readonly options: HttpProductDeletionEligibilityProbeOptions) {}

  async check(
    product: DeletionEligibilityProduct,
    subjectId: string,
  ): Promise<ProductDeletionEligibility> {
    const result = await identityMachineGet(
      {
        baseUrl: this.options.baseUrls[product],
        clientId: this.options.clientId,
        clientSecret: this.options.clientSecret,
        timeoutMs: this.options.timeoutMs,
        fetch: this.options.fetch,
      },
      deletionEligibilityPath(subjectId),
    );
    if (result.kind !== "response") {
      throw new ProductDeletionEligibilityUnavailableError(product, result.kind);
    }
    if (result.status < 200 || result.status >= 300) {
      throw new ProductDeletionEligibilityUnavailableError(
        product,
        result.status >= 500 ? "unavailable" : "rejected",
        result.status,
      );
    }
    const parsed = productDeletionEligibilitySchema.safeParse(result.body);
    // A product answering for another product would let one product's "clear" stand in for both.
    if (!parsed.success || parsed.data.product !== product) {
      throw new ProductDeletionEligibilityUnavailableError(product, "invalid_response");
    }
    return parsed.data;
  }
}
