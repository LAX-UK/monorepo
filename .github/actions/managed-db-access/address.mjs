import { isIPv4 } from "./rules.mjs";

const ECHO_SERVICES = ["https://api.ipify.org", "https://checkip.amazonaws.com"];

/** Ask independent echo services for the runner's IPv4 address; they must agree. */
export async function discoverAddress(fetchImpl = fetch, services = ECHO_SERVICES) {
  const answers = await Promise.all(
    services.map(async (service) => {
      const res = await fetchImpl(service);
      if (!res.ok) throw new Error("unavailable");
      return (await res.text()).trim();
    }),
  );
  const [first] = answers;
  if (!isIPv4(first) || answers.some((answer) => answer !== first)) throw new Error("unavailable");
  return first;
}
