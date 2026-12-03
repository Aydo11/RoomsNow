import { NextResponse } from "next/server";
import { fileAssuranceForApi } from "@/lib/file-assurance/access";
import { MAX_BATCH_BYTES } from "@/lib/file-assurance/extract";
import { type InputFile } from "@/lib/file-assurance/run";
import { parseDate } from "@/lib/file-assurance/records";
import { executeRun, londonDay } from "@/lib/file-assurance/execute";
import { unzipUploads } from "@/lib/file-assurance/zip";
import { isTier, TIERS } from "@/lib/file-assurance/credits";
import { aiEnabled } from "@/lib/file-assurance/ai";
import { rateLimit } from "@/lib/rate-limit";
import { batchHash, openQuote } from "@/lib/file-assurance/quote";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// OCR and AI reading can take a few minutes on a big batch.
export const maxDuration = 600;

/**
 * Runs an audit on the uploaded files. Files are read into memory, checked and
 * dropped when this request ends: nothing is written to disk, storage or logs.
 * Only the results are saved.
 */
export async function POST(request: Request) {
  const fa = await fileAssuranceForApi("MANAGER");
  if (!fa) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const limited = await rateLimit(`fa-upload:${fa.companyId}`, { limit: 30, windowMs: 60 * 60_000 });
  if (!limited.ok) return NextResponse.json({ error: "Too many checks in the last hour. Try again later." }, { status: 429 });

  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_BATCH_BYTES + 1024 * 1024) return NextResponse.json({ error: "That batch is over 200MB. Upload fewer files at a time." }, { status: 413 });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "The upload didn't arrive in one piece. Try again with fewer files." }, { status: 400 });
  }
  const uploads = form.getAll("files").filter((f): f is File => typeof f !== "string");
  if (!uploads.length) return NextResponse.json({ error: "Choose at least one file." }, { status: 400 });
  if (uploads.length > 500) return NextResponse.json({ error: "Up to 500 files at a time." }, { status: 400 });
  const total = uploads.reduce((n, f) => n + f.size, 0);
  if (total > MAX_BATCH_BYTES) return NextResponse.json({ error: "That batch is over 200MB. Upload fewer files at a time." }, { status: 413 });

  const tier = String(form.get("tier") ?? "OVERSIGHT");
  if (!isTier(tier)) return NextResponse.json({ error: "Pick Oversight, Mild or Intense." }, { status: 400 });
  if (tier !== "OVERSIGHT" && !aiEnabled()) return NextResponse.json({ error: "Mild and Intense audits need AI, which isn't switched on for RoomsNow yet. Use Oversight for now." }, { status: 400 });
  if (tier !== "OVERSIGHT" && !(await fa.store.settings()).aiReading) return NextResponse.json({ error: "Mild and Intense audits send redacted notes to Claude. An owner needs to turn on AI reading in Settings first." }, { status: 400 });

  let modified: Record<string, number> = {};
  try { modified = JSON.parse(String(form.get("modified") ?? "{}")); } catch { /* optional */ }
  let files: InputFile[] = await Promise.all(uploads.map(async (f) => ({ name: f.name.slice(0, 200), data: Buffer.from(await f.arrayBuffer()), lastModified: modified[f.name] ?? (f.lastModified || undefined) })));
  try {
    files = unzipUploads(files);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "That zip couldn't be opened." }, { status: 400 });
  }
  if (files.length > TIERS[tier].maxFiles) return NextResponse.json({ error: `${TIERS[tier].label} takes up to ${TIERS[tier].maxFiles} files at a time (this batch has ${files.length}). Split it into smaller batches.` }, { status: 400 });

  try {
    const { run } = await executeRun(fa.store, {
      userId: fa.user.id,
      files,
      requestDate: parseDate(String(form.get("requestDate") ?? "")),
      claimStart: parseDate(String(form.get("claimStart") ?? "")),
      claimEnd: parseDate(String(form.get("claimEnd") ?? "")),
      requestedBy: String(form.get("requestedBy") ?? "").trim().slice(0, 80),
      dueBy: parseDate(String(form.get("dueBy") ?? "")),
      tier,
      plan: form.get("plan") === "1",
      unlimited: fa.siteAdmin,
      quotedWork: form.get("quote") ? openQuote(String(form.get("quote")), fa.companyId, batchHash(files)) : null,
    });
    const access = (run.result as { access?: { locked: boolean; cost: number; free?: boolean } }).access;
    const wallet = await fa.store.credits(londonDay());
    return NextResponse.json({ id: run.id, locked: access?.locked ?? false, cost: access?.cost ?? 0, free: access?.free ?? false, residents: run.major + run.high + run.medium + run.ok, counts: { major: run.major, high: run.high, medium: run.medium, ok: run.ok }, ...wallet });
  } catch (error) {
    console.error("[file-assurance] run failed", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: /scanner/i.test(String(error)) ? "The virus scanner isn't responding, so nothing was checked. Try again in a few minutes." : "The check couldn't finish. Try again with fewer files." }, { status: 503 });
  }
}
