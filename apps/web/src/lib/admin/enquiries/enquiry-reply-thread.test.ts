import { answerableEnquiry, staffReply } from "@/components/admin/enquiries/enquiry.fixture";
import { ERASED_ENQUIRY } from "@auction/domain";
import { describe, expect, it } from "vitest";
import {
  composerView,
  latestClientMessage,
  newestMessageId,
  replyTextProblem,
  threadBanner,
  threadEntries,
} from "./enquiry-reply-thread";

const at = (iso: string) => ({ sentAt: iso });

describe("the thread", () => {
  it("merges both sides in the order they were written", () => {
    const enquiry = {
      ...answerableEnquiry,
      staffReplies: [staffReply({ id: "s1", sentAt: "2026-11-03T09:30:00.000Z" })],
    };
    // The client's reply is at 08:40, the answer at 09:30.
    expect(threadEntries(enquiry).map((entry) => [entry.side, entry.id])).toEqual([
      ["client", "r1"],
      ["staff", "s1"],
    ]);
    expect(newestMessageId(enquiry)).toBe("s1");
  });

  it("names the newest message as null for an empty thread", () => {
    expect(newestMessageId({ replies: [], staffReplies: [] })).toBeNull();
  });

  it("quotes the client's latest message, or their own enquiry before any reply", () => {
    expect(latestClientMessage(answerableEnquiry).text).toMatch(/Tuesday afternoon/);
    expect(latestClientMessage({ ...answerableEnquiry, replies: [] }).text).toMatch(/Inherited/);
  });
});

describe("the banner", () => {
  it("shows for the latest Not sent or Bounced reply", () => {
    expect(threadBanner([staffReply({ id: "a", status: "not_sent", canRetry: true })])).toEqual({
      kind: "not_sent",
      replyId: "a",
      canRetry: true,
    });
    expect(threadBanner([staffReply({ id: "a", status: "bounced" })])).toMatchObject({
      kind: "bounced",
    });
  });

  it("stays until a later reply is delivered, whatever happens in between", () => {
    const failed = staffReply({ id: "a", status: "bounced", ...at("2026-11-03T09:00:00.000Z") });
    const sending = staffReply({ id: "b", status: "sending", ...at("2026-11-03T10:00:00.000Z") });
    const delivered = staffReply({
      id: "c",
      status: "delivered",
      ...at("2026-11-03T11:00:00.000Z"),
    });
    expect(threadBanner([failed, sending])).toMatchObject({ replyId: "a" });
    expect(threadBanner([failed, delivered])).toBeNull();
    // A delivered reply from before the problem does not clear it.
    expect(
      threadBanner([{ ...delivered, sentAt: "2026-11-03T08:00:00.000Z" }, failed]),
    ).toMatchObject({ replyId: "a" });
  });

  it("is about the latest problem, not an older one", () => {
    const older = staffReply({ id: "a", status: "not_sent", ...at("2026-11-03T09:00:00.000Z") });
    const newer = staffReply({ id: "b", status: "bounced", ...at("2026-11-03T10:00:00.000Z") });
    expect(threadBanner([older, newer])).toMatchObject({ kind: "bounced", replyId: "b" });
  });

  it("does not show for delayed, blocked, sent or delivered replies", () => {
    for (const status of ["delayed", "blocked", "sent", "sending", "delivered"] as const) {
      expect(threadBanner([staffReply({ status })])).toBeNull();
    }
  });
});

describe("which face the composer shows", () => {
  const options = { canReopen: true };
  it("shows nothing at all while the feature is off", () => {
    expect(composerView({ ...answerableEnquiry, staffReplyAccess: "off" }, options)).toEqual({
      kind: "off",
    });
  });
  it("is view only without the right to reply, even on a closed enquiry", () => {
    expect(
      composerView(
        { ...answerableEnquiry, staffReplyAccess: "view_only", status: "closed" },
        options,
      ),
    ).toEqual({ kind: "view_only" });
  });
  it("is closed, with Reopen only when the person may reopen, and a spam flag", () => {
    const closed = {
      ...answerableEnquiry,
      status: "closed" as const,
      closeReason: "spam" as const,
    };
    expect(composerView(closed, options)).toEqual({ kind: "closed", canReopen: true, spam: true });
    expect(composerView(closed, { canReopen: false })).toMatchObject({ canReopen: false });
    expect(composerView({ ...closed, closeReason: "duplicate" }, options)).toMatchObject({
      spam: false,
    });
  });
  it("is erased for an erased enquiry, before anything about its status", () => {
    expect(
      composerView(
        { ...answerableEnquiry, email: ERASED_ENQUIRY.email, status: "closed" },
        options,
      ),
    ).toEqual({ kind: "erased" });
  });
  it("blocks the address when the enquiry says so, with or without an earlier reply", () => {
    expect(composerView({ ...answerableEnquiry, replyAddressBlocked: true }, options)).toEqual({
      kind: "blocked_address",
    });
    expect(composerView({ ...answerableEnquiry, replyAddressBlocked: true }, options)).toEqual({
      kind: "blocked_address",
    });
  });
  it("is closed, not blocked, for a closed enquiry whose address is blocked", () => {
    expect(
      composerView({ ...answerableEnquiry, status: "closed", replyAddressBlocked: true }, options)
        .kind,
    ).toBe("closed");
  });
  it("composes on a converted or waiting enquiry", () => {
    for (const status of ["new", "in_progress", "waiting_on_client", "converted"] as const) {
      expect(composerView({ ...answerableEnquiry, status }, options)).toEqual({ kind: "compose" });
    }
  });
});

describe("replyTextProblem", () => {
  it("refuses empty text, over 5,000 characters and control characters", () => {
    expect(replyTextProblem("  \n ")).toBe("Write a reply before sending.");
    expect(replyTextProblem("a".repeat(5001))).toBe("A reply is at most 5,000 characters.");
    expect(replyTextProblem("a".repeat(5000))).toBeNull();
    expect(replyTextProblem("bad\u0007text")).toMatch(/cannot be sent/);
    expect(replyTextProblem("Two\nlines\twith a tab")).toBeNull();
  });

  it("counts by character, not by UTF-16 unit", () => {
    expect(replyTextProblem("😀".repeat(5000))).toBeNull();
  });
});
