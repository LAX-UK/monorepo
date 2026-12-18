import type { EnquiryStaffReply, EnquiryView } from "@/lib/data/http/admin-enquiries.schema";
import { StaffTooltipProvider } from "@auction/staff-ui";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EnquiryStaffReplies, type EnquiryStaffRepliesProps } from "./enquiry-staff-replies";
import { answerableEnquiry, staffReply } from "./enquiry.fixture";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }),
}));

const NEWEST_CLIENT_REPLY = "r1";
const send = vi.fn();
const retry = vi.fn();

const queued = (messageId = "11111111-1111-4111-8111-111111111111") => ({
  ok: true as const,
  data: { messageId, outboxId: "o-1", status: "waiting_on_client", replayed: false },
});
const refused = (
  status: number | undefined,
  errorCode?: string,
  meta?: Record<string, unknown>,
) => ({
  ok: false as const,
  error: "refused",
  ...(status !== undefined ? { status } : {}),
  ...(errorCode ? { errorCode } : {}),
  ...(meta ? { meta } : {}),
});

function renderReplies(props: Partial<EnquiryStaffRepliesProps> = {}, enquiry = answerableEnquiry) {
  const base: EnquiryStaffRepliesProps = {
    enquiry,
    now: new Date("2026-11-03T12:00:00.000Z"),
    viewerId: "u-sofia",
    nameOf: (id) => (id === "u-sofia" ? "Sofia Okafor" : id === "u-tom" ? "Tom Reid" : undefined),
    canReopen: true,
    reopening: false,
    onReopen: vi.fn(),
    api: { send, retry } as unknown as EnquiryStaffRepliesProps["api"],
    ...props,
  };
  const ui = (p: EnquiryStaffRepliesProps) => (
    <StaffTooltipProvider>
      <EnquiryStaffReplies {...p} />
    </StaffTooltipProvider>
  );
  const view = render(ui(base));
  return {
    ...view,
    rerenderWith: (next: Partial<EnquiryStaffRepliesProps>) =>
      view.rerender(ui({ ...base, ...next })),
  };
}

/**
 * A page that, like the real one, is given new props when `router.refresh()` is called: the
 * refresh mock swaps in what the server would now return.
 */
function renderRefreshing(initial: EnquiryView, refreshed: EnquiryView) {
  let setEnquiry: (next: EnquiryView) => void = () => {};
  refresh.mockImplementation(() => setEnquiry(refreshed));
  function Page() {
    const [enquiry, set] = useState(initial);
    setEnquiry = set;
    return (
      <StaffTooltipProvider>
        <EnquiryStaffReplies
          enquiry={enquiry}
          now={new Date("2026-11-03T12:00:00.000Z")}
          viewerId="u-sofia"
          nameOf={(id) => (id === "u-sofia" ? "Sofia Okafor" : undefined)}
          canReopen
          reopening={false}
          onReopen={vi.fn()}
          api={{ send, retry } as unknown as EnquiryStaffRepliesProps["api"]}
        />
      </StaffTooltipProvider>
    );
  }
  return render(<Page />);
}

const box = () => screen.getByRole("textbox", { name: "Reply to Daniel" });
const typeReply = (text: string) => fireEvent.change(box(), { target: { value: text } });

beforeEach(() => {
  vi.clearAllMocks();
  Element.prototype.scrollIntoView = vi.fn();
  send.mockResolvedValue(queued());
  retry.mockResolvedValue(queued());
});

describe("the thread", () => {
  it("puts the client left and staff right, each saying who, which way and when", () => {
    renderReplies({}, { ...answerableEnquiry, staffReplies: [staffReply()] });
    const client = document.querySelector('[data-thread-message="reply-r1"]');
    const staff = document.querySelector(`[data-thread-message^="staff-"]`);
    expect(client).toHaveAttribute("data-thread-align", "start");
    expect(staff).toHaveAttribute("data-thread-align", "end");
    expect(within(client as HTMLElement).getByText("Daniel Price")).toBeInTheDocument();
    expect(within(client as HTMLElement).getByText("via email")).toBeInTheDocument();
    expect(within(staff as HTMLElement).getByText("Sofia Okafor (you)")).toBeInTheDocument();
    expect(within(staff as HTMLElement).getByText("emailed to the client")).toBeInTheDocument();
    expect(within(staff as HTMLElement).getByText(/Tuesday at 2pm is booked/)).toBeInTheDocument();
    expect(staff?.querySelector("time")).not.toBeNull();
  });

  it("names a colleague, and a former staff member", () => {
    renderReplies(
      {},
      {
        ...answerableEnquiry,
        staffReplies: [
          staffReply({ id: "a", sentByUserId: "u-tom" }),
          staffReply({ id: "b", sentByUserId: "u-gone", sentAt: "2026-11-03T10:00:00.000Z" }),
        ],
      },
    );
    expect(screen.getByText("Tom Reid")).toBeInTheDocument();
    expect(screen.getByText("Former staff member")).toBeInTheDocument();
  });

  it("says so when there is nothing yet", () => {
    renderReplies({}, { ...answerableEnquiry, replies: [], awaitingReplySince: null });
    expect(screen.getByText("No replies yet.")).toBeInTheDocument();
  });
});

describe("the state of each reply: words and an icon, never colour alone", () => {
  const cases: Array<[EnquiryStaffReply["status"], string]> = [
    ["sending", "Sending"],
    ["sent", "Sent"],
    ["delivered", "Delivered"],
    ["delayed", "Delayed. Postmark is still trying."],
    ["bounced", "Bounced"],
    ["blocked", "Not sent: this address bounced before."],
    ["not_sent", "Not sent"],
  ];
  for (const [status, words] of cases) {
    it(`${status}: says "${words}" with an icon, as plain text and not an alert`, () => {
      renderReplies({}, { ...answerableEnquiry, staffReplies: [staffReply({ status })] });
      const shown = document.querySelector(`[data-reply-status="${status}"]`) as HTMLElement;
      expect(within(shown).getByText(words)).toBeInTheDocument();
      expect(shown.querySelector("svg[aria-hidden='true']")).not.toBeNull();
      expect(shown.getAttribute("role")).toBeNull();
      expect(within(shown).getByText("Email status:")).toHaveClass("sr-only");
    });
  }

  it("shows no alert for any number of old Bounced or Not sent replies", () => {
    renderReplies(
      {},
      {
        ...answerableEnquiry,
        staffReplies: [
          staffReply({ id: "a", status: "bounced", sentAt: "2026-11-03T08:50:00.000Z" }),
          staffReply({ id: "b", status: "not_sent", sentAt: "2026-11-03T09:00:00.000Z" }),
        ],
      },
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says Bounced on the message and the phone advice only once, in the banner", () => {
    renderReplies({}, { ...answerableEnquiry, staffReplies: [staffReply({ status: "bounced" })] });
    const status = document.querySelector('[data-reply-status="bounced"]') as HTMLElement;
    expect(within(status).queryByText(/Phone the client/)).toBeNull();
    expect(within(status).queryByRole("button")).toBeNull();
    expect(screen.getAllByText("This email bounced. Phone the client instead.")).toHaveLength(1);
  });

  it("offers Try again on Not sent only when the API says it would be accepted", () => {
    const { unmount } = renderReplies(
      {},
      { ...answerableEnquiry, staffReplies: [staffReply({ status: "not_sent", canRetry: false })] },
    );
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    unmount();
    renderReplies(
      {},
      { ...answerableEnquiry, staffReplies: [staffReply({ status: "not_sent", canRetry: true })] },
    );
    // One Try again, on the message; the banner above does not repeat it.
    expect(screen.getAllByRole("button", { name: "Try again" })).toHaveLength(1);
    const banner = document.querySelector('[data-reply-banner="not_sent"]') as HTMLElement;
    expect(within(banner).queryByRole("button")).toBeNull();
    expect(document.querySelector('[data-reply-status="not_sent"] button')).toHaveTextContent(
      "Try again",
    );
  });

  it("sends the reply again from its Try again button and refreshes the thread", async () => {
    renderReplies(
      {},
      {
        ...answerableEnquiry,
        staffReplies: [staffReply({ id: "s-9", status: "not_sent", canRetry: true })],
      },
    );
    const inMessage = document.querySelector('[data-reply-status="not_sent"]') as HTMLElement;
    fireEvent.click(within(inMessage).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(retry).toHaveBeenCalledWith(answerableEnquiry.id, "s-9"));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("says why Try again failed and keeps the thread", async () => {
    retry.mockResolvedValue(refused(429, "rate_limited"));
    renderReplies(
      {},
      { ...answerableEnquiry, staffReplies: [staffReply({ status: "not_sent", canRetry: true })] },
    );
    const inMessage = document.querySelector('[data-reply-status="not_sent"]') as HTMLElement;
    fireEvent.click(within(inMessage).getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Too many replies. Wait a few minutes.")).toBeInTheDocument();
  });

  it("says that reply can't be sent again, without suggesting another try, on a 409 reply_not_retryable", async () => {
    retry.mockResolvedValue(refused(409, "reply_not_retryable"));
    renderReplies(
      {},
      { ...answerableEnquiry, staffReplies: [staffReply({ status: "not_sent", canRetry: true })] },
    );
    const inMessage = document.querySelector('[data-reply-status="not_sent"]') as HTMLElement;
    fireEvent.click(within(inMessage).getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("That reply can't be sent again.")).toBeInTheDocument();
    expect(screen.queryByText(/Try again in a moment/)).toBeNull();
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("says Delivered once, and under it that the client reported spam when that reply has a complaint", () => {
    renderReplies(
      {},
      {
        ...answerableEnquiry,
        replyAddressBlocked: true,
        staffReplies: [staffReply({ status: "delivered", reportedAsSpam: true })],
      },
    );
    const status = document.querySelector('[data-reply-status="delivered"]') as HTMLElement;
    expect(within(status).getAllByText(/Delivered/)).toHaveLength(1);
    expect(
      within(status).getByText("The client reported it as spam; their address is now blocked."),
    ).toBeInTheDocument();
    expect(within(status).queryByText("Replies to this address are now blocked.")).toBeNull();
  });

  it("does not say spam when the address was blocked by a hard bounce from another email", () => {
    // replyAddressBlocked is the address's state; this reply's own reports hold no complaint.
    renderReplies(
      {},
      {
        ...answerableEnquiry,
        replyAddressBlocked: true,
        staffReplies: [staffReply({ status: "delivered", reportedAsSpam: false })],
      },
    );
    const status = document.querySelector('[data-reply-status="delivered"]') as HTMLElement;
    expect(
      within(status).getByText("Replies to this address are now blocked."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/reported it as spam/)).toBeNull();
  });

  it("does not say spam when the address was blocked by hand", () => {
    renderReplies(
      {},
      {
        ...answerableEnquiry,
        replyAddressBlocked: true,
        staffReplies: [staffReply({ status: "delivered" })],
      },
    );
    expect(screen.getByText("Replies to this address are now blocked.")).toBeInTheDocument();
    expect(screen.queryByText(/spam/)).toBeNull();
  });

  it("says nothing of a past complaint once the address is no longer blocked", () => {
    renderReplies(
      {},
      {
        ...answerableEnquiry,
        replyAddressBlocked: false,
        staffReplies: [staffReply({ status: "delivered", reportedAsSpam: true })],
      },
    );
    expect(screen.queryByText(/spam|now blocked/)).toBeNull();
  });

  it("tells a blocked address under the newest reply only", () => {
    renderReplies(
      {},
      {
        ...answerableEnquiry,
        replyAddressBlocked: true,
        staffReplies: [
          staffReply({ id: "a", status: "delivered", sentAt: "2026-11-03T09:00:00.000Z" }),
          staffReply({ id: "b", status: "delivered", sentAt: "2026-11-03T10:00:00.000Z" }),
        ],
      },
    );
    expect(screen.getAllByText("Replies to this address are now blocked.")).toHaveLength(1);
  });
});

describe("the banner on the thread", () => {
  it("shows for a reply that was not sent and points to Try again on the message when it can be", () => {
    renderReplies(
      {},
      { ...answerableEnquiry, staffReplies: [staffReply({ status: "not_sent", canRetry: true })] },
    );
    const banner = document.querySelector('[data-reply-banner="not_sent"]') as HTMLElement;
    expect(within(banner).getByText("The last reply to Daniel was not sent")).toBeInTheDocument();
    expect(
      within(banner).getByText("Try again on the message below, or phone the client."),
    ).toBeInTheDocument();
  });

  it("shows for a bounce and tells them to phone", () => {
    renderReplies({}, { ...answerableEnquiry, staffReplies: [staffReply({ status: "bounced" })] });
    const banner = document.querySelector('[data-reply-banner="bounced"]') as HTMLElement;
    expect(within(banner).getByText("The last reply to Daniel bounced")).toBeInTheDocument();
    expect(
      within(banner).getByText("This email bounced. Phone the client instead."),
    ).toBeInTheDocument();
  });

  it("just says to phone when a reply that was not sent cannot be tried again", () => {
    renderReplies(
      {},
      { ...answerableEnquiry, staffReplies: [staffReply({ status: "not_sent", canRetry: false })] },
    );
    const banner = document.querySelector('[data-reply-banner="not_sent"]') as HTMLElement;
    expect(within(banner).getByText("Phone the client.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("is gone once a later reply is delivered", () => {
    renderReplies(
      {},
      {
        ...answerableEnquiry,
        staffReplies: [
          staffReply({ id: "a", status: "bounced", sentAt: "2026-11-03T09:00:00.000Z" }),
          staffReply({ id: "b", status: "delivered", sentAt: "2026-11-03T10:00:00.000Z" }),
        ],
      },
    );
    expect(document.querySelector("[data-reply-banner]")).toBeNull();
  });
});

describe("the composer", () => {
  it("is labelled with the client's first name, with its hint, and says who it goes to", () => {
    renderReplies();
    expect(box()).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Reply" })).toBeInTheDocument();
    expect(
      screen.getByText("Plain text. Your signature and our footer are added."),
    ).toBeInTheDocument();
    expect(screen.getByText("To")).toBeInTheDocument();
    expect(
      screen.getByText(/daniel\.price@example\.com \(the address on this enquiry\)/),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Sends as lax bid. Their answer comes back to this thread."),
    ).toBeInTheDocument();
  });

  it("says the shortcut opens the confirmation, with Ctrl off a Mac", async () => {
    renderReplies();
    const hint = (await screen.findByText("to review")).parentElement as HTMLElement;
    await waitFor(() => expect(hint).toHaveTextContent("Ctrl"));
    expect(hint).toHaveTextContent("↵");
    expect(screen.queryByText("to send")).toBeNull();
  });

  it("shows the Command key on a Mac, detected after the page has mounted", async () => {
    const platform = vi.spyOn(window.navigator, "platform", "get").mockReturnValue("MacIntel");
    try {
      renderReplies();
      const hint = (await screen.findByText("to review")).parentElement as HTMLElement;
      expect(hint).toHaveTextContent("⌘");
      expect(hint).not.toHaveTextContent("Ctrl");
    } finally {
      platform.mockRestore();
    }
  });

  it("shows the counter from 4,500, tied to the box with the hint by aria-describedby", () => {
    renderReplies();
    expect(document.querySelector("[data-reply-counter]")).toBeNull();
    typeReply("a".repeat(4499));
    expect(document.querySelector("[data-reply-counter]")).toBeNull();
    typeReply("a".repeat(4500));
    const counter = document.querySelector("[data-reply-counter]") as HTMLElement;
    expect(counter).toHaveTextContent("4,500 / 5,000");
    const described = (box().getAttribute("aria-describedby") ?? "").split(" ");
    expect(described).toContain(counter.id);
    const hint = screen.getByText("Plain text. Your signature and our footer are added.");
    expect(described).toContain(hint.id);
  });

  it("marks the field invalid and the counter in words once over 5,000", () => {
    renderReplies();
    typeReply("a".repeat(5001));
    expect(box()).toHaveAttribute("aria-invalid", "true");
    expect(document.querySelector("[data-reply-counter]")).toHaveTextContent("5,001 / 5,000");
  });

  it("checks the text inline before asking to confirm", () => {
    renderReplies();
    fireEvent.click(screen.getByRole("button", { name: "Send reply" }));
    expect(screen.getByText("Write a reply before sending.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(box().getAttribute("aria-describedby")).toContain(
      screen.getByText("Write a reply before sending.").closest("div")?.id ?? "missing",
    );
    typeReply("a".repeat(5001));
    fireEvent.click(screen.getByRole("button", { name: "Send reply" }));
    expect(screen.getByText("A reply is at most 5,000 characters.")).toBeInTheDocument();
    expect(send).not.toHaveBeenCalled();
  });

  it("previews the email as the client will see it, read only", () => {
    renderReplies();
    typeReply("Tuesday at 2pm is fine.\nSee https://lax.bid/lot/blue.");
    const toggle = screen.getByRole("button", { name: "Preview" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    const preview = document.querySelector("[data-reply-preview]") as HTMLElement;
    expect(within(preview).getByText("Hello Daniel,")).toBeInTheDocument();
    expect(within(preview).getByText(/Tuesday at 2pm is fine\./)).toBeInTheDocument();
    expect(within(preview).getByText(/Client services, lax bid/).textContent).toBe(
      "SofiaClient services, lax bid",
    );
    expect(within(preview).getByText(/On 3 Nov you wrote:/)).toBeInTheDocument();
    expect(within(preview).getByText(/Tuesday afternoon works for a viewing/)).toBeInTheDocument();
    expect(within(preview).queryByRole("link")).toBeNull();
    expect(within(preview).queryByRole("textbox")).toBeNull();
    expect(screen.getByRole("button", { name: "Hide preview" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(send).not.toHaveBeenCalled();
  });

  it("sends nothing without the confirmation: Send reply and Ctrl+Enter both open it", async () => {
    renderReplies();
    typeReply("Tuesday at 2pm is fine.");
    fireEvent.click(screen.getByRole("button", { name: "Send reply" }));
    let dialog = await screen.findByRole("dialog", { name: "Send this reply?" });
    expect(send).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep editing" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(box()).toHaveValue("Tuesday at 2pm is fine.");

    fireEvent.keyDown(box(), { key: "Enter", ctrlKey: true });
    dialog = await screen.findByRole("dialog", { name: "Send this reply?" });
    expect(send).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep editing" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.keyDown(box(), { key: "Enter", metaKey: true });
    await screen.findByRole("dialog", { name: "Send this reply?" });
    expect(send).not.toHaveBeenCalled();
  });

  it("confirms who gets it, under which subject, and where the enquiry moves", async () => {
    renderReplies();
    typeReply("Tuesday at 2pm is fine.");
    fireEvent.click(screen.getByRole("button", { name: "Send reply" }));
    const dialog = await screen.findByRole("dialog", { name: "Send this reply?" });
    expect(
      within(dialog).getByText(/Daniel Price, daniel\.price@example\.com/),
    ).toBeInTheDocument();
    expect(within(dialog).getByText("Re: Your enquiry (E-1042)")).toBeInTheDocument();
    expect(within(dialog).getByText("The enquiry moves to Waiting on client.")).toBeInTheDocument();
  });

  it("says a converted enquiry stays converted", async () => {
    renderReplies({}, { ...answerableEnquiry, status: "converted" });
    typeReply("A word.");
    fireEvent.click(screen.getByRole("button", { name: "Send reply" }));
    const dialog = await screen.findByRole("dialog", { name: "Send this reply?" });
    expect(within(dialog).getByText("The enquiry stays Converted.")).toBeInTheDocument();
  });

  it("is blocked when the address is, even before the first reply, with Send disabled and Ctrl+Enter inert", async () => {
    renderReplies({}, { ...answerableEnquiry, staffReplies: [], replyAddressBlocked: true });
    expect(
      screen.getByText("Replies to this address are blocked; phone the client."),
    ).toBeInTheDocument();
    typeReply("Hello again.");
    const sendButton = screen.getByRole("button", { name: "Send reply" });
    expect(sendButton).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(sendButton);
    fireEvent.keyDown(box(), { key: "Enter", ctrlKey: true });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(send).not.toHaveBeenCalled();
  });
});

describe("sending", () => {
  async function sendReply(text = "Tuesday at 2pm is fine.") {
    typeReply(text);
    fireEvent.click(screen.getByRole("button", { name: "Send reply" }));
    const dialog = await screen.findByRole("dialog", { name: "Send this reply?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Send reply" }));
  }

  it("sends the text with a message id and the newest message seen, then says Reply queued", async () => {
    renderReplies();
    await sendReply();
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    const [enquiryId, input] = send.mock.calls[0] as [string, Record<string, string>];
    expect(enquiryId).toBe(answerableEnquiry.id);
    expect(input.messageId).toMatch(/^[0-9a-f-]{36}$/);
    expect(input.lastSeenMessageId).toBe(NEWEST_CLIENT_REPLY);
    expect(input.body).toBe("Tuesday at 2pm is fine.");
    expect(await screen.findByText("Reply queued")).toBeInTheDocument();
    expect(document.querySelector("[data-reply-live]")).toHaveAttribute("aria-live", "polite");
    expect(refresh).toHaveBeenCalled();
    expect(box()).toHaveValue("");
  });

  it("moves focus to the new message once the refreshed thread shows it", async () => {
    const newId = "22222222-2222-4222-8222-222222222222";
    send.mockResolvedValue(queued(newId));
    renderRefreshing(answerableEnquiry, {
      ...answerableEnquiry,
      status: "waiting_on_client",
      staffReplies: [
        staffReply({ id: newId, status: "sending", sentAt: "2026-11-03T12:00:01.000Z" }),
      ],
    });
    await sendReply();
    await waitFor(() =>
      expect(document.querySelector(`[data-thread-message="staff-${newId}"]`)).toHaveFocus(),
    );
  });

  it("announces Reply queued for every send, not only the first", async () => {
    const first = "33333333-3333-4333-8333-333333333333";
    const second = "44444444-4444-4444-8444-444444444444";
    send.mockResolvedValueOnce(queued(first)).mockResolvedValueOnce(queued(second));
    renderReplies();
    const live = () => document.querySelector("[data-reply-live]") as HTMLElement;

    await sendReply("First answer.");
    await waitFor(() => expect(live()).toHaveTextContent("Reply queued"));
    const firstAnnouncement = live().firstElementChild;

    await sendReply("Second answer.");
    await waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(live().firstElementChild).not.toBe(firstAnnouncement));
    // A new element in the live region, so a screen reader reads the same words again.
    expect(live()).toHaveTextContent("Reply queued");
    expect(live().children).toHaveLength(1);
  });

  it("shows the work in progress on the confirmation while it sends", async () => {
    let finish: (value: ReturnType<typeof queued>) => void = () => {};
    send.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    renderReplies();
    await sendReply();
    const dialog = await screen.findByRole("dialog", { name: "Send this reply?" });
    expect(within(dialog).getByRole("button", { name: "Keep editing" })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "Reply to Daniel", hidden: true })).toHaveAttribute(
      "readonly",
    );
    await act(async () => finish(queued()));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps the text and says so after a network failure, then tries again with the same id", async () => {
    send.mockResolvedValueOnce(refused(503)).mockResolvedValueOnce(queued());
    renderReplies();
    await sendReply();
    const notice = await screen.findByText("Your reply was not sent. Your text is kept.");
    expect(notice).toBeInTheDocument();
    expect(box()).toHaveValue("Tuesday at 2pm is fine.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByText("Reply queued");
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1]?.[1]).toEqual(send.mock.calls[0]?.[1]);
  });

  it("says Too many replies on a 429 and keeps the text", async () => {
    send.mockResolvedValue(refused(429, "rate_limited"));
    renderReplies();
    await sendReply();
    expect(await screen.findByText("Too many replies. Wait a few minutes.")).toBeInTheDocument();
    expect(box()).toHaveValue("Tuesday at 2pm is fine.");
  });

  it("turns the composer view only on a 403, and keeps the text to copy", async () => {
    send.mockResolvedValue(refused(403, "reply_forbidden"));
    renderReplies();
    await sendReply();
    expect(await screen.findByText("You can no longer reply to this enquiry.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send reply" })).toBeNull();
    expect(document.querySelector("[data-unsent-reply]")).toHaveValue("Tuesday at 2pm is fine.");
  });

  it("says the enquiry was closed, or erased, and keeps the text", async () => {
    send.mockResolvedValue(refused(409, "enquiry_closed"));
    const closed = renderReplies();
    await sendReply();
    expect(await screen.findByText("This enquiry was closed.")).toBeInTheDocument();
    expect(box()).toHaveValue("Tuesday at 2pm is fine.");
    expect(refresh).toHaveBeenCalled();
    closed.unmount();

    send.mockResolvedValue(refused(409, "enquiry_erased"));
    renderReplies();
    await sendReply();
    expect(await screen.findByText("This enquiry was erased.")).toBeInTheDocument();
  });

  it("says an earlier version was already sent on message_id_in_use, refreshes, and keeps the text", async () => {
    send.mockResolvedValue(refused(409, "message_id_in_use"));
    renderReplies();
    await sendReply();
    const notice = await screen.findByText(
      "An earlier version of this reply was already sent. Check the thread before sending again.",
    );
    expect(notice).toBeInTheDocument();
    expect(screen.queryByText(/Your reply was not sent/)).toBeNull();
    expect(box()).toHaveValue("Tuesday at 2pm is fine.");
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    // It is not offered a plain retry: that would be a second email.
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    // The reply did go out: a warning, not a failure.
    expect(notice.closest("[data-tone]")).toHaveAttribute("data-tone", "warning");
  });

  it("keeps that warning while the person edits, and a deliberate second send gets a new id", async () => {
    send.mockResolvedValueOnce(refused(409, "message_id_in_use")).mockResolvedValueOnce(queued());
    renderReplies();
    await sendReply();
    await screen.findByText(/An earlier version of this reply was already sent/);
    typeReply("Tuesday at 3pm is fine.");
    expect(
      screen.getByText(/An earlier version of this reply was already sent/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Send reply" }));
    const dialog = await screen.findByRole("dialog", { name: "Send this reply?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Send reply" }));
    await screen.findByText("Reply queued");
    const ids = send.mock.calls.map((call) => (call[1] as { messageId: string }).messageId);
    expect(ids[0]).not.toBe(ids[1]);
  });

  describe("when the thread changed", () => {
    it("refreshes the page when the thread changed, so the new message can be shown", async () => {
      send.mockResolvedValue(refused(409, "thread_changed", { newestMessageId: "r2" }));
      renderReplies();
      await sendReply();
      await screen.findByRole("dialog", { name: "The thread changed" });
      await waitFor(() => expect(refresh).toHaveBeenCalled());
    });

    it("says only that someone wrote until the refreshed thread has the message", async () => {
      send.mockResolvedValue(refused(409, "thread_changed", { newestMessageId: "r2" }));
      renderReplies();
      await sendReply();
      const dialog = await screen.findByRole("dialog", { name: "The thread changed" });
      expect(
        within(dialog).getByText("Someone wrote on this thread after you started."),
      ).toBeInTheDocument();
      expect(dialog.querySelector("[data-conflict-quote]")).toBeNull();
    });

    it("quotes the new message once the refreshed props contain it, and Keep editing keeps the text", async () => {
      send.mockResolvedValue(refused(409, "thread_changed", { newestMessageId: "r2" }));
      const [first] = answerableEnquiry.replies;
      if (!first) throw new Error("fixture has a reply");
      const before = { ...answerableEnquiry, replies: [first] };
      renderRefreshing(before, {
        ...before,
        replies: [
          first,
          {
            ...first,
            id: "r2",
            receivedAt: "2026-11-03T08:52:00.000Z",
            body: "Actually, could we make it Friday?",
          },
        ],
      });
      await sendReply();
      const dialog = await screen.findByRole("dialog", { name: "The thread changed" });
      await waitFor(() =>
        expect(
          within(dialog).getByText(/Daniel replied at .*, after you started\./),
        ).toBeInTheDocument(),
      );
      expect(within(dialog).getByText(/Actually, could we make it Friday\?/)).toBeInTheDocument();
      // The thread behind the dialog shows it too.
      expect(document.querySelector('[data-thread-message="reply-r2"]')).not.toBeNull();
      fireEvent.click(within(dialog).getByRole("button", { name: "Keep editing" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(box()).toHaveValue("Tuesday at 2pm is fine.");
      expect(send).toHaveBeenCalledTimes(1);
    });

    it("Send anyway sends it again against the newest message", async () => {
      send
        .mockResolvedValueOnce(refused(409, "thread_changed", { newestMessageId: "r2" }))
        .mockResolvedValueOnce(queued());
      renderReplies();
      await sendReply();
      const dialog = await screen.findByRole("dialog", { name: "The thread changed" });
      fireEvent.click(within(dialog).getByRole("button", { name: "Send anyway" }));
      await screen.findByText("Reply queued");
      expect(send.mock.calls[1]?.[1]).toMatchObject({
        lastSeenMessageId: "r2",
        messageId: (send.mock.calls[0]?.[1] as { messageId: string }).messageId,
      });
    });
  });
});

describe("what the page says aloud about a reply that did not arrive", () => {
  const live = () => document.querySelector("[data-reply-live]") as HTMLElement;

  it("says nothing for replies that were already Bounced or Not sent when the page opened", () => {
    renderReplies(
      {},
      {
        ...answerableEnquiry,
        staffReplies: [
          staffReply({ id: "a", status: "bounced", sentAt: "2026-11-03T08:50:00.000Z" }),
          staffReply({ id: "b", status: "not_sent", sentAt: "2026-11-03T09:00:00.000Z" }),
        ],
      },
    );
    expect(live()).toBeEmptyDOMElement();
  });

  it("says it, once, when a reply becomes Bounced or Not sent after a refresh", () => {
    const sending = { ...answerableEnquiry, staffReplies: [staffReply({ status: "sent" })] };
    const view = renderReplies({}, sending);
    expect(live()).toBeEmptyDOMElement();
    view.rerenderWith({
      enquiry: { ...answerableEnquiry, staffReplies: [staffReply({ status: "bounced" })] },
    });
    expect(live()).toHaveTextContent("The last reply to Daniel bounced");
    // The same status on the next refresh is not said again.
    const announced = live().firstElementChild;
    view.rerenderWith({
      enquiry: {
        ...answerableEnquiry,
        staffReplies: [staffReply({ status: "bounced" })],
        awaitingReplySince: null,
      },
    });
    expect(live().firstElementChild).toBe(announced);
    view.rerenderWith({
      enquiry: { ...answerableEnquiry, staffReplies: [staffReply({ status: "not_sent" })] },
    });
    expect(live()).toHaveTextContent("The last reply to Daniel was not sent");
  });

  it("says nothing when a reply becomes Delivered", () => {
    const view = renderReplies(
      {},
      { ...answerableEnquiry, staffReplies: [staffReply({ status: "sent" })] },
    );
    view.rerenderWith({
      enquiry: { ...answerableEnquiry, staffReplies: [staffReply({ status: "delivered" })] },
    });
    expect(live()).toBeEmptyDOMElement();
  });
});

describe("view only, closed, erased", () => {
  it("view only: reads the thread, and the composer says why there is no box", () => {
    renderReplies({}, { ...answerableEnquiry, staffReplyAccess: "view_only" });
    expect(
      screen.getByText("You can read this thread. Replying needs enquiry work access."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByRole("heading", { name: "Reply to Daniel" })).toBeInTheDocument();
  });

  it("closed: offers Reopen to reply to someone who may reopen", () => {
    const onReopen = vi.fn();
    renderReplies(
      { onReopen },
      { ...answerableEnquiry, status: "closed", closeReason: "not_a_fit" },
    );
    expect(screen.getByText("This enquiry is closed.")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reopen to reply" }));
    expect(onReopen).toHaveBeenCalledTimes(1);
  });

  it("closed: no Reopen for someone who may not reopen it", () => {
    renderReplies({ canReopen: false }, { ...answerableEnquiry, status: "closed" });
    expect(screen.getByText("This enquiry is closed.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reopen to reply" })).toBeNull();
  });

  it("closed as spam: asks before reopening", async () => {
    const onReopen = vi.fn();
    renderReplies({ onReopen }, { ...answerableEnquiry, status: "closed", closeReason: "spam" });
    fireEvent.click(screen.getByRole("button", { name: "Reopen to reply" }));
    expect(onReopen).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("dialog", { name: "Reopen this spam enquiry?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Reopen to reply" }));
    expect(onReopen).toHaveBeenCalledTimes(1);
  });

  it("erased: cannot be answered", () => {
    renderReplies(
      {},
      {
        ...answerableEnquiry,
        email: "erased@erased.invalid",
        name: "Erased sender",
        status: "closed",
      },
    );
    expect(screen.getByText("This enquiry was erased.")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
  });
});
