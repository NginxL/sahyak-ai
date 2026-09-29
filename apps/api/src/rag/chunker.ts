export interface ChunkOptions {
  /** Target maximum characters per chunk. */
  maxChars?: number;
  /** Characters of trailing context carried into the next chunk. */
  overlap?: number;
}

/**
 * Structure-aware chunker.
 * Splits on markdown headings and blank lines first, so chunks follow the document's own sections,
 * then packs paragraphs up to `maxChars`. Each chunk is prefixed with its nearest heading, which keeps
 * short chunks meaningful on their own ("## Timings" + "Mon–Sat 10am–8pm").
 */
export function chunkText(text: string, { maxChars = 900, overlap = 120 }: ChunkOptions = {}): string[] {
  const normalized = text.replace(/\r\n/g, "\n").replace(/[ \t]+/g, " ").trim();
  if (!normalized) return [];

  const blocks = normalized.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const chunks: string[] = [];
  let heading = "";
  let current = "";

  const flush = () => {
    const body = current.trim();
    if (body) chunks.push(heading && !body.startsWith(heading) ? `${heading}\n${body}` : body);
    current = "";
  };

  for (const block of blocks) {
    if (/^#{1,6}\s/.test(block) && block.split("\n").length === 1) {
      flush();
      heading = block;
      continue;
    }
    for (const piece of splitLong(block, maxChars)) {
      if (current && current.length + piece.length + 2 > maxChars) {
        const tail = current.slice(-overlap);
        flush();
        current = overlap > 0 ? `${tail.slice(tail.indexOf(" ") + 1)} ${piece}` : piece;
      } else {
        current = current ? `${current}\n\n${piece}` : piece;
      }
    }
  }
  flush();
  return chunks;
}

/** Break a single oversized paragraph on sentence boundaries (handles the Hindi danda "।" too). */
function splitLong(block: string, maxChars: number): string[] {
  if (block.length <= maxChars) return [block];
  const sentences = block.match(/[^.!?।]+[.!?।]*\s*/g) ?? [block];
  const out: string[] = [];
  let buf = "";
  for (const s of sentences) {
    if (buf && buf.length + s.length > maxChars) {
      out.push(buf.trim());
      buf = "";
    }
    if (s.length > maxChars) {
      for (let i = 0; i < s.length; i += maxChars) out.push(s.slice(i, i + maxChars).trim());
    } else {
      buf += s;
    }
  }
  if (buf.trim()) out.push(buf.trim());
  return out;
}
