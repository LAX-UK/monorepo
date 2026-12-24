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
const SAM = { name: "Sam", savedAt: minutesAgo(2) };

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
    await wait(999);
    expect(save).not.toHaveBeenCalled();
    await wait(1);
    expect(save).toHaveBeenCalledWith(answerableEnquiry.id, "Hello Daniel");
    expect(status()).toHaveAttribute("data-reply-draft-status", "saved");
    expect(status()).toHaveTextContent("Draft saved");
  });

  it("keeps showing Draft saved while a quick save is on its way, and says Saving draft… only after a second", async () => {
    let release: (value: ReturnType<typeof accepted>) => void = () => {};
    save.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    renderComposer({ replyDraft: view("Hello") });
    typeReply("Hello again");
    await wait(1000);
    expect(save).toHaveBeenCalledTimes(1);
    expect(status()).toHaveTextContent("Draft saved");
    await wait(900);
    expect(status()).toHaveTextContent("Draft saved");
    await wait(100);
    expect(status()).toHaveAttribute("data-reply-draft-status", "saving");
    expect(status()).toHaveTextContent("Saving draft…");
    release(accepted("Hello again"));
    await wait(0);
    expect(status()).toHaveTextContent("Draft saved");
  });

  it("never shows Saving draft… for a save that is quicker than a second", async () => {
    save.mockImplementation(async () => accepted("Hello again"));
    renderComposer({ replyDraft: view("Hello") });
    const seen = new Set<string>();
    const watch = new MutationObserver(() => seen.add(status()?.textContent ?? ""));
    watch.observe(document.body, { subtree: true, childList: true, characterData: true });
    typeReply("Hello again");
    await wait(1500);
    watch.disconnect();
    expect(save).toHaveBeenCalledTimes(1);
    expect(status()).toHaveTextContent("Draft saved");
    expect([...seen].some((text) => text.includes("Saving"))).toBe(false);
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

describe("a send does not bring the draft back", () => {
  const queued = {
    ok: true,
    data: { messageId: "m-1", outboxId: "o-1", status: "waiting_on_client", replayed: false },
  };

  it("waits for a save still on its way before it sends, and nothing is saved after the send", async () => {
    const order: string[] = [];
    let release: (value: ReturnType<typeof accepted>) => void = () => {};
    save.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          order.push("save started");
          release = (value) => {
            order.push("save landed");
            resolve(value);
          };
        }),
    );
    send.mockImplementation(async () => {
      order.push("send");
      return queued;
    });
    renderComposer();
    typeReply("Hello Daniel");
    // The save goes out and is slow; the person opens the confirmation and sends meanwhile.
    await wait(1000);
    fireEvent.click(screen.getByRole("button", { name: "Send reply" }));
    await wait(0);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Send reply" }));
    await wait(50);
    expect(send).not.toHaveBeenCalled();
    release(accepted("Hello Daniel"));
    await wait(0);
    expect(send).toHaveBeenCalledTimes(1);
    expect(order).toEqual(["save started", "save landed", "send"]);
    // Whatever happens later, no save lands after the send.
    await wait(60_000);
    expect(save).toHaveBeenCalledTimes(1);
    expect(box()).toHaveValue("");
  });

  it("does not let text typed at the last moment save after the send began", async () => {
    save.mockResolvedValue(accepted("Hello Daniel"));
    send.mockResolvedValue(queued);
    renderComposer();
    typeReply("Hello Daniel");
    fireEvent.click(screen.getByRole("button", { name: "Send reply" }));
    await wait(0);
    expect(save).toHaveBeenCalledTimes(1);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Send reply" }));
    await wait(10_000);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("saves again when the send fails and the person goes on typing", async () => {
    save.mockResolvedValue(accepted("Hello Daniel"));
    send.mockResolvedValue({ ok: false, error: "down", status: 503 });
    renderComposer();
    typeReply("Hello Daniel");
    fireEvent.click(screen.getByRole("button", { name: "Send reply" }));
    await wait(0);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Send reply" }));
    await wait(0);
    typeReply("Hello Daniel, more");
    await wait(1000);
    expect(save).toHaveBeenLastCalledWith(answerableEnquiry.id, "Hello Daniel, more");
  });
});

describe("a draft the server refuses", () => {
  const refusedWith = (status: number, errorCode?: string) => ({
    ok: false as const,
    error: "refused",
    status,
    ...(errorCode ? { errorCode } : {}),
  });

  it("after lost access says so, and the composer turns view only with the text kept", async () => {
    save.mockResolvedValue(refusedWith(403));
    renderComposer();
    typeReply("Hello Daniel");
    await wait(1000);
    expect(screen.queryByRole("textbox", { name: "Reply to Daniel" })).toBeNull();
    expect(screen.getByText("You can no longer reply to this enquiry.")).toBeInTheDocument();
    expect(document.querySelector("[data-unsent-reply]")).toHaveValue("Hello Daniel");
    expect(document.querySelector("[data-reply-draft-note]")).toBeNull();
    await wait(120_000);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("on a closed enquiry says it was closed, with no promise to try again", async () => {
    save.mockResolvedValue(refusedWith(409, "enquiry_closed"));
    renderComposer();
    typeReply("Hello Daniel");
    await wait(1000);
    expect(screen.getByText("This enquiry was closed.")).toBeInTheDocument();
    expect(status()).toHaveTextContent("Draft not saved");
    expect(document.querySelector("[data-reply-draft-note]")).toBeNull();
    expect(box()).toHaveValue("Hello Daniel");
    await wait(120_000);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("on an erased enquiry says it was erased, with no promise to try again", async () => {
    save.mockResolvedValue(refusedWith(409, "enquiry_erased"));
    renderComposer();
    typeReply("Hello Daniel");
    await wait(1000);
    expect(screen.getByText("This enquiry was erased.")).toBeInTheDocument();
    expect(document.querySelector("[data-reply-draft-note]")).toBeNull();
  });

  it("when the text is too long says nothing extra: the field's own error covers it", async () => {
    save.mockResolvedValue(refusedWith(400));
    renderComposer();
    typeReply("Hello Daniel");
    await wait(1000);
    expect(status()).toHaveTextContent("Draft not saved");
    expect(document.querySelector("[data-reply-draft-note]")).toBeNull();
    expect(screen.queryByText(/no longer reply/)).toBeNull();
    expect(screen.queryByText(/was closed/)).toBeNull();
    await wait(120_000);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("promises a retry only for failures that are retried", async () => {
    save.mockResolvedValue(refusedWith(503));
    renderComposer();
    typeReply("Hello Daniel");
    await wait(1000);
    expect(document.querySelector("[data-reply-draft-note]")).toHaveTextContent(/try again/);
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

  it("keeps the box named by its label alone, with the presence line as a polite status", () => {
    renderComposer({ replyDraft: view(null, [SAM]) });
    expect(screen.getAllByText("Reply to Daniel")).toHaveLength(2);
    expect(box()).toHaveAccessibleName("Reply to Daniel");
    const line = document.querySelector("[data-reply-presence]");
    expect(line?.closest("output")).toHaveAttribute("aria-live", "polite");
    expect(box()).not.toHaveAccessibleName(/writing/);
    expect(box()).not.toHaveAccessibleDescription(/writing/);
  });

  it("keeps the status region in place when nobody else is writing", () => {
    renderComposer();
    expect(document.querySelector("output[aria-live=polite]")).toBeInTheDocument();
    expect(box()).toHaveAccessibleName("Reply to Daniel");
  });

  it("reserves a 20px row so the presence line does not move the label or the box", () => {
    const { unmount } = renderComposer({ replyDraft: view(null, [SAM]) });
    const row = document.querySelector("[data-reply-presence]")?.closest("output")?.parentElement;
    expect(row).toHaveClass("min-h-5", "items-center");
    expect(document.querySelector("[data-reply-presence]")).toHaveClass("flex", "leading-5");
    expect(document.querySelector("[data-reply-presence]")?.closest("output")).toHaveClass(
      "leading-5",
    );
    expect(row?.querySelector("label")).toHaveClass("leading-5");
    unmount();
    renderComposer();
    const empty = document.querySelector("output[aria-live=polite]")?.parentElement;
    expect(empty).toHaveClass("min-h-5");
    expect(empty?.querySelector("label")).toHaveClass("leading-5");
  });

  it("never shows a colleague's text", () => {
    renderComposer({ replyDraft: view(null, [SAM]) });
    expect(screen.queryByText(/Private words/)).toBeNull();
  });

  it("names two colleagues", () => {
    renderComposer({
      replyDraft: view(null, [SAM, { name: "Jo", savedAt: minutesAgo(1) }]),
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
