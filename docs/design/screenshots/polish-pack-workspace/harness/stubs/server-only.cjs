// Server-only modules are not part of a browser picture; whatever is imported from one is a no-op.
module.exports = new Proxy(
  {},
  { get: (_t, key) => (key === "__esModule" ? false : () => undefined) },
);
