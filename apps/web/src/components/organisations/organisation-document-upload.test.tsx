import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
const uploadObjectFile = vi.fn();
vi.mock("@/hooks/use-upload-object-lifecycle", () => ({
  uploadObjectFile: (...args: unknown[]) => uploadObjectFile(...args),
}));
const postDocument = vi.fn();
vi.mock("@/app/(task)/onboarding/organisation/onboarding-actions", () => ({
  postOrgOnboardingDocumentAction: (...args: unknown[]) => postDocument(...args),
}));

import { OrganisationDocumentUpload } from "./organisation-document-upload";

const target = { kind: "proof_of_address" } as never;

function choose(file: File) {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [file] } });
}

describe("OrganisationDocumentUpload", () => {
  beforeEach(() => {
    refresh.mockClear();
    uploadObjectFile.mockReset();
    postDocument.mockReset();
  });

  it("names the document for screen readers and keeps the label", () => {
    render(
      <OrganisationDocumentUpload
        entityId="org-1"
        target={target}
        label="Upload"
        documentTitle="Proof of address"
      />,
    );
    expect(screen.getByRole("button", { name: "Upload Proof of address" })).toBeTruthy();
  });

  it("says a refusal in an alert notice and ties it to the button", async () => {
    uploadObjectFile.mockRejectedValue(new Error("network"));
    render(
      <OrganisationDocumentUpload
        entityId="org-1"
        target={target}
        label="Replace"
        documentTitle="Proof of address"
      />,
    );
    choose(new File(["x"], "doc.pdf", { type: "application/pdf" }));
    const alert = await waitFor(() => screen.getByRole("alert"));
    expect(alert.textContent).toBeTruthy();
    const button = await screen.findByRole("button", { name: /Replace Proof of address/ });
    expect(button.getAttribute("aria-describedby")).toBe(alert.id);
  });
});
