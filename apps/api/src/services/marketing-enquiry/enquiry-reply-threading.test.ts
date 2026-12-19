import type { ReplyThreadState, ThreadMessageSummary } from "@auction/persistence/interfaces";
import { describe, expect, it } from "vitest";
import { buildReplyThreading, postmarkRfcMessageId } from "./enquiry-reply-threading.js";

const thread = (
  recent: ThreadMessageSummary[],
  acknowledgementProviderMessageId: string | null = "ack-uuid-1",
): ReplyThreadState => ({
  newestMessageId: recent.at(-1)?.id ?? null,
  recent,
  latestClientMessage: null,
  acknowledgementProviderMessageId,
});

const client = (id: string, rfcMessageId: string | null): ThreadMessageSummary => ({
  id,
  direction: "inbound",
  rfcMessageId,
  providerMessageId: null,
});
const staff = (id: string, providerMessageId: string | null): ThreadMessageSummary => ({
  id,
  direction: "outbound",
  rfcMessageId: null,
  providerMessageId,
});

describe("postmarkRfcMessageId", () => {
  it("makes the Message-ID Postmark gave the email", () => {
    expect(postmarkRfcMessageId("ack-uuid-1")).toBe("<ack-uuid-1@mtasv.net>");
  });

  it("is null for nothing, or an id that would not be one well-formed id", () => {
    expect(postmarkRfcMessageId(null)).toBeNull();
    expect(postmarkRfcMessageId("")).toBeNull();
    expect(postmarkRfcMessageId("a b")).toBeNull();
    expect(postmarkRfcMessageId("a>\r\nBcc: x@example.com")).toBeNull();
  });
});

describe("buildReplyThreading", () => {
  it("answers the client's latest message and references the thread from the acknowledgement", () => {
    const result = buildReplyThreading(
      thread([
        client("m1", "<c1@mail.example.com>"),
        staff("m2", "staff-uuid-1"),
        client("m3", "<c3@mail.example.com>"),
      ]),
    );
    expect(result.inReplyTo).toBe("<c3@mail.example.com>");
    expect(result.references).toEqual([
      "<ack-uuid-1@mtasv.net>",
      "<c1@mail.example.com>",
      "<staff-uuid-1@mtasv.net>",
      "<c3@mail.example.com>",
    ]);
  });

  it("falls back to the acknowledgement when the client has not written", () => {
    const result = buildReplyThreading(thread([]));
    expect(result).toEqual({
      inReplyTo: "<ack-uuid-1@mtasv.net>",
      references: ["<ack-uuid-1@mtasv.net>"],
    });
  });

  it("uses the latest stored client id when the newest client message has none", () => {
    const result = buildReplyThreading(
      thread([client("m1", "<c1@mail.example.com>"), client("m2", null)]),
    );
    expect(result.inReplyTo).toBe("<c1@mail.example.com>");
  });

  it("leaves out an id that is not one well-formed id, and never repairs it", () => {
    const result = buildReplyThreading(
      thread([
        client("m1", "<a@b.example>\r\nBcc: x@example.com"),
        client("m2", "<a@b.example> <c@d.example>"),
        client("m3", "plain@example.com"),
      ]),
    );
    expect(result.inReplyTo).toBe("<ack-uuid-1@mtasv.net>");
    expect(result.references).toEqual(["<ack-uuid-1@mtasv.net>"]);
  });

  it("gives no threading headers when nothing usable is stored", () => {
    expect(buildReplyThreading(thread([client("m1", null)], null))).toEqual({});
    expect(buildReplyThreading(thread([], null))).toEqual({});
  });

  it("keeps the acknowledgement and the latest ids when the thread is longer than ten", () => {
    const messages = Array.from({ length: 14 }, (_, i) =>
      client(`m${i}`, `<c${i}@mail.example.com>`),
    );
    const result = buildReplyThreading(thread(messages));
    expect(result.references).toHaveLength(10);
    expect(result.references?.[0]).toBe("<ack-uuid-1@mtasv.net>");
    expect(result.references?.at(-1)).toBe("<c13@mail.example.com>");
    expect(result.references?.[1]).toBe("<c5@mail.example.com>");
    expect(result.inReplyTo).toBe("<c13@mail.example.com>");
  });

  it("lists each id once", () => {
    const result = buildReplyThreading(
      thread([client("m1", "<c1@mail.example.com>"), client("m2", "<c1@mail.example.com>")]),
    );
    expect(result.references).toEqual(["<ack-uuid-1@mtasv.net>", "<c1@mail.example.com>"]);
  });
});
