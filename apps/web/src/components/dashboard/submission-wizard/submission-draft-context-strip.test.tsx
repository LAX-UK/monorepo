import type { AutosaveStatus } from "@/lib/forms/submission/use-submission-wizard-controller";
import { wizardAutosaveLabel } from "@/lib/forms/submission/wizard-autosave-label";
import { SUBMISSION_AUTOSAVE_EXPLAINER } from "@/lib/marketing/sell-flow-copy";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SubmissionDraftContextStrip } from "./submission-draft-context-strip";

const SAVED_AT = new Date("2026-12-20T14:30:00Z");
const STATUSES: AutosaveStatus[] = ["saving", "dirty", "saved", "error"];

function liveLine(container: HTMLElement) {
  return container.querySelector("[aria-live='polite']");
}

describe("SubmissionDraftContextStrip", () => {
  it("says what the draft is", () => {
    render(
      <SubmissionDraftContextStrip autosaveStatus="idle" lastSavedAt={null} showAutosave={false} />,
    );
    expect(screen.getByText(SUBMISSION_AUTOSAVE_EXPLAINER)).toBeTruthy();
  });

  it.each(STATUSES)(
    "announces the %s autosave state, politely, in the same words as the footer",
    (status) => {
      const { container } = render(
        <SubmissionDraftContextStrip autosaveStatus={status} lastSavedAt={SAVED_AT} showAutosave />,
      );
      const line = liveLine(container);
      expect(line).not.toBeNull();
      expect(line?.textContent).toBe(wizardAutosaveLabel(status, SAVED_AT));
      expect(line?.textContent).not.toBe("");
    },
  );

  it("announces a failed save as an error, not as a plain status", () => {
    const { container, rerender } = render(
      <SubmissionDraftContextStrip autosaveStatus="saved" lastSavedAt={SAVED_AT} showAutosave />,
    );
    const calm = liveLine(container)?.className;
    rerender(
      <SubmissionDraftContextStrip autosaveStatus="error" lastSavedAt={SAVED_AT} showAutosave />,
    );
    expect(liveLine(container)?.textContent).toBe("Could not save");
    expect(liveLine(container)?.className).not.toBe(calm);
    expect(liveLine(container)?.className).toMatch(/danger|red/);
  });

  it("follows a save from saving to saved on one live line", () => {
    const { container, rerender } = render(
      <SubmissionDraftContextStrip autosaveStatus="saving" lastSavedAt={null} showAutosave />,
    );
    const line = liveLine(container);
    expect(line?.textContent).toBe("Saving…");
    rerender(
      <SubmissionDraftContextStrip autosaveStatus="saved" lastSavedAt={SAVED_AT} showAutosave />,
    );
    expect(liveLine(container)).toBe(line);
    expect(line?.textContent).toBe(wizardAutosaveLabel("saved", SAVED_AT));
  });

  it("has no live line when autosave is not shown, or nothing has happened yet", () => {
    const { container, rerender } = render(
      <SubmissionDraftContextStrip
        autosaveStatus="saved"
        lastSavedAt={SAVED_AT}
        showAutosave={false}
      />,
    );
    expect(liveLine(container)).toBeNull();
    rerender(<SubmissionDraftContextStrip autosaveStatus="idle" lastSavedAt={null} showAutosave />);
    expect(liveLine(container)).toBeNull();
  });
});
