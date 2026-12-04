import { saleRegistration } from "@auction/db/schema";
import { and, eq, ne } from "drizzle-orm";

/**
 * Approved registrations that people asked for or the desk made. A row made so an online bidder
 * has a paddle is not one: bids and bookings carry their own weight wherever they matter (the
 * delete guards count bids and payments), so the rows made for them add nothing.
 */
export const approvedRegistrationByPeople = () =>
  and(eq(saleRegistration.status, "approved"), ne(saleRegistration.origin, "automatic"));
