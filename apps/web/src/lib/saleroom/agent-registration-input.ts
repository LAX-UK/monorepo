import { errorCopy } from "@/lib/forms/error-copy";
import { parsePoundsToPence } from "@auction/ui/lib/money";

/** What the buyer-agent "Register to bid" form holds while it is being filled in. */
export type AgentRegistrationDraft = {
  entityId: string;
  /** The typed bid limit in major units ("50000", "50,000.50"); blank for no cap. */
  bidLimit: string;
};

export type AgentRegistrationField = keyof AgentRegistrationDraft;

export type AgentRegistrationErrors = Partial<Record<AgentRegistrationField, string>>;

export type AgentRegistrationResult =
  | {
      ok: true;
      entityId: string;
      /** Whole minor units; null when left blank. */
      bidLimitPence: number | null;
    }
  | { ok: false; errors: AgentRegistrationErrors };

export const AGENT_REGISTRATION_ERRORS = {
  entityMissing: errorCopy.requiredChoice("the account you are bidding as"),
  bidLimitInvalid: "Enter the maximum hammer as a number, like 50000, or leave it blank",
  bidLimitTooPrecise: "Enter the maximum hammer with no more than 2 decimal places",
  bidLimitNotPositive: "Enter a maximum hammer above 0, or leave it blank",
} as const;

function parseBidLimit(raw: string): { error: string } | { pence: number | null } {
  const parsed = parsePoundsToPence(raw);
  if (!parsed.ok) {
    if (parsed.reason === "empty") return { pence: null };
    return {
      error:
        parsed.reason === "too_precise"
          ? AGENT_REGISTRATION_ERRORS.bidLimitTooPrecise
          : AGENT_REGISTRATION_ERRORS.bidLimitInvalid,
    };
  }
  if (parsed.pence <= 0) return { error: AGENT_REGISTRATION_ERRORS.bidLimitNotPositive };
  return { pence: parsed.pence };
}

/**
 * Checks the form before it is sent. Every invalid field gets its own sentence, which the field
 * shows under itself and the error summary repeats word for word.
 */
export function validateAgentRegistration(draft: AgentRegistrationDraft): AgentRegistrationResult {
  const errors: AgentRegistrationErrors = {};
  if (!draft.entityId) errors.entityId = AGENT_REGISTRATION_ERRORS.entityMissing;
  const limit = parseBidLimit(draft.bidLimit);
  if ("error" in limit) errors.bidLimit = limit.error;
  if (errors.entityId || errors.bidLimit || !("pence" in limit)) return { ok: false, errors };
  return { ok: true, entityId: draft.entityId, bidLimitPence: limit.pence };
}

/** The API takes the cap in major units; pence stay whole until this last step. */
export function bidLimitForApi(pence: number): number {
  return pence / 100;
}
