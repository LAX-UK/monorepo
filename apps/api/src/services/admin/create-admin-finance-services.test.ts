import { SurfaceLegalEntityAccessPolicy } from "@auction/finance-runtime";
import { describe, expect, it, vi } from "vitest";

const alert = vi.hoisted(() => vi.fn());
vi.mock("../../infrastructure/books-connection-audit-alerts.js", () => ({
  createBooksConnectionAuditFailureAlert: () => alert,
}));

import { createAdminFinanceServices } from "./create-admin-finance-services.js";

describe("createAdminFinanceServices", () => {
  it("passes the audit-failure alert into the Books connection service", async () => {
    const services = createAdminFinanceServices({
      accountingScope: { access: new SurfaceLegalEntityAccessPolicy(), surface: "bid_admin" },
      booksConnection: {
        connect: null,
        registry: { list: async () => [], connect: async () => ({}), disconnect: async () => true },
      },
      domainEventSink: {
        publish: async () => {
          throw new Error("audit down");
        },
      },
      env: { LOG_LEVEL: "silent", NODE_ENV: "test" },
    } as never);
    await services.books.disconnect({ organizationId: "20121345788", actorUserId: "u" });
    expect(alert).toHaveBeenCalledWith("books_connection.disconnected", "20121345788");
  });
});
