import * as cheerio from "cheerio";

export interface ExtractedPage {
  title: string;
  text: string;
  links: string[];
}

/**
 * Turn an HTML page into clean, heading-aware text for chunking.
 * Navigation, footers, scripts and cookie banners are dropped; headings become markdown
 * so the chunker can keep sections together.
 */
export function extractFromHtml(html: string, baseUrl?: string): ExtractedPage {
  const $ = cheerio.load(html);
  const title = ($("title").first().text() || $("h1").first().text() || "Untitled").trim();

  const links: string[] = [];
  if (baseUrl) {
    $("a[href]").each((_, el) => {
      const href = $(el).attr("href");
      if (!href) return;
      try {
        const url = new URL(href, baseUrl);
        url.hash = "";
        links.push(url.toString());
      } catch {
        /* ignore malformed hrefs */
      }
    });
  }

  $("script, style, noscript, svg, iframe, nav, footer, header nav, form, [aria-hidden=true], .cookie, #cookie-banner").remove();
  const root = $("main").length ? $("main") : $("body");

  const parts: string[] = [];
  root.find("h1, h2, h3, h4, p, li, td, th, blockquote, dt, dd").each((_, el) => {
    const tag = el.tagName.toLowerCase();
    const text = $(el).text().replace(/\s+/g, " ").trim();
    if (!text) return;
    if (/^h[1-4]$/.test(tag)) parts.push(`${"#".repeat(Number(tag[1]))} ${text}`);
    else if (tag === "li") parts.push(`- ${text}`);
    else parts.push(text);
  });

  const text = parts.length ? parts.join("\n\n") : root.text().replace(/\s+/g, " ").trim();
  return { title, text, links: [...new Set(links)] };
}
