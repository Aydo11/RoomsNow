import { createHash } from "crypto";
import { inflateSync } from "zlib";
import { parseCsv } from "../csv-import";
import { readZip } from "./zip";
import { activeContent } from "./safety";

/**
 * Turns one uploaded file into rows (spreadsheets) or text (documents), in
 * memory only. Nothing here writes to disk or logs file content.
 */

export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const MAX_BATCH_BYTES = 200 * 1024 * 1024;

export type Extracted =
  | { kind: "table"; rows: string[][]; sheet?: string }
  | { kind: "text"; text: string }
  | { kind: "skip"; reason: string };

export type FileMeta = { name: string; size: number; sha256: string; type: string; modified?: string };

const BLOCKED = /\.(exe|msi|bat|cmd|com|scr|ps1|vbs|js|jar|sh|app|dll|xlsm|xltm|docm|dotm|pptm|zip|rar|7z|gz|tar|iso)$/i;
const IMAGE = /\.(jpe?g|png|heic|heif|gif|webp|tiff?)$/i;

export function fileMeta(name: string, buf: Buffer, lastModified?: number): FileMeta {
  const ext = (name.match(/\.([a-z0-9]+)$/i)?.[1] ?? "").toLowerCase();
  return {
    name,
    size: buf.length,
    sha256: createHash("sha256").update(buf).digest("hex"),
    type: ext || "unknown",
    modified: lastModified ? new Date(lastModified).toISOString() : undefined,
  };
}

/** Text from bytes: UTF-8 (with or without BOM), falling back to Windows-1252 for RMS exports. */
export function decodeText(buf: Buffer): string {
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return buf.subarray(3).toString("utf8");
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder("windows-1252").decode(buf);
  }
}

/** Picks comma, semicolon or tab from the first line. */
export function parseDelimited(text: string): string[][] {
  const first = text.split(/\r?\n/, 1)[0] ?? "";
  const counts = { ",": first.split(",").length, ";": first.split(";").length, "\t": first.split("\t").length };
  const delim = (Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0]) as "," | ";" | "\t";
  return parseCsv(text, delim);
}

const xmlText = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, "&");

/** Word body text, with table cells separated by " | " and paragraphs by new lines. Includes headers and footers. */
export function docxText(buf: Buffer): string {
  const zip = readZip(buf);
  const parts = [...zip.keys()].filter((k) => /^word\/(document|header\d*|footer\d*)\.xml$/.test(k)).sort((a) => (a === "word/document.xml" ? -1 : 1));
  return parts
    .map((k) =>
      xmlText(
        zip.get(k)!.toString("utf8")
          .replace(/<w:tab\/>/g, "\t")
          // Paragraphs inside a table cell stay on one line; each row is a line.
          .replace(/<w:tc>[\s\S]*?<\/w:tc>/g, (tc) => tc.replace(/<\/w:p>/g, " "))
          .replace(/<\/w:tc>/g, " | ")
          .replace(/<\/w:tr>/g, "\n")
          .replace(/<\/w:p>|<w:br\/>/g, "\n")
          .replace(/<[^>]+>/g, ""),
      ),
    )
    .join("\n")
    .replace(/ {2,}/g, " ")
    .replace(/[ \t|]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function odtText(buf: Buffer): string {
  const xml = readZip(buf).get("content.xml")?.toString("utf8") ?? "";
  return xmlText(xml.replace(/<\/table:table-cell>/g, " | ").replace(/<\/text:(p|h)>/g, "\n").replace(/<[^>]+>/g, "")).trim();
}

export function rtfText(s: string): string {
  return s
    .replace(/\\par[d]?/g, "\n")
    .replace(/\\'([0-9a-f]{2})/gi, (_, h) => new TextDecoder("windows-1252").decode(Buffer.from([parseInt(h, 16)])))
    .replace(/\{\\\*[^{}]*\}/g, "")
    .replace(/\\[a-z]+-?\d* ?/gi, "")
    .replace(/[{}]/g, "")
    .trim();
}

/** Sheet names and rows of an .xlsx file. */
export function xlsxSheets(buf: Buffer): { name: string; rows: string[][] }[] {
  const zip = readZip(buf);
  const shared: string[] = [];
  const ss = zip.get("xl/sharedStrings.xml")?.toString("utf8") ?? "";
  for (const si of ss.match(/<si>[\s\S]*?<\/si>/g) ?? []) shared.push(xmlText((si.match(/<t[^>]*>[\s\S]*?<\/t>/g) ?? []).map((t) => t.replace(/<[^>]+>/g, "")).join("")));
  const wb = zip.get("xl/workbook.xml")?.toString("utf8") ?? "";
  const names = [...wb.matchAll(/<sheet [^>]*name="([^"]+)"/g)].map((m) => xmlText(m[1]));
  const sheets: { name: string; rows: string[][] }[] = [];
  for (let i = 1; zip.has(`xl/worksheets/sheet${i}.xml`); i += 1) {
    const xml = zip.get(`xl/worksheets/sheet${i}.xml`)!.toString("utf8");
    const rows: string[][] = [];
    for (const r of xml.match(/<row[^>]*>[\s\S]*?<\/row>/g) ?? []) {
      const row: string[] = [];
      for (const c of r.match(/<c [^>]*?(\/>|>[\s\S]*?<\/c>)/g) ?? []) {
        const ref = c.match(/r="([A-Z]+)\d+"/)?.[1] ?? "";
        const col = [...ref].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
        const t = c.match(/t="([^"]+)"/)?.[1];
        const v = c.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? c.match(/<t[^>]*>([\s\S]*?)<\/t>/)?.[1] ?? "";
        let value = t === "s" ? shared[Number(v)] ?? "" : xmlText(v);
        // Dates arrive as serial numbers; leave converting to the date parser.
        if (!t && /^\d{5}(\.\d+)?$/.test(value)) value = `#serial:${value}`;
        row[col >= 0 ? col : row.length] = value;
      }
      rows.push(Array.from(row, (x) => x ?? ""));
    }
    sheets.push({ name: names[i - 1] ?? `Sheet ${i}`, rows });
  }
  return sheets;
}

/**
 * Text from a PDF's content streams (Flate or uncompressed, Tj/TJ operators).
 * Good enough for PDFs exported from Word or a case system; scanned PDFs
 * return nothing and are reported as "Not checked".
 */
export function pdfText(buf: Buffer): string {
  const src = buf.toString("latin1");
  const out: string[] = [];
  const re = /stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const start = m.index + m[0].length;
    const end = src.indexOf("endstream", start);
    if (end < 0) break;
    const dict = src.slice(Math.max(0, m.index - 300), m.index);
    if (/\/Subtype\s*\/Image/.test(dict)) continue;
    let body = buf.subarray(start, end);
    if (/FlateDecode/.test(dict)) {
      try { body = inflateSync(body); } catch { continue; }
    }
    const s = body.toString("latin1");
    if (!/T[Jj]/.test(s)) continue;
    for (const line of s.split(/\n/)) {
      const parts: string[] = [];
      for (const t of line.matchAll(/\(((?:\\.|[^\\)])*)\)\s*Tj|\[((?:\\.|[^\]])*)\]\s*TJ/g)) {
        const raw = t[1] ?? (t[2].match(/\(((?:\\.|[^\\)])*)\)/g) ?? []).map((x) => x.slice(1, -1)).join("");
        parts.push(raw.replace(/\\([()\\])/g, "$1").replace(/\\n/g, "\n").replace(/\\(\d{3})/g, (_, o) => String.fromCharCode(parseInt(o, 8))));
      }
      if (parts.length) out.push(parts.join(""));
      else if (/\bT\*|\bTd|\bTD|\bET\b/.test(line)) out.push("\n");
    }
  }
  return out.join(" ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Reads one file. Unreadable or unsupported files come back as "skip" with the reason. */
export function extract(name: string, buf: Buffer, sheet?: string): Extracted {
  const lower = name.toLowerCase();
  if (BLOCKED.test(lower)) return { kind: "skip", reason: "Blocked file type: programs, macro files and archives can't be checked." };
  if (buf.length > MAX_FILE_BYTES) return { kind: "skip", reason: "Over the 25MB limit." };
  const unsafe = activeContent(name, buf);
  if (unsafe) return { kind: "skip", reason: unsafe };
  if (/\.(heic|heif)$/.test(lower)) return { kind: "skip", reason: "iPhone HEIC photo: save it as JPG or PDF and upload again." };
  if (IMAGE.test(lower)) return { kind: "skip", reason: "Photo or scan with no readable text. Check the original by hand." };
  try {
    if (/\.(csv|tsv)$/.test(lower)) return { kind: "table", rows: parseDelimited(decodeText(buf)) };
    if (lower.endsWith(".xlsx")) {
      const sheets = xlsxSheets(buf);
      const chosen = sheets.find((s) => s.name === sheet) ?? sheets[0];
      return chosen ? { kind: "table", rows: chosen.rows, sheet: chosen.name } : { kind: "skip", reason: "The workbook has no sheets." };
    }
    if (lower.endsWith(".xls")) return { kind: "skip", reason: "Old .xls format: open it and save as .xlsx or CSV." };
    if (lower.endsWith(".docx")) return textOrSkip(docxText(buf));
    if (lower.endsWith(".doc")) return { kind: "skip", reason: "Old .doc format: open it and save as .docx or PDF." };
    if (lower.endsWith(".odt")) return textOrSkip(odtText(buf));
    if (lower.endsWith(".rtf")) return textOrSkip(rtfText(decodeText(buf)));
    if (lower.endsWith(".pdf")) {
      const text = pdfText(buf);
      return text.replace(/\s/g, "").length < 40 ? { kind: "skip", reason: "Scanned PDF with no readable text. Check the original by hand." } : { kind: "text", text };
    }
    if (/\.(txt|md)$/.test(lower)) return textOrSkip(decodeText(buf));
  } catch (error) {
    return { kind: "skip", reason: `Couldn't read the file (${error instanceof Error ? error.message : "unknown error"}).` };
  }
  return { kind: "skip", reason: "File type not supported." };
}

/** Photos and scanned PDFs: worth trying OCR on. */
export function needsOcr(name: string, buf: Buffer) {
  const lower = name.toLowerCase();
  if (/\.(heic|heif)$/.test(lower) || buf.length > MAX_FILE_BYTES || BLOCKED.test(lower) || activeContent(name, buf)) return false;
  if (IMAGE.test(lower)) return true;
  if (!lower.endsWith(".pdf")) return false;
  try {
    return pdfText(buf).replace(/\s/g, "").length < 40;
  } catch {
    return false;
  }
}

/** The JPEG pages inside a scanned PDF (most phone and copier scans). */
export function pdfJpegs(buf: Buffer, max = 30): Buffer[] {
  const src = buf.toString("latin1");
  const out: Buffer[] = [];
  const re = /stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) && out.length < max) {
    const dict = src.slice(Math.max(0, m.index - 400), m.index);
    if (!/\/Subtype\s*\/Image/.test(dict) || !/DCTDecode/.test(dict) || /FlateDecode/.test(dict)) continue;
    const start = m.index + m[0].length;
    const end = src.indexOf("endstream", start);
    if (end < 0) break;
    out.push(buf.subarray(start, end));
  }
  return out;
}

const textOrSkip = (text: string): Extracted => (text.trim() ? { kind: "text", text } : { kind: "skip", reason: "No readable text found." });
