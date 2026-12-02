import { NextResponse } from "next/server";
import { fileAssuranceForApi } from "@/lib/file-assurance/access";
import { MAX_BATCH_BYTES } from "@/lib/file-assurance/extract";
import { runAudit, type InputFile } from "@/lib/file-assurance/run";
import { londonNow, parseDate } from "@/lib/file-assurance/records";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DAY = 86_400_000;
const DUE_DAYS = { CRITICAL: 1, HIGH: 3, MEDIUM: 7 } as const;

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

  const settings = await fa.store.settings();
  const requestDate = parseDate(String(form.get("requestDate") ?? ""));
  const claimStart = parseDate(String(form.get("claimStart") ?? ""));
  const claimEnd = parseDate(String(form.get("claimEnd") ?? ""));
  const result = runAudit(fa.companyId, files, { thresholds: settings.thresholds, columns: settings.columns, requestDate, claimStart, claimEnd, now: londonNow() });
  files.length = 0;

  const count = (k: string) => result.residents.filter((r) => r.rating === k).length;
  const run = await fa.store.createRun({
    createdById: fa.user.id,
    requestDate,
    claimStart,
    claimEnd,
    result: result as never,
    major: count("MAJOR"),
    high: count("HIGH"),
    medium: count("MEDIUM"),
    ok: count("OK"),
    filesChecked: result.files.filter((f) => f.status === "CHECKED").length,
    filesSkipped: result.files.filter((f) => f.status === "NOT_CHECKED").length,
  });
  const now = Date.now();
  await fa.store.createActions(
    result.residents.flatMap((r) =>
      r.findings.map((f) => ({
        runId: run.id,
        residentRef: r.ref,
        residentLabel: r.initials,
        worker: r.worker,
        assigneeUserId: settings.workerUsers[r.worker] ?? null,
        severity: f.sev,
        code: f.code,
        title: f.title,
        detail: f.detail,
        dueAt: new Date(now + DUE_DAYS[f.sev] * DAY),
      })),
    ),
  );
  await fa.store.audit(fa.user.id, "run.created", {
    runId: run.id,
    files: result.files.map((f) => ({ name: f.name, sha256: f.sha256, size: f.size, status: f.status })),
    requestDate: requestDate?.toISOString() ?? null,
  });
  return NextResponse.json({ id: run.id });
}
