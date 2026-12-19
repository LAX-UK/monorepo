import {
  type IEmailSender,
  PermanentSendError,
  type TemplateName,
  type TemplateVarsByName,
  checkedInReplyTo,
  checkedReferences,
  emailAttachments,
  emailProductFor,
  renderEmail,
  storedEmailAttachments,
} from "@auction/email";
import postmark from "postmark";
import { fromForProduct } from "../alerts/sender-from.js";

type PostmarkEmailSenderOptions = {
  serverToken: string;
  from: string;
  /** Each product's From address; a product without an entry uses `from`. */
  fromByProduct?: Readonly<Record<string, string>> | undefined;
  replyTo?: string | undefined;
  transactionalStream: string;
  broadcastStream: string;
  /**
   * LAX's document storage, read for attachments an email names by key (a stored invoice copy).
   * Without it, an email that names one is not sent (it is retried, never sent without its file).
   */
  storedFiles?: StoredFileReader | undefined;
};

/** Reads one stored file's bytes, up to a size; null when there is no such file. */
export type StoredFileReader = {
  getObjectBytes(key: string, maxBytes: number): Promise<Buffer | null>;
};

/** Postmark's own limit for all attachments together is 10 MB; one stored copy stays well under. */
const MAX_STORED_ATTACHMENT_BYTES = 10 * 1024 * 1024;

/** One plain address: no spaces, brackets, commas or semicolons that could name a second one. */
const THREAD_REPLY_TO = /^[^\s<>,;]+@[^\s<>,;]+$/;
/** The staff answer to an enquiry; its Reply-To is the thread's address or the send fails. */
const ENQUIRY_REPLY_TEMPLATE = "bid-enquiry-reply";

export class PostmarkEmailSender implements IEmailSender {
  private readonly client: postmark.ServerClient;

  constructor(private readonly opts: PostmarkEmailSenderOptions) {
    this.client = new postmark.ServerClient(opts.serverToken);
  }

  /** The stored files the email names, read now; one that cannot be read stops the send. */
  private async readStoredAttachments<T extends TemplateName>(
    template: T,
    vars: TemplateVarsByName[T],
  ) {
    const stored = storedEmailAttachments(template, vars);
    if (stored.length === 0) return [];
    const files = this.opts.storedFiles;
    if (!files) throw new Error("stored_email_attachment_unreadable");
    return Promise.all(
      stored.map(async (file) => {
        const bytes = await files.getObjectBytes(file.storageKey, MAX_STORED_ATTACHMENT_BYTES);
        if (!bytes || bytes.length === 0) throw new Error("stored_email_attachment_missing");
        return {
          name: file.filename,
          contentType: file.contentType,
          contentBase64: bytes.toString("base64"),
        };
      }),
    );
  }

  async send<T extends TemplateName>(payload: {
    outboxId: string;
    template: T;
    to: string;
    vars: TemplateVarsByName[T];
    stream: "transactional" | "broadcast";
    flaggedAddress: boolean;
    userId?: string | null;
  }): Promise<{ messageId: string }> {
    const rendered = await renderEmail(payload.template, payload.vars);
    const unsubscribeUrl = unsubscribeUrlFromVars(payload.vars);
    const unsubscribeToken = postmarkMetadataUnsubscribeToken(unsubscribeUrl);
    const message: postmark.Message = {
      From: fromForProduct(
        emailProductFor(payload.template, payload.vars),
        this.opts.fromByProduct,
        this.opts.from,
      ),
      To: payload.to,
      Subject: rendered.subject,
      HtmlBody: rendered.html,
      TextBody: rendered.text,
      MessageStream:
        payload.stream === "broadcast" ? this.opts.broadcastStream : this.opts.transactionalStream,
      Tag: payload.template,
      Metadata: {
        outboxId: payload.outboxId,
        template: payload.template,
        ...(payload.userId ? { userId: payload.userId } : {}),
        ...(payload.flaggedAddress ? { flagged_address: "true" } : {}),
        ...(unsubscribeToken ? { unsubscribe_token: unsubscribeToken } : {}),
      },
    };
    const attachments = [
      ...emailAttachments(payload.template, payload.vars),
      ...(await this.readStoredAttachments(payload.template, payload.vars)),
    ];
    if (attachments.length > 0) {
      message.Attachments = attachments.map((file) => ({
        Name: file.name,
        Content: file.contentBase64,
        ContentType: file.contentType,
        ContentID: null,
      }));
    }
    // A thread's own reply address (enquiry replies by email) wins over the sender-wide Reply-To.
    const threadReplyTo = stringVar(payload.vars, "replyTo");
    const threadReplyToValid = threadReplyTo !== null && THREAD_REPLY_TO.test(threadReplyTo);
    if (payload.template === ENQUIRY_REPLY_TEMPLATE) {
      // A staff answer must come back to its thread (SR17). With no valid thread address the
      // client's answer would reach a shared inbox, so the send fails instead of falling back.
      if (!threadReplyToValid) throw new PermanentSendError("enquiry_reply_thread_address_invalid");
      message.ReplyTo = threadReplyTo;
    } else if (threadReplyToValid) {
      message.ReplyTo = threadReplyTo;
    } else if (this.opts.replyTo) {
      message.ReplyTo = this.opts.replyTo;
    }
    const headers: { Name: string; Value: string }[] = [];
    // Threading headers come from stored mail, so only well-formed message ids reach a header.
    // A value that fails the check is left out; the email still goes, ungrouped by mail clients.
    const inReplyTo = checkedInReplyTo(unknownVar(payload.vars, "inReplyTo"));
    if (inReplyTo) headers.push({ Name: "In-Reply-To", Value: inReplyTo });
    const references = checkedReferences(unknownVar(payload.vars, "references"));
    if (references) headers.push({ Name: "References", Value: references });
    // The address a mail client POSTs to for one-click unsubscribe; by default the link in the body.
    const oneClickUrl = stringVar(payload.vars, "listUnsubscribeUrl") ?? unsubscribeUrl;
    if (oneClickUrl) {
      headers.push(
        { Name: "List-Unsubscribe", Value: `<${oneClickUrl}>` },
        { Name: "List-Unsubscribe-Post", Value: "List-Unsubscribe=One-Click" },
      );
    }
    if (headers.length > 0) message.Headers = headers;
    const result = await this.client.sendEmail(message);
    return { messageId: result.MessageID };
  }
}

function unknownVar(vars: unknown, key: string): unknown {
  if (!vars || typeof vars !== "object") return undefined;
  return (vars as Record<string, unknown>)[key];
}

function stringVar(vars: unknown, key: string): string | null {
  const value = unknownVar(vars, key);
  return typeof value === "string" ? value : null;
}

function unsubscribeUrlFromVars(vars: unknown): string | null {
  return stringVar(vars, "unsubscribeUrl");
}

const POSTMARK_METADATA_VALUE_MAX_LEN = 80;

function tokenFromUrl(url: string): string | null {
  try {
    return new URL(url).searchParams.get("t");
  } catch {
    return null;
  }
}

/** Postmark metadata values are limited to 80 characters. */
export function postmarkMetadataUnsubscribeToken(unsubscribeUrl: string | null): string | null {
  if (!unsubscribeUrl) return null;
  const token = tokenFromUrl(unsubscribeUrl);
  if (!token || token.length > POSTMARK_METADATA_VALUE_MAX_LEN) return null;
  return token;
}

export class ConsoleEmailSender implements IEmailSender {
  async send<T extends TemplateName>(payload: {
    outboxId: string;
    template: T;
    to: string;
    vars: TemplateVarsByName[T];
    stream: "transactional" | "broadcast";
    flaggedAddress: boolean;
  }): Promise<{ messageId: string }> {
    const rendered = await renderEmail(payload.template, payload.vars);
    console.info("[email:send]", {
      outboxId: payload.outboxId,
      template: payload.template,
      to: payload.to,
      stream: payload.stream,
      flaggedAddress: payload.flaggedAddress,
      subject: rendered.subject,
      preview: rendered.text.slice(0, 200),
    });
    return { messageId: `console-${payload.outboxId}` };
  }
}
