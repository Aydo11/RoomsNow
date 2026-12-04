import { NextResponse } from "next/server";
import { fileAssuranceForApi } from "@/lib/file-assurance/access";
import { MAX_BATCH_BYTES, needsOcr } from "@/lib/file-assurance/extract";
import { runAudit, type InputFile, type Roster } from "@/lib/file-assurance/run";
import { londonNow } from "@/lib/file-assurance/records";
import { clamavEnabled, clamScan } from "@/lib/file-assurance/safety";
import { ocrBudget, ocrText } from "@/lib/file-assurance/ocr";
import { unzipUploads } from "@/lib/file-assurance/zip";
import { priceTable } from "@/lib/file-assurance/credits";
import { batchHash, sealQuote } from "@/lib/file-assurance/quote";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Weighs a batch before it is audited: counts residents, support notes, risk
 * assessment entries, documents and words, and returns the price of every
 * depth, plus who it found (names go back to the uploader only, never stored).
 * Files are read in memory and dropped.
 */
export async function POST(request: Request) {
  const fa = await fileAssuranceForApi("MANAGER");
  if (!fa) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const limited = await rateLimit(`fa-quote:${fa.companyId}`, { limit: 120, windowMs: 60 * 60_000 });
  if (!limited.ok) return NextResponse.json({ error: "Too many price checks in the last hour." }, { status: 429 });
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BATCH_BYTES + 1024 * 1024) return NextResponse.json({ error: "That batch is over 200MB." }, { status: 413 });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "The files didn't arrive in one piece." }, { status: 400 });
  }
  const uploads = form.getAll("files").filter((f): f is File => typeof f !== "string");
  if (!uploads.length || uploads.length > 500) return NextResponse.json({ error: "Choose between 1 and 500 files." }, { status: 400 });
  let files: InputFile[] = await Promise.all(uploads.map(async (f) => ({ name: f.name.slice(0, 200), data: Buffer.from(await f.arrayBuffer()) })));
  try {
    files = unzipUploads(files);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "That zip couldn't be opened." }, { status: 400 });
  }
  const hash = batchHash(files);
  // Same rule as the audit: nothing is read unscanned.
  if (clamavEnabled()) {
    try {
      for (const f of files) if ((await clamScan(f.data)) !== "OK") f.blocked = "virus";
    } catch {
      return NextResponse.json({ error: "The virus scanner isn't responding. Try again in a few minutes." }, { status: 503 });
    }
  }
  // Read scans now too, so the price and the resident list match what the run will see.
  const budget = ocrBudget();
  for (const f of files) {
    if (f.blocked || !needsOcr(f.name, f.data)) continue;
    const text = await ocrText(f.name, f.data, budget).catch(() => "");
    if (text.replace(/\s/g, "").length >= 40) f.text = text;
  }
  const settings = await fa.store.settings();
  let roster: Roster = { residents: [], unplaced: [] };
  const { work } = runAudit(fa.companyId, files, { thresholds: settings.thresholds, columns: settings.columns, now: londonNow(), onRoster: (r) => (roster = r) });
  files.length = 0;
  return NextResponse.json({ files: uploads.length, work, prices: priceTable(work!), roster, token: sealQuote(fa.companyId, hash, work!) });
}
