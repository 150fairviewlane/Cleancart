import pLimit from "p-limit";
import { config } from "./config.js";

// One shared limiter so all users together never exceed the SerpApi concurrency.
export const serpLimit = pLimit(config.serpApiConcurrency);

export async function fetchJson(url, { timeoutMs = 15000, headers } = {}) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { "User-Agent": "CleanCart/1.0", ...headers },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status} from ${new URL(url).host}: ${body.slice(0, 200)}`);
  }
  return res.json();
}
