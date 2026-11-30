import type { WorkerEnv } from "../env.js";
import type { S3ArchiveStoreConfig } from "./archive-store.js";
import {
  type SubjectExportListedProduct,
  listedSubjectExportProducts,
} from "./subject-export-settings.js";

export type SubjectExportConfig = {
  identityBaseUrl: string;
  /**
   * Where each product in SUBJECT_EXPORT_PRODUCTS answers. Only these are collected; LAX
   * Account is always collected, from Identity.
   */
  products: readonly { product: SubjectExportListedProduct; baseUrl: string }[];
  /** Identity: OAuth client credentials for the `subject_export` scope. */
  identityClient: { id: string; secret: string };
  /** Bid and Shop: the export client pair, sent with the scope header. */
  productClient: { id: string; secret: string };
  bucket: S3ArchiveStoreConfig;
};

function productBaseUrl(env: WorkerEnv, product: SubjectExportListedProduct): string | undefined {
  switch (product) {
    case "bid":
      return env.API_INTERNAL_BASE_URL;
    case "shop":
      return env.SHOP_API_INTERNAL_BASE_URL;
  }
}

/**
 * The settings for "Download my data", or null when none are set. The environment schema makes
 * the shared settings all-or-nothing and needs each listed product's address, so a partly set
 * deployment never starts; with none set the feature is off, requests wait in the queue and
 * nothing is collected.
 */
export function subjectExportConfigFromEnv(env: WorkerEnv): SubjectExportConfig | null {
  const products: { product: SubjectExportListedProduct; baseUrl: string }[] = [];
  for (const product of listedSubjectExportProducts(env)) {
    const baseUrl = productBaseUrl(env, product);
    if (!baseUrl) return null;
    products.push({ product, baseUrl });
  }
  const {
    IDENTITY_INTERNAL_BASE_URL: identityBaseUrl,
    SUBJECT_EXPORT_MACHINE_CLIENT_ID: identityClientId,
    SUBJECT_EXPORT_MACHINE_CLIENT_SECRET: identityClientSecret,
    IDENTITY_SUBJECT_EXPORT_CLIENT_ID: productClientId,
    IDENTITY_SUBJECT_EXPORT_CLIENT_SECRET: productClientSecret,
    SUBJECT_EXPORT_BUCKET: bucket,
    SUBJECT_EXPORT_REGION: region,
    SUBJECT_EXPORT_WRITE_ACCESS_KEY_ID: accessKeyId,
    SUBJECT_EXPORT_WRITE_SECRET_ACCESS_KEY: secretAccessKey,
  } = env;
  if (
    !identityBaseUrl ||
    !identityClientId ||
    !identityClientSecret ||
    !productClientId ||
    !productClientSecret ||
    !bucket ||
    !region ||
    !accessKeyId ||
    !secretAccessKey
  ) {
    return null;
  }
  return {
    identityBaseUrl,
    products,
    identityClient: { id: identityClientId, secret: identityClientSecret },
    productClient: { id: productClientId, secret: productClientSecret },
    bucket: {
      bucket,
      region,
      endpoint: env.SUBJECT_EXPORT_ENDPOINT,
      accessKeyId,
      secretAccessKey,
    },
  };
}
