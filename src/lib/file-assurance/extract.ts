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

const BLOCKED = /\.(exe|msi|bat|cmd|com|scr|ps1|vbs|js|jar|sh|app|dll|xlsm|xltm|docm|dotm|pptm|rar|7z|gz|tar|iso)$/i;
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
          // Pictures (a pasted or drawn signature, a logo) and ink become "[image]" so a signed box isn't read as empty.
          .replace(/<pic:pic\b|<v:imagedata\b|<w14?:contentPart\b/g, " [image] $&")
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
 * Fonts with a ToUnicode map (Word's "Save as PDF" uses these, with 2-byte
 * glyph codes) are decoded through it. Scanned PDFs return nothing and go to OCR.
 */
export function pdfText(buf: Buffer): string {
  const src = buf.toString("latin1");
  const objects = new Map<string, { dict: string; start: number; end: number }>();
  for (const m of src.matchAll(/(\d+) \d+ obj\b([\s\S]*?)endobj/g)) {
    const body = m[2];
    const s = body.search(/stream\r?\n/);
    const offset = m.index! + m[0].indexOf(body);
    if (s < 0) objects.set(m[1], { dict: body, start: -1, end: -1 });
    else {
      const head = body.slice(s).match(/^stream\r?\n/)![0];
      objects.set(m[1], { dict: body.slice(0, s), start: offset + s + head.length, end: offset + body.indexOf("endstream", s) });
    }
  }
  const streamOf = (o: { dict: string; start: number; end: number }) => {
    if (o.start < 0) return null;
    const raw = buf.subarray(o.start, o.end);
    if (!/FlateDecode/.test(o.dict)) return raw;
    try { return inflateSync(raw); } catch { try { return inflateSync(raw.subarray(0, raw.length - 2)); } catch { return null; } }
  };

  // Fonts: resource name → { two-byte codes?, glyph code → text }.
  type Font = { wide: boolean; map: Map<number, string> | null };
  const fontByObj = new Map<string, Font>();
  for (const [num, o] of objects) {
    if (!/\/Type\s*\/Font\b/.test(o.dict) || /\/Subtype\s*\/CIDFont/.test(o.dict)) continue;
    const tu = o.dict.match(/\/ToUnicode\s+(\d+) \d+ R/)?.[1];
    const cm = tu && objects.get(tu) ? streamOf(objects.get(tu)!) : null;
    fontByObj.set(num, { wide: /\/Subtype\s*\/Type0/.test(o.dict), map: cm ? toUnicodeMap(cm.toString("latin1")) : null });
  }
  const fonts = new Map<string, Font>();
  const addFontDict = (d: string) => { for (const f of d.matchAll(/\/([^\s/<>\[\]()]+)\s+(\d+) \d+ R/g)) if (fontByObj.has(f[2])) fonts.set(f[1], fontByObj.get(f[2])!); };
  for (const m of src.matchAll(/\/Font\s*(<<[\s\S]*?>>|(\d+) \d+ R)/g)) addFontDict(m[2] ? objects.get(m[2])?.dict ?? "" : m[1]);

  const decode = (bytes: number[], font: Font | undefined) => {
    if (!font?.map) return String.fromCharCode(...bytes);
    let out = "";
    for (let i = 0; i < bytes.length; i += font.wide ? 2 : 1) {
      const code = font.wide ? (bytes[i] << 8) | (bytes[i + 1] ?? 0) : bytes[i];
      out += font.map.get(code) ?? "";
    }
    return out;
  };
  const literal = (s: string) => {
    const out: number[] = [];
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c !== "\\") { out.push(c.charCodeAt(0) & 255); continue; }
      const n = s[++i];
      if (/[0-7]/.test(n)) { let o = n; while (o.length < 3 && /[0-7]/.test(s[i + 1] ?? "")) o += s[++i]; out.push(parseInt(o, 8) & 255); }
      else out.push(({ n: 10, r: 13, t: 9, b: 8, f: 12 } as Record<string, number>)[n] ?? n.charCodeAt(0));
    }
    return out;
  };
  const hex = (h: string) => { const t = h.replace(/[^0-9a-f]/gi, ""); const out: number[] = []; for (let i = 0; i < t.length; i += 2) out.push(parseInt(t.slice(i, i + 2).padEnd(2, "0"), 16)); return out; };
  const str = (tok: string, font: Font | undefined) => decode(tok.startsWith("<") ? hex(tok.slice(1, -1)) : literal(tok.slice(1, -1)), font);

  // Pictures and drawings placed on the page (a signature, a logo): resource name → shown as "[image]".
  const pictures = new Set<string>();
  for (const m of src.matchAll(/\/XObject\s*(<<[\s\S]*?>>|(\d+) \d+ R)/g)) {
    const d = m[2] ? objects.get(m[2])?.dict ?? "" : m[1];
    for (const x of d.matchAll(/\/([^\s/<>\[\]()]+)\s+(\d+) \d+ R/g)) if (/\/Subtype\s*\/(Image|Form)/.test(objects.get(x[2])?.dict ?? "")) pictures.add(x[1]);
  }

  const out: string[] = [];
  const OPS = /\/([^\s/<>\[\]()]+)\s+Do\b|\/([^\s/<>\[\]()]+)\s+[-\d.]+\s+Tf|(\((?:\\.|[^\\)])*\)|<[0-9A-Fa-f\s]*>)\s*(?:Tj|'|")|\[((?:\\.|\((?:\\.|[^\\)])*\)|[^\]])*)\]\s*TJ|[-\d.]+\s+([-\d.]+)\s+T[dD]\b|[-\d.]+\s+[-\d.]+\s+[-\d.]+\s+[-\d.]+\s+[-\d.]+\s+([-\d.]+)\s+Tm\b|\b(T\*|ET)\b/g;
  for (const [, o] of objects) {
    if (o.start < 0 || /\/Subtype\s*\/(Image|Form)|\/Type\s*\/(XRef|ObjStm|Metadata)|\/Length1|\/FontFile/.test(o.dict) || /\/ToUnicode/.test(o.dict)) continue;
    const body = streamOf(o);
    if (!body) continue;
    const s = body.toString("latin1");
    if (!/T[Jj]|\sDo\b/.test(s) || /begincmap/.test(s)) continue;
    let font: Font | undefined;
    let line = "";
    let y: number | null = null;
    const flush = () => { if (line.trim()) out.push(line); line = ""; };
    for (const m of s.matchAll(OPS)) {
      if (m[1]) { if (pictures.has(m[1])) line += " [image] "; }
      else if (m[2]) font = fonts.get(m[2]);
      else if (m[3]) line += str(m[3], font);
      else if (m[4] !== undefined) {
        for (const part of m[4].matchAll(/\((?:\\.|[^\\)])*\)|<[0-9A-Fa-f\s]*>|(-?[\d.]+)/g)) {
          if (part[1] !== undefined) { if (Number(part[1]) < -200 && !line.endsWith(" ")) line += " "; }
          else line += str(part[0], font);
        }
      } else if (m[5] !== undefined) { if (Number(m[5]) !== 0) flush(); }
      else if (m[6] !== undefined) { const ny = Number(m[6]); if (y !== null && Math.abs(ny - y) > 1) flush(); y = ny; }
      else if (m[7] === "T*") flush();
    }
    flush();
    out.push("");
  }
  // Signatures added on top of the page: drawn or stamped (Preview, Adobe Fill & Sign), a digital signature, typed form boxes.
  for (const [, o] of objects) {
    if (/\/Subtype\s*\/(Ink|Stamp)\b/.test(o.dict)) out.push("[signature mark]");
    else if (/\/FT\s*\/Sig\b/.test(o.dict) && /\/V\s+\d+ \d+ R/.test(o.dict)) out.push("[digital signature]");
    else {
      const label = o.dict.match(/\/T\s*(\((?:\\.|[^\\)])*\))/)?.[1];
      const value = o.dict.match(/\/V\s*(\((?:\\.|[^\\)])*\))/)?.[1];
      if (label && value) out.push(`${pdfString(literal(label.slice(1, -1)))}: ${pdfString(literal(value.slice(1, -1)))}`);
    }
  }
  return out.join("\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** A PDF text string: UTF-16 with a byte-order mark, else one byte a character. */
const pdfString = (b: number[]) => (b[0] === 0xfe && b[1] === 0xff ? new TextDecoder("utf-16be").decode(Uint8Array.from(b.slice(2))) : String.fromCharCode(...b)).trim();

/** A ToUnicode CMap: glyph code → text (bfchar and bfrange). */
function toUnicodeMap(cm: string) {
  const map = new Map<number, string>();
  const u16 = (h: string) => { const t = h.replace(/[^0-9a-f]/gi, ""); let r = ""; for (let i = 0; i + 4 <= t.length; i += 4) r += String.fromCharCode(parseInt(t.slice(i, i + 4), 16)); return r; };
  for (const block of cm.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const p of block[1].matchAll(/<([0-9a-f]+)>\s*<([0-9a-f]+)>/gi)) map.set(parseInt(p[1], 16), u16(p[2]));
  for (const block of cm.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const p of block[1].matchAll(/<([0-9a-f]+)>\s*<([0-9a-f]+)>\s*(<([0-9a-f]+)>|\[([^\]]*)\])/gi)) {
      const lo = parseInt(p[1], 16), hi = parseInt(p[2], 16);
      if (hi - lo > 65535) continue;
      if (p[4]) { const base = parseInt(p[4], 16); for (let c = lo; c <= hi; c++) map.set(c, String.fromCharCode(base + (c - lo))); }
      else [...p[5].matchAll(/<([0-9a-f]+)>/gi)].forEach((d, i) => map.set(lo + i, u16(d[1])));
    }
  }
  return map;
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
      return readable(text) < 40 ? { kind: "skip", reason: "Scanned PDF with no readable text. Check the original by hand." } : { kind: "text", text };
    }
    if (/\.(txt|md)$/.test(lower)) return textOrSkip(decodeText(buf));
  } catch (error) {
    return { kind: "skip", reason: `Couldn't read the file (${error instanceof Error ? error.message : "unknown error"}).` };
  }
  return { kind: "skip", reason: "File type not supported." };
}

/** Characters of real text, leaving out the picture markers (a scanned page is only "[image]"). */
const readable = (text: string) => text.replace(/\[(image|signature mark|digital signature)\]|\s/g, "").length;

/** Photos and scanned PDFs: worth trying OCR on. */
export function needsOcr(name: string, buf: Buffer) {
  const lower = name.toLowerCase();
  if (/\.(heic|heif)$/.test(lower) || buf.length > MAX_FILE_BYTES || BLOCKED.test(lower) || activeContent(name, buf)) return false;
  if (IMAGE.test(lower)) return true;
  if (!lower.endsWith(".pdf")) return false;
  try {
    return readable(pdfText(buf)) < 40;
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
