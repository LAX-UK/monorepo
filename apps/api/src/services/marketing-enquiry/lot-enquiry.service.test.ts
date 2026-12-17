import type { EnquirableLot, ITransactionRunner } from "@auction/persistence/interfaces";
import { type EnquiryIntakeInput, enquiryIntakeSchema } from "@auction/validators";
import { describe, expect, it, vi } from "vitest";
import {
  InMemoryEnquiryRouting,
  InMemoryMarketingEnquiries,
} from "../../testing/in-memory-marketing-enquiries.js";
import type { IDomainEventSink } from "../domain-event-sink.js";
import { MarketingEnquiryService } from "./marketing-enquiry.service.js";

const KNOWN_LOT = "5b1d3c1e-7b4d-4e0a-9d1f-0000000000a1";
const SOLD_LOT = "5b1d3c1e-7b4d-4e0a-9d1f-0000000000a2";
const UNKNOWN_LOT = "5b1d3c1e-7b4d-4e0a-9d1f-0000000000ff";

const ENQUIRABLE: EnquirableLot = {
  lotId: KNOWN_LOT,
  departmentSlug: "paintings",
  snapshot: {
    lotNumber: 12,
    title: "Untitled (Blue)",
    artistName: "Jane Doe",
    saleId: "5b1d3c1e-7b4d-4e0a-9d1f-0000000000b1",
    saleTitle: "Modern and Post-War Art",
    estimateLowMinor: 200_000,
    estimateHighMinor: 300_000,
    estimateCurrency: "GBP",
    picturePath: "lots/blue.jpg",
  },
};

const parse = (body: unknown) => enquiryIntakeSchema.parse(body) as EnquiryIntakeInput;

const person = { name: "Test Sender", email: "sender@example.com" };
const lotEnquiry = (lotId: string, extra: Record<string, unknown> = {}) =>
  parse({ intent: "lot", ...person, lotId, ...extra });

function setup(rules: { departmentSlug: string | null; assignedToUserId: string }[] = []) {
  const enquiries = new InMemoryMarketingEnquiries();
  const routing = new InMemoryEnquiryRouting();
  routing.rules = rules;
  const publish = vi.fn().mockResolvedValue(undefined);
  const events: IDomainEventSink = { publish, withTx: () => events };
  const transactionRunner = {
    runInTransaction: (fn: (tx: unknown) => Promise<unknown>) => fn({}),
  } as unknown as ITransactionRunner;
  const findEnquirable = vi.fn(async (lotId: string) => (lotId === KNOWN_LOT ? ENQUIRABLE : null));
  const send = vi.fn().mockResolvedValue(undefined);
  const service = new MarketingEnquiryService({
    enquiries,
    routing,
    attachments: { claimInTransaction: vi.fn() },
    lots: { findEnquirable },
    transactionRunner,
    events,
    alert: { notify: vi.fn().mockResolvedValue(undefined) },
    acknowledgement: { send },
  });
  return { service, enquiries, publish, findEnquirable, send };
}

describe("lot enquiry intake", () => {
  it("stores an enquiry about an enquirable lot as a lot enquiry, with its message", async () => {
    const { service, enquiries, findEnquirable } = setup();
    await service.submit(lotEnquiry(KNOWN_LOT, { message: "Is the work still available?" }));

    expect(findEnquirable).toHaveBeenCalledWith(KNOWN_LOT);
    expect(enquiries.rows[0]).toMatchObject({ intent: "lot", topic: "buying" });
    expect(enquiries.rows[0]?.message).toContain("Lot 12, Untitled (Blue)");
    expect(enquiries.rows[0]?.message).toContain("Is the work still available?");
  });

  it("writes the snapshot with the enquiry, as the server loaded it", async () => {
    const { service, enquiries } = setup();
    await service.submit(lotEnquiry(KNOWN_LOT));

    const id = enquiries.rows[0]?.id as string;
    expect(enquiries.lots.get(id)).toEqual({ lotId: KNOWN_LOT, ...ENQUIRABLE.snapshot });
    const detail = await enquiries.findByRef(id);
    expect(detail?.lot).toMatchObject({
      title: "Untitled (Blue)",
      saleTitle: ENQUIRABLE.snapshot.saleTitle,
    });
  });

  it("stores a message when the sender wrote none", async () => {
    const { service, enquiries } = setup();
    await service.submit(lotEnquiry(KNOWN_LOT));
    expect(enquiries.rows[0]?.message).toBe("About Lot 12, Untitled (Blue). No message was added.");
  });

  it("sets the department from the lot's sale, announces it, and routes by it", async () => {
    const { service, enquiries, publish } = setup([
      { departmentSlug: "paintings", assignedToUserId: "sofia" },
      { departmentSlug: null, assignedToUserId: "tom" },
    ]);
    await service.submit(lotEnquiry(KNOWN_LOT));

    expect(enquiries.rows[0]).toMatchObject({
      departmentSlug: "paintings",
      assignedToUserId: "sofia",
    });
    expect(publish.mock.calls[0]?.[0].payload).toEqual({
      enquiryId: enquiries.rows[0]?.id,
      intent: "lot",
      department: "paintings",
    });
    expect(JSON.stringify(publish.mock.calls)).not.toContain("Untitled");
  });

  it("leaves the department empty when the sale has none, and uses the fallback specialist", async () => {
    const { service, enquiries, findEnquirable } = setup([
      { departmentSlug: null, assignedToUserId: "tom" },
    ]);
    findEnquirable.mockResolvedValueOnce({ ...ENQUIRABLE, departmentSlug: null });
    await service.submit(lotEnquiry(KNOWN_LOT));
    expect(enquiries.rows[0]).toMatchObject({
      intent: "lot",
      departmentSlug: null,
      assignedToUserId: "tom",
    });
  });

  it("falls back to a general enquiry for a lot the page does not offer Enquire for", async () => {
    // The reader returns null for a lot that is sold, live, withdrawn, deleted or in a non-public sale.
    const { service, enquiries, findEnquirable, publish } = setup();
    await service.submit(lotEnquiry(SOLD_LOT, { message: "Hello, is this one available?" }));

    expect(findEnquirable).toHaveBeenCalledWith(SOLD_LOT);
    expect(enquiries.rows[0]).toMatchObject({
      intent: "general",
      topic: "buying",
      message: "Hello, is this one available?",
      departmentSlug: null,
    });
    expect(enquiries.lots.size).toBe(0);
    expect(publish.mock.calls[0]?.[0].payload).toEqual({
      enquiryId: enquiries.rows[0]?.id,
      intent: "general",
    });
  });

  it("falls back to a general enquiry for an id that is no lot, without an error", async () => {
    const { service, enquiries } = setup();
    const result = await service.submit(lotEnquiry(UNKNOWN_LOT));
    expect(result.reference).toBe("E-1001");
    expect(enquiries.rows[0]).toMatchObject({ intent: "general" });
    expect(enquiries.lots.size).toBe(0);
  });

  it("stores a lot enquiry as general when no lot reader is wired", async () => {
    const enquiries = new InMemoryMarketingEnquiries();
    const events: IDomainEventSink = { publish: vi.fn(), withTx: () => events };
    const service = new MarketingEnquiryService({
      enquiries,
      routing: new InMemoryEnquiryRouting(),
      attachments: { claimInTransaction: vi.fn() },
      transactionRunner: {
        runInTransaction: (fn: (tx: unknown) => Promise<unknown>) => fn({}),
      } as unknown as ITransactionRunner,
      events,
      alert: { notify: vi.fn() },
    });
    await service.submit(lotEnquiry(KNOWN_LOT));
    expect(enquiries.rows[0]).toMatchObject({ intent: "general" });
  });

  it("names the work in the sender's receipt, and acknowledges a fallback as a general enquiry", async () => {
    const { service, send } = setup();
    await service.submit(lotEnquiry(KNOWN_LOT));
    await service.submit(lotEnquiry(SOLD_LOT));

    expect(send.mock.calls[0]?.[1]).toEqual({
      kind: "lot",
      work: "Lot 12, Untitled (Blue)",
      photoCount: 0,
    });
    expect(send.mock.calls[1]?.[1]).toMatchObject({ kind: "general", topicLabel: "Buying" });
    expect(send.mock.calls[1]?.[1]).not.toHaveProperty("work");
  });

  it("keeps the sender's own source page", async () => {
    const { service, enquiries } = setup();
    await service.submit(lotEnquiry(KNOWN_LOT, { sourcePage: "/contact" }));
    expect(enquiries.rows[0]?.sourcePage).toBe("/contact");
  });
});
