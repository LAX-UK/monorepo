import { MAX_REFERENCE_IDS, isValidMessageId } from "@auction/email";
import type { ReplyThreadState } from "@auction/persistence/interfaces";

/** The host Postmark puts after the id it returns when it makes a message's own Message-ID. */
const POSTMARK_MESSAGE_ID_HOST = "mtasv.net";

/** The Message-ID header of an email Postmark sent, from the id Postmark returned for it. */
export function postmarkRfcMessageId(providerMessageId: string | null | undefined): string | null {
  if (!providerMessageId) return null;
  const id = `<${providerMessageId}@${POSTMARK_MESSAGE_ID_HOST}>`;
  return isValidMessageId(id) ? id : null;
}

export type ReplyThreading = {
  /** One `<id@host>`: the client's latest message, or the acknowledgement when they have not written. */
  inReplyTo?: string;
  /** At most 10 ids: the acknowledgement first, then the thread oldest first, ending at `inReplyTo`. */
  references?: string[];
};

/**
 * The In-Reply-To and References of the next staff reply (SR7), from what is stored on the thread.
 * Every id is checked with `isValidMessageId` before it is used: the client's own Message-ID came
 * from their mail program, so one that is not a single well-formed id is left out, never repaired.
 * A thread with no usable id gets no threading headers; the email still goes.
 */
export function buildReplyThreading(thread: ReplyThreadState): ReplyThreading {
  const acknowledgement = postmarkRfcMessageId(thread.acknowledgementProviderMessageId);

  const chain: string[] = [];
  let latestClient: string | null = null;
  for (const message of thread.recent) {
    if (message.direction === "inbound") {
      if (isValidMessageId(message.rfcMessageId)) {
        chain.push(message.rfcMessageId);
        latestClient = message.rfcMessageId;
      }
    } else {
      const own = postmarkRfcMessageId(message.providerMessageId);
      if (own) chain.push(own);
    }
  }

  const inReplyTo = latestClient ?? acknowledgement;
  // The acknowledgement leads, then the thread as it happened, each id once. A longer thread
  // keeps the acknowledgement and the latest ids, so the chain still ends at the message answered.
  const head = acknowledgement ? [acknowledgement] : [];
  const tail = [...new Set(chain)].filter((id) => id !== acknowledgement);
  const references = [...head, ...tail.slice(-(MAX_REFERENCE_IDS - head.length))];

  return {
    ...(inReplyTo ? { inReplyTo } : {}),
    ...(references.length > 0 ? { references } : {}),
  };
}
