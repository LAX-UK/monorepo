import { useExpectedGuestActions } from "@/components/admin/expected-guests/use-expected-guest-actions";
import { checkInBidder } from "@/lib/admin/saleroom/check-in.client";
import type { AdminExpectedGuestRow } from "@/lib/data/http/admin-expected-guests.server";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/actions/admin", () => ({
  adminChangePaddleResultAction: vi.fn(),
  adminUndoCheckInResultAction: vi.fn(),
}));
vi.mock("@/lib/admin/saleroom/check-in.client", () => ({ checkInBidder: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), back: vi.fn() }),
}));
vi.mock("@/lib/auth/step-up/use-step-up-coordinator", () => ({
  redirectToHostedReauth: vi.fn(),
  recentReauthAttempt: () => false,
}));
vi.mock("@/lib/ui/notify", () => ({ notify: { success: vi.fn(), error: vi.fn() } }));

const entity = (id: string, displayName: string, kind: string) => ({
  id,
  displayName,
  role: "owner",
  kind,
  existingRegistration: null,
});

const guest = (entities: ReturnType<typeof entity>[]): AdminExpectedGuestRow => ({
  rsvpId: "rsvp-1",
  userId: "user-1",
  name: "Guest User",
  email: "guest@example.com",
  attendanceSegment: "full_evening",
  galaCheckedInAt: null,
  plusOne: 0,
  kycApproved: true,
  emailVerified: true,
  suspended: false,
  eligibleEntities: entities,
  saleRegistration: null,
});

function Opener({ row }: { row: AdminExpectedGuestRow }) {
  const { actionsFor, dialogs } = useExpectedGuestActions("sale-1", "onsite");
  const give = actionsFor(row).find((action) => action.id === "paddle");
  return (
    <>
      <button type="button" onClick={() => give?.onSelect?.()}>
        Open check-in
      </button>
      {dialogs}
    </>
  );
}

async function openAndSubmit(row: AdminExpectedGuestRow, paddle: string) {
  render(<Opener row={row} />);
  fireEvent.click(screen.getByRole("button", { name: "Open check-in" }));
  fireEvent.change(await screen.findByLabelText(/Paddle number/), { target: { value: paddle } });
  fireEvent.click(screen.getByRole("button", { name: "Check in" }));
}

const PADDLE_ERROR = "Paddle number must be a whole number from 100 to 99999, or leave it blank.";

describe("check-in dialog errors", () => {
  beforeEach(() => vi.mocked(checkInBidder).mockReset());
  afterEach(cleanup);

  it("with a buying entity to choose and a paddle, still shows the problem under the paddle only", async () => {
    await openAndSubmit(
      guest([
        entity("e1", "Guest User", "individual"),
        entity("e2", "Guest Art Ltd", "organisation"),
      ]),
      "abc",
    );

    expect(await screen.findByText(PADDLE_ERROR)).toBeInTheDocument();
    expect(screen.queryByRole("alert", { name: "There is a problem" })).toBeNull();
    await waitFor(() => expect(screen.getByLabelText(/Paddle number/)).toHaveFocus());
    expect(checkInBidder).not.toHaveBeenCalled();
  });

  it("with only the paddle, shows the problem under the field, no summary, and focuses the field", async () => {
    await openAndSubmit(guest([entity("e1", "Guest User", "individual")]), "abc");

    expect(await screen.findByText(PADDLE_ERROR)).toBeInTheDocument();
    expect(screen.queryByRole("alert", { name: "There is a problem" })).toBeNull();
    await waitFor(() => expect(screen.getByLabelText(/Paddle number/)).toHaveFocus());
    expect(checkInBidder).not.toHaveBeenCalled();
  });

  it("puts a paddle another guest holds under the field and focuses it, with no summary", async () => {
    vi.mocked(checkInBidder).mockResolvedValue({
      ok: false,
      error: "taken",
      errorCode: "paddle_taken",
    } as never);
    await openAndSubmit(
      guest([
        entity("e1", "Guest User", "individual"),
        entity("e2", "Guest Art Ltd", "organisation"),
      ]),
      "152",
    );

    expect(await screen.findByText(/152/)).toBeInTheDocument();
    expect(screen.queryByRole("alert", { name: "There is a problem" })).toBeNull();
    await waitFor(() => expect(screen.getByLabelText(/Paddle number/)).toHaveFocus());
  });
});
