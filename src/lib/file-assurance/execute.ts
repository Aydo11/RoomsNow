import { aiBreakdown, aiReview, type AiMaterial } from "./ai";
import { rate, RATING_ORDER } from "./checks";
import { needsOcr } from "./extract";
import { ocrBudget, ocrText } from "./ocr";
import { londonNow, ukDate } from "./records";
import { managerSummaryPdf, residentPlanPdf, workerPlanPdf } from "./report-pdf";
import { compareRuns, runAudit, type InputFile, type RunResult } from "./run";
import { clamavEnabled, clamScan } from "./safety";
import type { FaStore, FaSettingsValue } from "./store";
import { accessOf, FREE_MAX_FILES, freeEligible, price, unlockQuote, type Access, type Tier, type Work } from "./credits";

const DAY = 86_400_000;
const DUE_DAYS = { CRITICAL: 1, HIGH: 3, MEDIUM: 7, NOTE: 7 } as const;
export const londonDay = () => londonNow().toISOString().slice(0, 10);

/** The action plan: one action per finding, due by severity. Only made when the plan is paid for. */
function createActions(store: FaStore, runId: string, result: RunResult, settings: FaSettingsValue) {
  const now = Date.now();
  return store.createActions(
    result.residents.flatMap((r) =>
      r.findings.map((f) => ({
        runId,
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
}

/** Without the plan, the AI review keeps its findings but not the to-do parts. */
function stripPlan(result: RunResult) {
  for (const r of result.residents) if (r.ai) r.ai = { ...r.ai, actions: [], conversations: [] };
}

/**
 * Pays for an audit: free daily Oversight first, then credits. Site admins
 * aren't charged. Returns null if the balance doesn't cover it.
 */
async function pay(store: FaStore, o: { tier: Tier; plan: boolean; work: Work; files: number; unlimited?: boolean }) {
  const cost = price(o.tier, o.plan, o.work);
  if (o.unlimited) return { cost: 0, free: false };
  if (freeEligible(o.plan, o.files) && (await store.useFree(londonDay(), o.tier))) return { cost: 0, free: true };
  return (await store.spend(cost, `audit:${o.tier.toLowerCase()}${o.plan ? "+plan" : ""}`)) ? { cost, free: false } : null;
}

/**
 * One full check, shared by uploads and the weekly OneDrive run:
 * virus scan → OCR for scans → rule checks → optional AI reading → save
 * the results, actions and audit entry. Files live only in memory.
 */
export async function executeRun(
  store: FaStore,
  o: { userId: string; files: InputFile[]; requestDate?: Date | null; claimStart?: Date | null; claimEnd?: Date | null; source?: string; requestedBy?: string; dueBy?: Date | null; tier?: Tier; plan?: boolean; unlimited?: boolean; quotedWork?: Work | null },
) {
  const tier = o.tier ?? "OVERSIGHT";
  const plan = o.plan ?? false;
  const fileCount = o.files.length;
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
    onResident: tier !== "OVERSIGHT" && settings.aiReading ? (ref, m) => material.set(ref, m) : undefined,
  });
  o.files.length = 0;
  result.context = { requestedBy: o.requestedBy || undefined, requestDate: o.requestDate ? ukDate(o.requestDate) : undefined, dueBy: o.dueBy ? ukDate(o.dueBy) : undefined };

  // Files are read, so we know how much work there is: charge the price shown before the run (or this measure), or save it locked.
  const work = o.quotedWork ?? result.work!;
  delete result.work;
  const paid = await pay(store, { tier, plan, work, files: fileCount, unlimited: o.unlimited });
  const access: Access = paid ? { tier, plan, locked: false, cost: paid.cost, work, ...(paid.free ? { free: true } : {}) } : { tier, plan, locked: true, cost: price(tier, plan, work), work };
  result.access = access;
  if (!paid) material.clear();

  if (material.size) {
    const ai = await aiReview(material, result.residents, tier === "MILD" ? "MILD" : "INTENSE");
    material.clear();
    // Refund the AI part for anyone Claude didn't answer for.
    const missed = result.residents.filter((r) => !ai.get(r.ref)?.review).length;
    const aiPart = Math.max(0, paid?.cost ? paid.cost - price("OVERSIGHT", plan, work) : 0);
    const refund = result.residents.length ? Math.round((aiPart * missed) / result.residents.length) : 0;
    if (refund) {
      await store.grant(refund, "refund:ai_unavailable");
      access.cost -= refund;
    }
    for (const r of result.residents) {
      const got = ai.get(r.ref);
      if (!got) continue;
      if (got.review) r.ai = got.review;
      r.findings.push(...got.findings);
      r.rating = rate(r.findings);
    }
    result.residents.sort((a, b) => RATING_ORDER[a.rating] - RATING_ORDER[b.rating] || a.initials.localeCompare(b.initials));
  }

  if (!plan) stripPlan(result);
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
  if (!access.locked && plan) await createActions(store, run.id, result, settings);
  await store.audit(o.userId, "run.created", {
    runId: run.id,
    source: o.source ?? "upload",
    files: result.files.map((f) => ({ name: f.name, sha256: f.sha256, size: f.size, status: f.status, ...(f.readBy ? { readBy: f.readBy } : {}) })),
    requestDate: o.requestDate?.toISOString() ?? null,
    aiReading: settings.aiReading,
    access,
  });
  const summary = !access.locked && tier !== "OVERSIGHT" ? await aiBreakdown(result).catch(() => null) : null;
  if (summary) await store.saveAiSummary(run.id, summary);
  return { run: { ...run, aiSummary: summary ?? run.aiSummary }, result };
}

/** Every report for a run (summary, each worker's plan, each resident's plan), for saving to cloud storage. */
export async function runPdfs(store: FaStore, run: { id: string; createdAt: Date; result: unknown; signedOffAt: Date | null; aiSummary?: string | null }, company: string) {
  const result = run.result as RunResult;
  const access = accessOf(result);
  if (access.locked) return [];
  const date = new Date();
  const prev = await store.previousRun(run.createdAt);
  const stamp = date.toISOString().slice(0, 10);
  const out = [{ name: `File Audit summary ${stamp}.pdf`, pdf: managerSummaryPdf(result, { company, date, aiSummary: run.aiSummary, changes: prev ? compareRuns(prev.result as RunResult, result) : undefined }) }];
  if (!access.plan) return out;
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


/**
 * Unlocks a saved Oversight-level run and/or adds the action plan, paying with
 * the free daily audit or credits. Returns "unlocked", "nothing" or "no_credits".
 */
export async function unlockRun(store: FaStore, run: { id: string; result: unknown }, o: { userId: string; plan: boolean; unlimited?: boolean }) {
  const result = run.result as RunResult;
  const was = accessOf(result);
  const cost = unlockQuote(was, o.plan, result.residents.length);
  if (!cost) return "nothing" as const;
  let free = false;
  if (!o.unlimited) {
    free = was.locked && !o.plan && result.files.length <= FREE_MAX_FILES && (await store.useFree(londonDay(), "OVERSIGHT", run.id));
    if (!free && !(await store.spend(cost, was.locked ? "unlock" : "add_plan", run.id))) return "no_credits" as const;
  }
  // A locked run only ever has rule results stored, so it unlocks as Oversight.
  const hadPlan = was.plan && !was.locked;
  const access: Access = { tier: was.locked ? "OVERSIGHT" : was.tier, plan: hadPlan || o.plan, locked: false, cost: (was.locked ? 0 : was.cost) + (o.unlimited || free ? 0 : cost), ...(free ? { free } : {}) };
  result.access = access;
  await store.setRunResult(run.id, result);
  if (access.plan && !hadPlan) await createActions(store, run.id, result, await store.settings());
  await store.audit(o.userId, "run.unlocked", { runId: run.id, access });
  return "unlocked" as const;
}
