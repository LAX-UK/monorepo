import { REQUEST_TIMEOUT_MS } from "./firewall-client.mjs";
import { isIPv4 } from "./rules.mjs";

const ECHO_SERVICES = ["https://api.ipify.org", "https://checkip.amazonaws.com"];
const MAX_ECHO_BYTES = 64;

async function readCapped(res) {
  if (!res.body?.getReader) return (await res.text()).slice(0, MAX_ECHO_BYTES);
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  while (size < MAX_ECHO_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
  }
  await reader.cancel().catch(() => {});
  return Buffer.concat(chunks).subarray(0, MAX_ECHO_BYTES).toString("utf8");
}

/** Ask independent echo services for the runner's IPv4 address; they must agree. */
export async function discoverAddress(fetchImpl = fetch, services = ECHO_SERVICES) {
  const answers = await Promise.all(
    services.map(async (service) => {
      const res = await fetchImpl(service, {
        redirect: "error",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error("unavailable");
      return (await readCapped(res)).trim();
    }),
  );
  const [first] = answers;
  if (!isIPv4(first) || answers.some((answer) => answer !== first)) throw new Error("unavailable");
  return first;
}
