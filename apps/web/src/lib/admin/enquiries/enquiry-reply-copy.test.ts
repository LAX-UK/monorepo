import { describe, expect, it } from "vitest";
import {
  REPLY_COPY,
  REPLY_STATUS_COPY,
  replyFailureText,
  replyStatusAnnouncement,
  replyStatusPresentation,
} from "./enquiry-reply-copy";

describe("replyFailureText", () => {
  it("says the generic line for a kind that cannot happen on that path", () => {
    expect(replyFailureText({ kind: "retry_not_allowed" }, "send")).toBe(
      "Your reply was not sent. Your text is kept.",
    );
    expect(replyFailureText({ kind: "validation" }, "retry")).toBe(
      "That reply could not be sent again. Try again in a moment.",
    );
  });

  it("keeps validation inline in the composer, and says retry_not_allowed on Try again", () => {
    expect(replyFailureText({ kind: "validation" }, "send")).toBeNull();
    expect(replyFailureText({ kind: "retry_not_allowed" }, "retry")).toBe(
      "That reply can't be sent again.",
    );
  });
});

describe("replyStatusAnnouncement", () => {
  it("speaks exactly for the statuses flagged to announce", () => {
    for (const [status, copy] of Object.entries(REPLY_STATUS_COPY)) {
      const said = replyStatusAnnouncement(status as keyof typeof REPLY_STATUS_COPY, "Alex");
      expect(said !== null).toBe(copy.announce);
    }
    expect(replyStatusAnnouncement("bounced", "Alex")).toBe(REPLY_COPY.banner.bouncedTitle("Alex"));
    expect(replyStatusAnnouncement("not_sent", null)).toBe(REPLY_COPY.banner.notSentTitle(null));
  });
});

describe("replyStatusPresentation", () => {
  const facts = (over: Partial<Parameters<typeof replyStatusPresentation>[1]> = {}) => ({
    addressBlocked: true,
    newest: true,
    reportedAsSpam: false,
    ...over,
  });

  it("names spam only for a reply with its own complaint, wherever it sits", () => {
    expect(
      replyStatusPresentation("delivered", facts({ reportedAsSpam: true, newest: false })).detail,
    ).toMatch(/reported it as spam/);
  });

  it("is neutral for a block without a complaint, on the newest reply only", () => {
    expect(replyStatusPresentation("delivered", facts()).detail).toBe(
      "Replies to this address are now blocked.",
    );
    expect(replyStatusPresentation("delivered", facts({ newest: false })).detail).toBeNull();
  });

  it("says nothing extra when the address is not blocked, or the reply was not delivered", () => {
    expect(
      replyStatusPresentation("delivered", facts({ addressBlocked: false })).detail,
    ).toBeNull();
    expect(replyStatusPresentation("bounced", facts({ reportedAsSpam: true })).detail).toBeNull();
  });
});
