import type { KycStatusSummaryDto } from "@/lib/data/dto/dashboard-dtos";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { KycStatusPanel } from "./kyc-status-panel";

const base = { status: "approved", requiresKyc: false } as unknown as KycStatusSummaryDto;

describe("KycStatusPanel", () => {
  it("is a success notice once approved", () => {
    render(<KycStatusPanel summary={base} />);
    expect(screen.getByRole("status")).toHaveAttribute("data-tone", "success");
  });

  it("is a danger notice when rejected", () => {
    render(<KycStatusPanel summary={{ ...base, status: "rejected" } as KycStatusSummaryDto} />);
    expect(screen.getByRole("status")).toHaveAttribute("data-tone", "danger");
  });

  it("is a warning when verification is required, and info otherwise", () => {
    const { rerender } = render(
      <KycStatusPanel
        summary={{ ...base, status: "unverified", requiresKyc: true } as KycStatusSummaryDto}
      />,
    );
    expect(screen.getByRole("status")).toHaveAttribute("data-tone", "warning");
    rerender(<KycStatusPanel summary={null} />);
    expect(screen.getByRole("status")).toHaveAttribute("data-tone", "info");
  });

  it("is info while the check is in review, whatever the phase source", () => {
    const { rerender } = render(
      <KycStatusPanel
        summary={{ ...base, status: "unverified", requiresKyc: true } as KycStatusSummaryDto}
        phase="submitted"
      />,
    );
    expect(screen.getByRole("status")).toHaveAttribute("data-tone", "info");
    rerender(
      <KycStatusPanel
        summary={
          {
            ...base,
            status: "pending",
            requiresKyc: true,
            latestSessionStatus: "processing",
          } as KycStatusSummaryDto
        }
        phase="processing"
      />,
    );
    expect(screen.getByRole("status")).toHaveAttribute("data-tone", "info");
  });

  it("stays a warning when a resubmission or an open session needs the person", () => {
    const { rerender } = render(
      <KycStatusPanel
        summary={
          {
            ...base,
            status: "pending",
            feedback: { needsResubmit: true },
          } as unknown as KycStatusSummaryDto
        }
      />,
    );
    expect(screen.getByRole("status")).toHaveAttribute("data-tone", "warning");
    rerender(
      <KycStatusPanel
        summary={
          {
            ...base,
            status: "pending",
            latestSessionStatus: "created",
          } as KycStatusSummaryDto
        }
      />,
    );
    expect(screen.getByRole("status")).toHaveAttribute("data-tone", "warning");
  });
});
