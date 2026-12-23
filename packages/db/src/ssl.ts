export {
  buildPgConnectionConfig,
  buildPgPoolConfig,
  buildPgSslConfig,
  readPoolMax,
  attachPoolErrorHandlers,
  logPoolError,
  type PoolErrorReporter,
  type PoolErrorSource,
} from "@auction/identity-db/pg";
