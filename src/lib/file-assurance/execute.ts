import { aiBreakdown, aiReview, type AiMaterial } from "./ai";
import { rate, RATING_ORDER } from "./checks";
import { needsOcr } from "./extract";
import { ocrBudget, ocrText } from "./ocr";
import { londonNow, ukDate } from "./records";
import { managerSummaryPdf, residentPlanPdf, workerPlanPdf } from "./report-pdf";
import { compareRuns, runAudit, type InputFile, type RunResult } from "./run";
import { clamavEnabled, clamScan } from "./safety";
import type { FaStore } from "./store";

const DAY = 86_400_000;
const DUE_DAYS = { CRITICAL: 1, HIGH: 3, MEDIUM: 7 } as const;

/**
 * One full check, shared by uploads and the weekly OneDrive run:
 * virus scan → OCR for scans → rule checks → optional AI reading → save
 * the results, actions and audit entry. Files live only in memory.
 */
export async function executeRun(
  store: FaStore,
  o: { userId: string; files: InputFile[]; requestDate?: Date | null; claimStart?: Date | null; claimEnd?: Date | null; source?: string; requestedBy?: string; dueBy?: Date | null },
) {
  const settings = await store.settings();

  if (clamavEnabled()) {
    for (const f of o.files) {
      // If the scanner is down, stop: nothing goes through unscanned.
      const verdict = await clamScan(f.data).catch(() => {
        throw new Error("Virus scanner unavailable");
      });
      if (verdict !== "OK") f.blocked = `Virus found (${verdict.slice(0, 80)}). The file wasn't read. Delete it and tell your IT support.`;
    }
  }

  const budget = ocrBudget();
  for (const f of o.files) {
    if (f.blocked || !needsOcr(f.name, f.data)) continue;
    const text = await ocrText(f.name, f.data, budget).catch(() => "");
    if (text.replace(/\s/g, "").length >= 40) f.text = text;
  }

  const material = new Map<string, AiMaterial>();
  const result = runAudit(store.companyId, o.files, {
    thresholds: settings.thresholds,
    columns: settings.columns,
    requestDate: o.requestDate,
    claimStart: o.claimStart,
    claimEnd: o.claimEnd,
    now: londonNow(),
    onResident: settings.aiReading ? (ref, m) => material.set(ref, m) : undefined,
  });
  o.files.length = 0;
  result.context = { requestedBy: o.requestedBy || undefined, requestDate: o.requestDate ? ukDate(o.requestDate) : undefined, dueBy: o.dueBy ? ukDate(o.dueBy) : undefined };

  if (material.size) {
    const ai = await aiReview(material, result.residents);
    material.clear();
    for (const r of result.residents) {
      const got = ai.get(r.ref);
      if (!got) continue;
      if (got.review) r.ai = got.review;
      r.findings.push(...got.findings);
      r.rating = rate(r.findings);
    }
    result.residents.sort((a, b) => RATING_ORDER[a.rating] - RATING_ORDER[b.rating] || a.initials.localeCompare(b.initials));
  }

  const count = (k: string) => result.residents.filter((r) => r.rating === k).length;
  const run = await store.createRun({
    createdById: o.userId,
    requestDate: o.requestDate ?? null,
    claimStart: o.claimStart ?? null,
    claimEnd: o.claimEnd ?? null,
    result: result as never,
    major: count("MAJOR"),
    high: count("HIGH"),
    medium: count("MEDIUM"),
    ok: count("OK"),
    filesChecked: result.files.filter((f) => f.status === "CHECKED").length,
    filesSkipped: result.files.filter((f) => f.status === "NOT_CHECKED").length,
  });
  const now = Date.now();
  await store.createActions(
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
  await store.audit(o.userId, "run.created", {
    runId: run.id,
    source: o.source ?? "upload",
    files: result.files.map((f) => ({ name: f.name, sha256: f.sha256, size: f.size, status: f.status, ...(f.readBy ? { readBy: f.readBy } : {}) })),
    requestDate: o.requestDate?.toISOString() ?? null,
    aiReading: settings.aiReading,
  });
  const summary = await aiBreakdown(result).catch(() => null);
  if (summary) await store.saveAiSummary(run.id, summary);
  return { run: { ...run, aiSummary: summary ?? run.aiSummary }, result };
}

/** Every report for a run (summary, each worker's plan, each resident's plan), for saving to cloud storage. */
export async function runPdfs(store: FaStore, run: { id: string; createdAt: Date; result: unknown; signedOffAt: Date | null; aiSummary?: string | null }, company: string) {
  const result = run.result as RunResult;
  const date = new Date();
  const prev = await store.previousRun(run.createdAt);
  const stamp = date.toISOString().slice(0, 10);
  const out = [{ name: `File Assurance summary ${stamp}.pdf`, pdf: managerSummaryPdf(result, { company, date, aiSummary: run.aiSummary, changes: prev ? compareRuns(prev.result as RunResult, result) : undefined }) }];
  const settings = await store.settings();
  for (const w of new Set(result.residents.map((r) => r.worker))) {
    const p = workerPlanPdf(result, w, { company, date, replyTo: settings.replyTo, deadline: new Date(date.getTime() + 5 * DAY) });
    out.push({ name: `${stamp} ${p.fileName}`, pdf: p.pdf });
  }
  for (const r of result.residents) {
    const pdf = residentPlanPdf(result, r.ref, { company, date, signedOff: run.signedOffAt ? { by: "a manager", at: run.signedOffAt } : null });
    if (pdf) out.push({ name: `${stamp} ${r.rating === "MAJOR" ? "MAJOR - " : ""}Resident plan - ${r.initials}.pdf`, pdf });
  }
  return out;
}

