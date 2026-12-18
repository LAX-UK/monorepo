import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MessageThread, type ThreadItem } from "./message-thread.js";

const time = { label: "29 Oct, 16:40", dateTime: "2026-10-29T16:40:00.000Z", full: "Thursday" };

const items: ThreadItem[] = [
  {
    type: "event",
    id: "e1",
    icon: "assigned",
    text: "Assigned to Clara Mendes",
    time,
  },
  { type: "day", id: "d1", label: "29 October" },
  {
    type: "message",
    id: "m1",
    author: { name: "Clara Mendes", initials: "CM", role: "Specialist", side: "staff" },
    time,
    body: "The agreement is ready.",
    attachments: [],
    receipt: "Read by Northbank Gallery · 29 Oct, 17:02",
  },
  {
    type: "message",
    id: "m2",
    author: { name: "Clara Mendes", initials: "CM", side: "staff" },
    note: true,
    time,
    body: "Label matches the stock book.",
    attachments: [],
  },
  { type: "new", id: "n1" },
  {
    type: "message",
    id: "m3",
    author: {
      name: "Lena Fischer",
      initials: "LF",
      role: "Northbank Gallery, consignor",
      side: "client",
    },
    time,
    body: "Is the date fixed?",
    attachments: [
      { id: "a1", name: "frame-label.jpg", href: "/f.jpg", kind: "image", size: "2.1 MB" },
    ],
  },
];

describe("MessageThread", () => {
  it("is a named log of every item in order", () => {
    render(<MessageThread items={items} label="Messages with Northbank Gallery" />);
    const log = screen.getByRole("log", { name: "Messages with Northbank Gallery" });
    expect(log.getAttribute("aria-live")).toBe("polite");
    expect(within(log).getByText("Assigned to Clara Mendes", { exact: false })).toBeTruthy();
    expect(within(log).getByText("29 October")).toBeTruthy();
    expect(within(log).getByLabelText("New messages")).toBeTruthy();
    expect(within(log).getByText("frame-label.jpg")).toBeTruthy();
  });

  it("marks an internal note in words, not only by its border", () => {
    render(<MessageThread items={items} label="Thread" />);
    const note = screen.getByText("Label matches the stock book.").closest("li");
    expect(note?.textContent).toContain("Internal note");
    expect(note?.textContent).toContain("only staff can see this");
  });

  it("shows the read receipt under the reply the client read", () => {
    render(<MessageThread items={items} label="Thread" />);
    expect(screen.getByText("Read by Northbank Gallery · 29 Oct, 17:02")).toBeTruthy();
  });

  it("keeps a failed reply's text with Retry and Edit", () => {
    const onRetry = vi.fn();
    const onEdit = vi.fn();
    render(
      <MessageThread
        label="Thread"
        items={[
          {
            type: "message",
            id: "f1",
            author: { name: "Clara Mendes", initials: "CM", side: "staff" },
            time,
            body: "Yes, 19 November is fixed.",
            attachments: [],
            delivery: {
              state: "failed",
              message: "Not sent. Check your connection.",
              onRetry,
              onEdit,
            },
          },
        ]}
      />,
    );
    expect(screen.getByRole("alert").textContent).toContain("Not sent");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(onRetry).toHaveBeenCalled();
    expect(onEdit).toHaveBeenCalled();
    expect(screen.getByText("Yes, 19 November is fixed.")).toBeTruthy();
  });

  it("says a reply is sending in place of its time", () => {
    render(
      <MessageThread
        label="Thread"
        items={[
          {
            type: "message",
            id: "s1",
            author: { name: "Clara Mendes", initials: "CM", side: "staff" },
            time,
            body: "On its way",
            attachments: [],
            delivery: { state: "sending" },
          },
        ]}
      />,
    );
    expect(screen.getByText("Sending…")).toBeTruthy();
    expect(screen.queryByText("29 Oct, 16:40")).toBeNull();
  });

  it("folds older messages behind one button", () => {
    const onShow = vi.fn();
    render(<MessageThread items={items} label="Thread" earlier={{ count: 14, onShow }} />);
    fireEvent.click(screen.getByRole("button", { name: "Show 14 earlier messages" }));
    expect(onShow).toHaveBeenCalled();
  });

  it("shows the empty state when there is nothing yet", () => {
    render(<MessageThread items={[]} label="Thread" empty={<p>No messages yet</p>} />);
    expect(screen.getByText("No messages yet")).toBeTruthy();
    expect(screen.queryByRole("log")).toBeNull();
  });
});

describe("MessageThread messages from outside the product", () => {
  const emailed: ThreadItem = {
    type: "message",
    id: "m9",
    author: { name: "Sam Sender", initials: "SS", role: "Client", side: "client" },
    time,
    body: "Tuesday works.",
    attachments: [],
    channel: "via email",
    files: [{ id: "f1", name: "photo.jpg", detail: "JPEG image · 2 KB", kind: "image" }],
    filesNote: "The files themselves were not kept.",
  };

  it("says how the message arrived and lists named files without a link", () => {
    render(<MessageThread items={[emailed]} label="Replies" />);
    const log = screen.getByRole("log", { name: "Replies" });
    expect(within(log).getByText("via email")).toBeTruthy();
    const files = within(log).getByRole("list", { name: "Files named in this message" });
    expect(within(files).getByText("photo.jpg")).toBeTruthy();
    expect(within(log).getByText("The files themselves were not kept.")).toBeTruthy();
    expect(within(log).queryByRole("link")).toBeNull();
  });
});

describe("MessageThread inside a longer page", () => {
  it("leaves out the floating jump control when asked", () => {
    const observers: Array<(entries: Array<{ isIntersecting: boolean }>) => void> = [];
    const original = globalThis.IntersectionObserver;
    globalThis.IntersectionObserver = class {
      constructor(callback: (entries: Array<{ isIntersecting: boolean }>) => void) {
        observers.push(callback);
      }
      observe() {}
      disconnect() {}
    } as unknown as typeof IntersectionObserver;
    try {
      render(<MessageThread items={items} label="Embedded" jumpToLatest={false} />);
      act(() => {
        for (const notify of observers) notify([{ isIntersecting: false }]);
      });
      expect(screen.queryByRole("button", { name: "Jump to latest" })).toBeNull();
    } finally {
      globalThis.IntersectionObserver = original;
    }
  });

  it("labels a message a person put on the thread, with a warning when its sender is not verified", () => {
    render(
      <MessageThread
        label="Thread"
        items={[
          {
            type: "message",
            id: "held",
            author: { name: "Sam Sender", initials: "SS", side: "client" },
            channel: "via email",
            time,
            body: "Forwarding on behalf of Sam.",
            attachments: [],
            provenance: {
              label: "Attached by staff · Sender not verified",
              tone: "warning",
              details: ["Held because: Different sender", "Reason given: Sam confirmed by phone"],
            },
          },
          {
            type: "message",
            id: "plain",
            author: { name: "Sam Sender", initials: "SS", side: "client" },
            time,
            body: "Thanks",
            attachments: [],
          },
        ]}
      />,
    );
    const label = screen.getByText("Attached by staff · Sender not verified");
    expect(label.closest("[data-thread-provenance]")?.getAttribute("data-thread-provenance")).toBe(
      "warning",
    );
    expect(screen.getByText("Held because: Different sender")).toBeTruthy();
    expect(screen.getByText("Reason given: Sam confirmed by phone")).toBeTruthy();
    expect(document.querySelectorAll("[data-thread-provenance]")).toHaveLength(1);
  });
});

describe("MessageThread: the reader's own side", () => {
  const time = { label: "29 Oct, 16:40", dateTime: "2026-10-29T16:40:00Z", full: "29 Oct 2026" };

  it("sets a message on the right and shows its status under it; the default stays on the left", () => {
    render(
      <MessageThread
        label="Thread"
        items={[
          {
            type: "message",
            id: "theirs",
            author: { name: "Alex Morgan", initials: "AM", side: "client" },
            time,
            body: "Hello",
            attachments: [],
          },
          {
            type: "message",
            id: "ours",
            author: { name: "Sam", initials: "S", side: "staff" },
            time,
            body: "Hi Alex",
            attachments: [],
            align: "end",
            status: <span>Delivered</span>,
          },
        ]}
      />,
    );
    expect(document.querySelector('[data-thread-message="theirs"]')).toHaveAttribute(
      "data-thread-align",
      "start",
    );
    const ours = document.querySelector('[data-thread-message="ours"]');
    expect(ours).toHaveAttribute("data-thread-align", "end");
    expect(ours).toContainElement(screen.getByText("Delivered"));
  });

  it("leaves the avatar of a start-aligned message as a direct child of the row, as before", () => {
    render(
      <MessageThread
        label="Thread"
        items={[
          {
            type: "message",
            id: "theirs",
            author: { name: "Alex Morgan", initials: "AM", side: "client" },
            time,
            body: "Hello",
            attachments: [],
          },
          {
            type: "message",
            id: "ours",
            author: { name: "Sam", initials: "S", side: "staff" },
            time,
            body: "Hi Alex",
            attachments: [],
            align: "end",
          },
        ]}
      />,
    );
    const theirs = document.querySelector('[data-thread-message="theirs"]');
    expect(theirs?.firstElementChild).toHaveTextContent("AM");
    expect(theirs?.firstElementChild?.tagName).toBe("SPAN");
    const ours = document.querySelector('[data-thread-message="ours"]');
    expect(ours?.firstElementChild?.tagName).toBe("DIV");
    expect(ours?.firstElementChild).toHaveClass("order-2");
  });

  it("keeps each meta separator with the item before it, so a wrap never starts with a dot", () => {
    render(
      <MessageThread
        label="Thread"
        items={[
          {
            type: "message",
            id: "ours",
            author: { name: "Sam", initials: "S", side: "staff", role: "Staff" },
            time,
            body: "Hi Alex",
            attachments: [],
            align: "end",
          },
        ]}
      />,
    );
    const meta = document.querySelector('[data-thread-message="ours"] p') as HTMLElement;
    const dots = meta.querySelectorAll("[aria-hidden='true']");
    expect(dots).toHaveLength(2);
    for (const dot of dots) {
      expect(dot.textContent).toBe("·");
      // Inside the item before it, never the first thing in the item that follows.
      expect(dot.previousElementSibling).not.toBeNull();
    }
    expect(meta.textContent).toBe("Sam·Staff·29 Oct, 16:40");
    for (const child of meta.children) expect(child.textContent?.startsWith("·")).toBe(false);
  });
});
