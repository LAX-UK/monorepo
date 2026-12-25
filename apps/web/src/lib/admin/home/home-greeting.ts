import { LONDON_TIME_ZONE, formatTime } from "@auction/datetime";
import { staffFirstName } from "@auction/identity-contracts";

/**
 * The title of Home: "Good morning, Alex", "Good afternoon, Alex" or "Good evening, Alex" by the
 * London hour (before noon, before six, then evening), and plain "Home" when the person's name is
 * unknown.
 */
export function homeGreeting(now: Date, name: string | null | undefined): string {
  const first = staffFirstName(name);
  if (!first) return "Home";
  const hour = Number(formatTime(now, LONDON_TIME_ZONE).slice(0, 2));
  const part = hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
  return `Good ${part}, ${first}`;
}
