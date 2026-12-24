import type { ReplyDraftView } from "@/lib/data/http/admin-enquiries.schema";
import { StaffTooltipProvider } from "@auction/staff-ui";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EnquiryStaffReplies, type EnquiryStaffRepliesProps } from "./enquiry-staff-replies";
import { answerableEnquiry, closedEnquiry } from "./enquiry.fixture";
import { PRESENCE_CHECK_MS } from "./use-reply-draft";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}));

const NOW = new Date("2026-11-03T12:00:00.000Z");
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();
const SAM = { userId: "u-sam", name: "Sam", savedAt: minutesAgo(2) };

const send = vi.fn();
const retry = vi.fn();
const save = vi.fn();
const read = vi.fn();

const view = (body: string | null, others: ReplyDraftView["others"] = []): ReplyDraftView => ({
  draft: body === null ? null : { body, savedAt: NOW.toISOString() },
  others,
});
const accepted = (body: string | null, others: ReplyDraftView["others"] = []) => ({
  ok: true as const,
  data: view(body, others),
});
const refused = (status: number) => ({ ok: false as const, error: "refused", status });

function renderComposer(
  props: Partial<EnquiryStaffRepliesProps> = {},
  enquiry = answerableEnquiry,
) {
  return render(
    <StaffTooltipProvider>
      <EnquiryStaffReplies
        enquiry={enquiry}
        now={NOW}
        viewerId="u-sofia"
        nameOf={(id) => (id === "u-sofia" ? "Sofia Okafor" : undefined)}
        canReopen
        reopening={false}
        onReopen={vi.fn()}
        api={{ send, retry } as unknown as EnquiryStaffRepliesProps["api"]}
        draftApi={{ save, read } as unknown as EnquiryStaffRepliesProps["draftApi"]}
        {...props}
      />
    </StaffTooltipProvider>,
  );
}

const box = () => screen.getByRole("textbox", { name: "Reply to Daniel" });
const typeReply = (text: string) => fireEvent.change(box(), { target: { value: text } });
const status = () => document.querySelector("[data-reply-draft-status]");
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: false });
  vi.setSystemTime(NOW);
  vi.clearAllMocks();
  Element.prototype.scrollIntoView = vi.fn();
  read.mockResolvedValue(accepted(null));
});
afterEach(() => vi.useRealTimers());

describe("the draft is kept as staff type", () => {
  it("shows nothing about a draft before anything is typed", () => {
    renderComposer();
    expect(status()).toBeNull();
    expect(document.querySelector("[data-reply-presence]")).toBeNull();
  });

  it("saves a second after typing stops and says Draft saved", async () => {
    save.mockResolvedValue(accepted("Hello Daniel"));
    renderComposer();
    typeReply("Hello Daniel");
    expect(status()).toHaveTextContent("Saving draft…");
    await wait(999);
    expect(save).not.toHaveBeenCalled();
    await wait(1);
    expect(save).toHaveBeenCalledWith(answerableEnquiry.id, "Hello Daniel");
    expect(status()).toHaveAttribute("data-reply-draft-status", "saved");
    expect(status()).toHaveTextContent("Draft saved");
  });

  it("opens with the draft that was kept, saved, in the box", () => {
    renderComposer({ replyDraft: view("Thursday works.") });
    expect(box()).toHaveValue("Thursday works.");
    expect(status()).toHaveTextContent("Draft saved");
    expect(save).not.toHaveBeenCalled();
  });

  it("says Draft not saved when saving fails, keeps the typing, and tries again by itself", async () => {
    save.mockResolvedValueOnce(refused(503)).mockResolvedValueOnce(accepted("Hello Daniel again"));
    renderComposer();
    typeReply("Hello Daniel");
    await wait(1000);
    expect(status()).toHaveAttribute("data-reply-draft-status", "not_saved");
    expect(status()).toHaveTextContent("Draft not saved");
    expect(document.querySelector("[data-reply-draft-note]")).toHaveTextContent(/Keep typing/);
    // Typing goes on: the box is not locked and the text is kept.
    expect(box()).not.toHaveAttribute("readonly");
    typeReply("Hello Daniel again");
    expect(box()).toHaveValue("Hello Daniel again");
    expect(status()).toHaveTextContent("Draft not saved");
    await wait(1000);
    expect(save).toHaveBeenLastCalledWith(answerableEnquiry.id, "Hello Daniel again");
    expect(status()).toHaveTextContent("Draft saved");
    expect(document.querySelector("[data-reply-draft-note]")).toBeNull();
  });

  it("retries on its own after a pause, with nothing more typed", async () => {
    save.mockResolvedValueOnce(refused(500)).mockResolvedValueOnce(accepted("Hello"));
    renderComposer();
    typeReply("Hello");
    await wait(1000);
    expect(status()).toHaveTextContent("Draft not saved");
    await wait(2000);
    expect(save).toHaveBeenCalledTimes(2);
    expect(status()).toHaveTextContent("Draft saved");
  });

  it("announces that a draft stopped saving, and when it saves again, not every save", async () => {
    save
      .mockResolvedValueOnce(accepted("a"))
      .mockResolvedValueOnce(refused(500))
      .mockResolvedValueOnce(accepted("ab"));
    renderComposer();
    const live = () => document.querySelector("[data-reply-draft-live]");
    typeReply("a");
    await wait(1000);
    expect(live()).toHaveTextContent("");
    typeReply("ab");
    await wait(1000);
    expect(live()).toHaveTextContent("Draft not saved");
    await wait(2000);
    expect(live()).toHaveTextContent("Draft saved");
  });

  it("saves what is pending when the confirmation opens, and starts clean after the send", async () => {
    save.mockResolvedValue(accepted("Hello Daniel"));
    send.mockResolvedValue({
      ok: true,
      data: { messageId: "m-1", outboxId: "o-1", status: "waiting_on_client", replayed: false },
    });
    renderComposer();
    typeReply("Hello Daniel");
    fireEvent.click(screen.getByRole("button", { name: "Send reply" }));
    await wait(0);
    expect(save).toHaveBeenCalledTimes(1);
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Send reply" }));
    await wait(0);
    expect(send).toHaveBeenCalledTimes(1);
    expect(box()).toHaveValue("");
    expect(status()).toBeNull();
    // The server deleted the draft when it queued the reply: nothing is saved for the empty box.
    await wait(10_000);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("keeps the draft when the thread changed and the person keeps editing", async () => {
    save.mockResolvedValue(accepted("Hello Daniel"));
    send.mockResolvedValue({
      ok: false,
      error: "changed",
      status: 409,
      errorCode: "thread_changed",
      meta: { newestMessageId: "r1" },
    });
    renderComposer();
    typeReply("Hello Daniel");
    fireEvent.click(screen.getByRole("button", { name: "Send reply" }));
    await wait(0);
    const confirm = screen.getByRole("dialog");
    fireEvent.click(within(confirm).getByRole("button", { name: "Send reply" }));
    await wait(0);
    const conflict = screen.getByRole("dialog", { name: "The thread changed" });
    fireEvent.click(within(conflict).getByRole("button", { name: "Keep editing" }));
    await wait(0);
    expect(box()).toHaveValue("Hello Daniel");
    expect(status()).toHaveTextContent("Draft saved");
  });
});

describe("another person is writing", () => {
  it("names them with when they last saved, and the box stays open for you", () => {
    renderComposer({ replyDraft: view(null, [SAM]) });
    expect(document.querySelector("[data-reply-presence]")).toHaveTextContent(
      "Sam is writing a reply · saved 2 minutes ago",
    );
    expect(box()).not.toHaveAttribute("readonly");
    expect(box()).not.toBeDisabled();
    expect(screen.getByRole("button", { name: "Send reply" })).toBeEnabled();
  });

  it("never shows a colleague's text", () => {
    renderComposer({ replyDraft: view(null, [SAM]) });
    expect(screen.queryByText(/Private words/)).toBeNull();
  });

  it("names two colleagues", () => {
    renderComposer({
      replyDraft: view(null, [SAM, { userId: "u-jo", name: "Jo", savedAt: minutesAgo(1) }]),
    });
    expect(document.querySelector("[data-reply-presence]")).toHaveTextContent(
      "Sam and Jo are writing a reply",
    );
  });

  it("learns of a colleague who starts later, and of one who stops, by checking in", async () => {
    read.mockResolvedValueOnce(accepted(null, [SAM])).mockResolvedValueOnce(accepted(null));
    renderComposer();
    expect(document.querySelector("[data-reply-presence]")).toBeNull();
    await wait(PRESENCE_CHECK_MS);
    expect(read).toHaveBeenCalledWith(answerableEnquiry.id);
    expect(document.querySelector("[data-reply-presence]")).toHaveTextContent("Sam is writing");
    await wait(PRESENCE_CHECK_MS);
    expect(document.querySelector("[data-reply-presence]")).toBeNull();
  });

  it("learns who else is writing from each save", async () => {
    save.mockResolvedValue(accepted("Hi", [SAM]));
    renderComposer();
    typeReply("Hi");
    await wait(1000);
    expect(document.querySelector("[data-reply-presence]")).toHaveTextContent("Sam is writing");
  });

  it("moves 'saved 2 minutes ago' on as time passes", async () => {
    read.mockResolvedValue(accepted(null, [SAM]));
    renderComposer({ replyDraft: view(null, [SAM]) });
    await wait(90_000);
    expect(document.querySelector("[data-reply-presence]")).toHaveTextContent(
      "saved 3 minutes ago",
    );
  });
});

describe("where there is no composer there is no draft", () => {
  it("does not save or check in on a closed enquiry", async () => {
    renderComposer({ replyDraft: view(null, [SAM]) }, {
      ...closedEnquiry,
      staffReplyAccess: "can_reply",
    } as never);
    await wait(PRESENCE_CHECK_MS * 2);
    expect(save).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
    expect(document.querySelector("[data-reply-presence]")).toBeNull();
  });

  it("does not check in for someone who may only read the thread", async () => {
    renderComposer({}, { ...answerableEnquiry, staffReplyAccess: "view_only" });
    await wait(PRESENCE_CHECK_MS * 2);
    expect(read).not.toHaveBeenCalled();
  });
});
