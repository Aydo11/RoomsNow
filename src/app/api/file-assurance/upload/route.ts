import { NextResponse } from "next/server";
import { fileAssuranceForApi } from "@/lib/file-assurance/access";
import { MAX_BATCH_BYTES } from "@/lib/file-assurance/extract";
import { type InputFile } from "@/lib/file-assurance/run";
import { parseDate } from "@/lib/file-assurance/records";
import { executeRun } from "@/lib/file-assurance/execute";
import { rateLimit } from "@/lib/rate-limit";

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

  let modified: Record<string, number> = {};
  try { modified = JSON.parse(String(form.get("modified") ?? "{}")); } catch { /* optional */ }
  const files: InputFile[] = await Promise.all(uploads.map(async (f) => ({ name: f.name.slice(0, 200), data: Buffer.from(await f.arrayBuffer()), lastModified: modified[f.name] ?? (f.lastModified || undefined) })));

  try {
    const { run } = await executeRun(fa.store, {
      userId: fa.user.id,
      files,
      requestDate: parseDate(String(form.get("requestDate") ?? "")),
      claimStart: parseDate(String(form.get("claimStart") ?? "")),
      claimEnd: parseDate(String(form.get("claimEnd") ?? "")),
      requestedBy: String(form.get("requestedBy") ?? "").trim().slice(0, 80),
      dueBy: parseDate(String(form.get("dueBy") ?? "")),
    });
    return NextResponse.json({ id: run.id });
  } catch (error) {
    console.error("[file-assurance] run failed", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: /scanner/i.test(String(error)) ? "The virus scanner isn't responding, so nothing was checked. Try again in a few minutes." : "The check couldn't finish. Try again with fewer files." }, { status: 503 });
  }
}
