export { closeDb, createDb, createDbFromPool, type Database } from "./client.js";
export type { PoolErrorReporter, PoolErrorSource } from "./ssl.js";
export * from "./schema/index.js";
export { saleNotDeleted, lotNotDeleted, venueNotDeleted } from "./lib/soft-delete-filters.js";
export {
  publishUserRegistered,
  type PublishUserRegisteredInput,
  type PublishUserRegisteredOptions,
  type PublishUserRegisteredResult,
  type UserRegisteredSource,
} from "./services/publish-user-registered.js";
export {
  persistQrCodeScan,
  truncateIp,
  type QrCodeScanInput,
} from "./services/qr-code-scan.js";
export {
  DEMO_IMAGE_LONG_EDGE,
  DEMO_JPEG_QUALITY,
  DEMO_MEDIA_BASE_URL,
  DEMO_PORTRAIT_SOURCES,
  demoImageCatalogue,
  demoImageKey,
  demoImageUrl,
  demoPortraitUrl,
  type DemoImageEntry,
  type DemoImageKind,
} from "./seed/demo/demo-images.js";
export {
  assertDemoSeedDatabase,
  demoSeedRefusal,
  MARK_DEMO_SEED_TARGET_SQL,
} from "./seed/shared/demo-seed-target.js";
export {
  type SeedTarget,
  type SeedTargetEnv,
  assertSeedEnvironment,
  assertSeedTarget,
  isLocalSeedAddress,
  seedTargetEnvFromProcess,
} from "./seed/shared/seed-target-guard.js";
export { liftZohoCampaignsOptOut } from "./services/lift-zoho-campaigns-opt-out.js";
