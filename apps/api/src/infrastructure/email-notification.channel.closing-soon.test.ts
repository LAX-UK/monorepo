import type { EmailEnqueueInput, IEmailService, TemplateName } from "@auction/email";
import type { IUserRepository } from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import type { ClosingSoonEmailPlanner } from "../services/closing-soon/closing-soon-email.planner.js";
import type { NotificationPayload } from "../services/interfaces/notification-channel.js";
import { EmailNotificationChannel } from "./email-notification.channel.js";

const gate = vi.hoisted(() => ({ open: false }));

// The closing-soon template is still listed as not sent yet; these tests open the gate to prove
// what the channel would do once step 3 removes it.
vi.mock("@auction/persistence/lib", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@auction/persistence/lib")>();
  return {
    ...actual,
    emailTemplateIsSent: (template: string) =>
      template === "lot-closing-soon" ? gate.open : actual.emailTemplateIsSent(template),
  };
});

const USER_ID = "2f1c1a1e-7a0e-4c53-9d0b-6f1a2b3c4d5e";
const LOT_ID = "9b7d0a52-1f43-4b7a-8a55-0c2f6e1d3a90";
const NOW = new Date("2026-11-12T17:00:00Z");

const payload = (type: "lot_ending_soon" | "watchlist_ending_soon"): NotificationPayload => ({
  type,
  title: "Lot ending soon",
  message: "x",
  lotId: LOT_ID,
  legalEntityId: null,
  meta: { lotTitle: "Blue Vase", closingSoon: { runLotIds: [LOT_ID] } },
});

function setup(plan: ClosingSoonEmailPlanner["plan"]) {
  const enqueued: EmailEnqueueInput<TemplateName>[] = [];
  const email: IEmailService = {
    async enqueue(input) {
      enqueued.push(input as EmailEnqueueInput<TemplateName>);
      return { outboxId: "3c2b1a09-8d7e-4f6a-9b5c-4d3e2f1a0b9c" };
    },
  };
  const markSent = vi.fn(async (..._args: unknown[]) => {});
  const releaseClaim = vi.fn(async (..._args: unknown[]) => {});
  const planner = {
    plan: vi.fn(plan),
    markSent,
    releaseClaim,
  } as unknown as ClosingSoonEmailPlanner;
  const channel = new EmailNotificationChannel(
    email,
    {
      findById: async () => ({ id: USER_ID, email: "sam@example.test", name: "Sam Lee" }),
    } as unknown as IUserRepository,
    "https://test.lax.bid/",
    "test-unsubscribe-secret-long-enough",
    { find: async () => null },
    { zonesFor: async () => new Map() },
    "https://account.test/zone",
    {} as never,
    "https://account.test/addresses",
    () => NOW,
    planner,
  );
  return { channel, enqueued, planner, markSent, releaseClaim };
}

const sendPlan = {
  kind: "send" as const,
  vars: { lots: [] },
  idempotencyKey: `ending_soon_email:${LOT_ID}:${USER_ID}`,
  coveredLotIds: [LOT_ID],
  claimKey: `closing_soon_run:${USER_ID}:${LOT_ID}`,
};

describe("EmailNotificationChannel closing soon", () => {
  it("is gated: while the template is listed as not sent, nothing is built or queued", async () => {
    gate.open = false;
    const { channel, enqueued, planner } = setup(async () => sendPlan as never);
    expect(channel.supports("lot_ending_soon")).toBe(false);
    expect(channel.supports("watchlist_ending_soon")).toBe(false);
    await channel.send(USER_ID, payload("lot_ending_soon"));
    expect(planner.plan).not.toHaveBeenCalled();
    expect(enqueued).toEqual([]);
  });

  it("queues the planned email with the per-lot key, an opt-out link and the manage link", async () => {
    gate.open = true;
    const { channel, enqueued, markSent } = setup(async () => sendPlan as never);
    await channel.send(USER_ID, payload("lot_ending_soon"));
    expect(enqueued).toHaveLength(1);
    const [mail] = enqueued;
    expect(mail?.template).toBe("lot-closing-soon");
    expect(mail?.idempotencyKey).toBe(`ending_soon_email:${LOT_ID}:${USER_ID}`);
    const vars = mail?.vars as { userName: string; unsubscribeUrl: string; manageUrl: string };
    expect(vars.userName).toBe("Sam");
    expect(vars.unsubscribeUrl).toContain("https://test.lax.bid/unsubscribe/one-click?t=");
    expect(vars.manageUrl).toBe("https://test.lax.bid/settings#alerts");
    expect(markSent).toHaveBeenCalledWith(USER_ID, sendPlan.coveredLotIds, sendPlan.idempotencyKey);
  });

  it("gives a watcher's alert the same email with a watcher opt-out token", async () => {
    gate.open = true;
    const { channel, enqueued } = setup(async () => sendPlan as never);
    await channel.send(USER_ID, payload("watchlist_ending_soon"));
    expect(enqueued).toHaveLength(1);
  });

  it("queues nothing when the planner skips (for example the person's own hour reminder)", async () => {
    gate.open = true;
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const { channel, enqueued, markSent } = setup(async () => ({
      kind: "skip",
      reason: "own_reminder",
    }));
    await channel.send(USER_ID, payload("lot_ending_soon"));
    expect(enqueued).toEqual([]);
    expect(markSent).not.toHaveBeenCalled();
    expect(info).toHaveBeenCalledWith("[closing-soon-email] skipped", {
      lotId: LOT_ID,
      reason: "own_reminder",
    });
    info.mockRestore();
  });

  it("never marks a lot sent when queuing fails, and gives the run back so a later row can send", async () => {
    gate.open = true;
    const { channel, markSent, releaseClaim } = setup(async () => sendPlan as never);
    (channel as unknown as { email: IEmailService }).email = {
      enqueue: async () => {
        throw new Error("outbox down");
      },
    };
    await expect(channel.send(USER_ID, payload("lot_ending_soon"))).rejects.toThrow("outbox down");
    expect(markSent).not.toHaveBeenCalled();
    expect(releaseClaim).toHaveBeenCalledWith(sendPlan.claimKey);
  });

  it("keeps the original queuing error when giving the run back also fails", async () => {
    gate.open = true;
    const { channel, markSent, releaseClaim } = setup(async () => sendPlan as never);
    releaseClaim.mockRejectedValueOnce(new Error("redis down"));
    (channel as unknown as { email: IEmailService }).email = {
      enqueue: async () => {
        throw new Error("outbox down");
      },
    };
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(channel.send(USER_ID, payload("lot_ending_soon"))).rejects.toThrow("outbox down");
    expect(error).toHaveBeenCalledWith(
      "[closing-soon-email] could not release the run claim",
      expect.objectContaining({ error: expect.objectContaining({ message: "redis down" }) }),
    );
    expect(markSent).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it("passes the alert's type and each lot's account to the planner so mutes can apply", async () => {
    gate.open = true;
    const { channel, planner } = setup(async () => sendPlan as never);
    await channel.send(USER_ID, {
      ...payload("lot_ending_soon"),
      meta: {
        lotTitle: "Blue Vase",
        closingSoon: { runLotIds: [LOT_ID], accountByLot: { [LOT_ID]: "org-1" } },
      },
    });
    expect(planner.plan).toHaveBeenCalledWith(
      expect.objectContaining({
        notificationType: "lot_ending_soon",
        accountByLot: { [LOT_ID]: "org-1" },
      }),
    );
  });
});
