import type { IMarketingConsentRecorder } from "../services/interfaces/marketing-consent-recorder.js";

/** A recorder that does nothing, for route tests that do not look at consent records. */
export function noopMarketingConsentRecorder(): IMarketingConsentRecorder {
  return {
    record: async () => undefined,
    revokeAllFor: async () => 0,
  };
}
