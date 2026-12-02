import { connect } from "net";
import { readZip } from "./zip";

/**
 * Safety checks before any file is read. Files are only parsed as data and
 * never opened, run or stored, but anything carrying active content (macros,
 * embedded programs, scripts) is refused outright.
 *
 * Built-in checks are static. Set CLAMD_HOST (and CLAMD_PORT, default 3310)
 * to a ClamAV daemon, e.g. a private clamav/clamav service on Render, and
 * every file is virus-scanned too. If the scanner is set but can't be
 * reached, uploads are refused rather than let through unscanned.
 */

const ZIP_DOC = /\.(docx|xlsx|odt|ods)$/i;

/** Why this file must not be read, or null if it's fine. */
export function activeContent(name: string, buf: Buffer): string | null {
  const head = buf.subarray(0, 4).toString("latin1");
  if (head.startsWith("MZ") || head === "\x7fELF" || head.startsWith("#!")) return "This is a program file, not a document.";
  const lower = name.toLowerCase();
  if (ZIP_DOC.test(lower)) {
    let parts: string[];
    try {
      parts = [...readZip(buf).keys()];
    } catch {
      return null; // Not a readable document; extract() reports that.
    }
    if (parts.some((p) => /vbaProject\.bin$|vbaData\.xml$|^Basic\/|^Scripts\//i.test(p))) return "Contains macros. Save a copy without macros (.docx/.xlsx) and upload that.";
    if (parts.some((p) => /\/(embeddings|activeX)\//i.test(p) || /oleObject\d*\.bin$/i.test(p))) return "Contains an embedded object or program. Save a copy without it and upload that.";
    return null;
  }
  if (lower.endsWith(".pdf")) {
    // PDF names can hide letters as #xx escapes (/J#61vaScript).
    const src = buf.toString("latin1").replace(/#([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
    if (/\/(JavaScript|JS|Launch|EmbeddedFile|RichMedia)\b/.test(src)) return "This PDF contains scripts or attached files. Print it to a new PDF and upload that.";
    return null;
  }
  if (lower.endsWith(".rtf") && /\\obj(data|ocx|emb|autlink)\b|\\object\b/.test(buf.toString("latin1"))) return "Contains an embedded object. Save as .docx or PDF and upload that.";
  return null;
}

export const clamavEnabled = () => Boolean(process.env.CLAMD_HOST);

/** ClamAV INSTREAM scan. Resolves "OK", or the virus name. Rejects if the scanner can't be reached. */
export function clamScan(buf: Buffer, timeoutMs = 30_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = connect(Number(process.env.CLAMD_PORT || 3310), process.env.CLAMD_HOST!);
    let reply = "";
    socket.setTimeout(timeoutMs, () => socket.destroy(new Error("Virus scanner timed out")));
    socket.on("error", reject);
    socket.on("data", (d) => (reply += d.toString()));
    socket.on("end", () => {
      const r = reply.replace(/\0/g, "").trim();
      if (/OK$/.test(r)) resolve("OK");
      else if (/FOUND$/.test(r)) resolve(r.replace(/^stream:\s*/, "").replace(/\s*FOUND$/, ""));
      else reject(new Error(`Virus scanner error: ${r.slice(0, 120)}`));
    });
    socket.on("connect", () => {
      socket.write("zINSTREAM\0");
      for (let i = 0; i < buf.length; i += 64 * 1024) {
        const chunk = buf.subarray(i, i + 64 * 1024);
        const size = Buffer.alloc(4);
        size.writeUInt32BE(chunk.length);
        socket.write(size);
        socket.write(chunk);
      }
      socket.end(Buffer.alloc(4));
    });
  });
}
