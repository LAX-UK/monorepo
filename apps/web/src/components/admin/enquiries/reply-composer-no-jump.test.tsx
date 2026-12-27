import type { ReplySendState } from "@/lib/admin/enquiries/reply-send-machine";
import { StaffTooltipProvider } from "@auction/staff-ui";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ReplyComposer, type ReplyComposerProps } from "./reply-composer";

const state = {
  text: "",
  phase: "editing",
  sendingFrom: null,
  messageId: null,
  failure: null,
  conflict: null,
  queuedMessageId: null,
} as unknown as ReplySendState;

const PRESENCE = "Priya is writing a reply · saved 2 minutes ago, from the Client team desk";

function mount(over: Partial<ReplyComposerProps>) {
  const props: ReplyComposerProps = {
    textareaRef: { current: null },
    firstName: "Sam",
    address: "sam@example.com",
    subject: "Re: Framing question",
    state,
    preview: { greeting: "Hello Sam,", body: [], signature: ["Priya", "Client team"], quote: null },
    draftStatus: "idle",
    draftRefused: false,
    presence: null,
    blockedReason: null,
    onTextChange: () => {},
    onRequestSend: () => {},
    onTryAgain: () => {},
    ...over,
  };
  return render(
    <StaffTooltipProvider>
      <ReplyComposer {...props} />
    </StaffTooltipProvider>,
  );
}

/** Every element's tag and class, in order: what decides where things sit. */
function structure(root: HTMLElement, skip: string): string[] {
  return Array.from(root.querySelectorAll("*"))
    .filter((el) => !el.closest(skip))
    .map((el) => `${el.tagName}.${el.getAttribute("class") ?? ""}`);
}

describe("status messages do not move the content around them", () => {
  it("keeps the hint row's boxes the same with and without a saved status", () => {
    const empty = mount({});
    const hint = empty.container.querySelector("p[id]") as HTMLElement;
    const row = hint.parentElement as HTMLElement;
    expect(row.className).toContain("min-h-5");
    expect(hint.className).toContain("leading-5");
    const rowClass = row.className;
    const shape = structure(empty.container, "[data-reply-draft-status]");
    empty.unmount();

    const saved = mount({ draftStatus: "saved" });
    const status = saved.container.querySelector("[data-reply-draft-status]") as HTMLElement;
    const hintSaved = saved.container.querySelector("p[id]") as HTMLElement;
    expect(hintSaved.parentElement?.className).toBe(rowClass);
    // The status sits in a line box as tall as the hint's.
    expect(status.className).toContain("min-h-5");
    expect(status.className).toContain("leading-5");
    expect(structure(saved.container, "[data-reply-draft-status]")).toEqual(shape);
  });

  it("keeps the label row one fixed line with and without someone writing", () => {
    const without = mount({});
    const rowWithout = without.container.querySelector("[data-reply-presence], output")
      ?.parentElement as HTMLElement;
    expect(rowWithout.className).toContain("h-5");
    expect(rowWithout.className).not.toContain("flex-wrap");
    const shape = structure(rowWithout, "[data-reply-presence]");
    without.unmount();

    const withPresence = mount({ presence: PRESENCE });
    const line = withPresence.container.querySelector("[data-reply-presence]") as HTMLElement;
    const rowWith = line.closest("div") as HTMLElement;
    expect(rowWith.className).toBe(rowWithout.className);
    expect(structure(rowWith, "[data-reply-presence]")).toEqual(shape);
    // One line, cut with an ellipsis, the whole text kept as the title.
    const text = line.querySelector("[title]") as HTMLElement;
    expect(text.className).toContain("truncate");
    expect(text.getAttribute("title")).toBe(PRESENCE);
  });

  it("keeps the presence line in the live region that is always on the page", () => {
    const without = mount({});
    expect(without.container.querySelector("output[aria-live=polite]")).not.toBeNull();
    without.unmount();
    const withPresence = mount({ presence: PRESENCE });
    const live = withPresence.container.querySelector("[data-reply-presence]")?.closest("output");
    expect(live?.getAttribute("aria-live")).toBe("polite");
  });
});
