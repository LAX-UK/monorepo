/**
 * The smallest shared chunk webpack makes in the browser build, in bytes of source. Next's default
 * is 20 000: a module that several start-up chunks of one page use is pulled into a chunk of its own
 * only when the modules shared that way add up to at least this much. Below it webpack copies the
 * module into every chunk that needs it, so small shared modules (kit inputs, formatters, cookie and
 * analytics helpers) shipped two to four times on the same page. At 10 000 most of them get one
 * shared chunk; a lower value made small pages heavier again, because each extra start-up file is
 * compressed on its own. Measured in `docs/engineering/route-js-budgets.md`.
 */
export const SHARED_CHUNK_MIN_SIZE = 10_000;

type SplitChunksConfig = { optimization?: { splitChunks?: unknown } };

/**
 * Lowers the split threshold of a browser build's chunk plan to `minSize`. A build whose chunk plan
 * is switched off (development) is left as it is. Only where modules are grouped changes, never
 * which modules a page runs.
 */
export function lowerSharedChunkSize(
  config: SplitChunksConfig,
  minSize: number = SHARED_CHUNK_MIN_SIZE,
): void {
  const splitChunks = config.optimization?.splitChunks;
  if (!splitChunks || typeof splitChunks !== "object") return;
  (splitChunks as { minSize?: number }).minSize = minSize;
}
