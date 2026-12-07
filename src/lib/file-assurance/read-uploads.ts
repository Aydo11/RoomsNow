import { extract, needsOcr } from "./extract";
import { ocrBudget, ocrText } from "./ocr";
import { activeContent, clamavEnabled, clamScan } from "./safety";

/**
 * Reads uploaded documents into one block of text, in memory. Scans are read
 * with OCR; anything unreadable comes back as a note for the user. Throws if
 * the virus scanner is down.
 */
export async function readUploads(files: File[]): Promise<{ text: string; notes: string[] }> {
  const notes: string[] = [];
  const parts: string[] = [];
  const budget = ocrBudget();
  for (const f of files) {
    const name = f.name.slice(0, 200);
    const data = Buffer.from(await f.arrayBuffer());
    if (clamavEnabled() && (await clamScan(data)) !== "OK") {
      notes.push(`${name}: not read (the virus scan flagged it).`);
      continue;
    }
    if (needsOcr(name, data)) {
      const t = await ocrText(name, data, budget).catch(() => "");
      if (t.replace(/\s/g, "").length >= 40) parts.push(`[${name}]\n${t}`);
      else notes.push(`${name}: a scan we couldn't read. Paste the text instead.`);
      continue;
    }
    const e = extract(name, data);
    if (e.kind === "text") parts.push(`[${name}]\n${e.text}`);
    else if (e.kind === "table") parts.push(`[${name}]\n${e.rows.map((r) => r.join(" | ")).join("\n")}`);
    else notes.push(`${name}: ${e.reason}`);
  }
  return { text: parts.join("\n\n"), notes };
}

/** The blank form for Form Filler: a .docx only, virus-scanned and free of macros. */
export async function readTemplate(f: unknown): Promise<{ data: Buffer; name: string } | { error: string; status: number }> {
  if (!f || typeof f === "string" || !(f as File).size) return { error: "Upload the blank form.", status: 400 };
  const file = f as File;
  const name = file.name.slice(0, 200);
  if (!/\.docx$/i.test(name)) return { error: "The form needs to be a Word .docx file. Open a PDF or .doc form in Word and save it as .docx first.", status: 400 };
  if (file.size > 25 * 1024 * 1024) return { error: "The form is over 25MB.", status: 413 };
  const data = Buffer.from(await file.arrayBuffer());
  const unsafe = activeContent(name, data);
  if (unsafe) return { error: unsafe, status: 400 };
  if (clamavEnabled() && (await clamScan(data)) !== "OK") return { error: "The form didn't pass the virus scan.", status: 400 };
  return { data, name };
}
