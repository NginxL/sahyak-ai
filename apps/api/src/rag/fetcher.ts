import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { HttpError } from "../http/errors.js";

const MAX_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 3;

/** True for loopback, private, link-local, CGNAT and unique-local ranges. */
export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    if (v === "::1" || v === "::") return true;
    if (v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80")) return true;
    const mapped = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    return mapped?.[1] ? isPrivateAddress(mapped[1]) : false;
  }
  const [a = 0, b = 0] = ip.split(".").map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

async function assertPublicUrl(url: URL, allowPrivate: boolean) {
  if (!["http:", "https:"].includes(url.protocol)) throw new HttpError(400, "Only http(s) URLs can be ingested");
  if (allowPrivate) return;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  if (!addresses.length) throw new HttpError(400, `Could not resolve ${host}`);
  if (addresses.some((a) => isPrivateAddress(a.address))) {
    throw new HttpError(400, "URL resolves to a private network address and was blocked (SSRF protection)");
  }
}

/**
 * Fetch a page for ingestion with SSRF protection: every hop (including redirects) must resolve
 * to a public IP, responses are capped at 2 MB, and the request times out after 10 s.
 */
export async function fetchPage(rawUrl: string, { allowPrivate = false } = {}): Promise<{ url: string; html: string; contentType: string }> {
  let url = new URL(rawUrl);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublicUrl(url, allowPrivate);
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "user-agent": "SahayakBot/0.1 (+https://github.com/alokjaiss/sahayak-ai)" },
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = new URL(res.headers.get("location")!, url);
      continue;
    }
    if (!res.ok) throw new HttpError(422, `Fetching ${url} failed with HTTP ${res.status}`);
    const contentType = res.headers.get("content-type") ?? "";
    if (!/text\/(html|plain|markdown)|application\/xhtml/.test(contentType)) {
      throw new HttpError(422, `Unsupported content type "${contentType}" at ${url}`);
    }
    const reader = res.body?.getReader();
    const decoder = new TextDecoder();
    let html = "";
    let bytes = 0;
    while (reader) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BYTES) {
        await reader.cancel();
        throw new HttpError(422, `Page ${url} is larger than 2 MB`);
      }
      html += decoder.decode(value, { stream: true });
    }
    return { url: url.toString(), html, contentType };
  }
  throw new HttpError(422, "Too many redirects");
}
