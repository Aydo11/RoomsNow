"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { canSeeRun, requireFileAssurance } from "@/lib/file-assurance/access";
import { DEFAULT_THRESHOLDS, type Thresholds } from "@/lib/file-assurance/checks";
import { DEFAULT_COLUMNS, type Field } from "@/lib/file-assurance/records";
import type { RunResult } from "@/lib/file-assurance/run";
import { sendEmail } from "@/lib/notify";
import { escapeHtml, renderEmail } from "@/lib/email-template";
import { saveToCloud, type CloudProvider } from "@/lib/file-assurance/cloud";
import { runPdfs, unlockRun } from "@/lib/file-assurance/execute";
import { accessOf, isPack, validCustom } from "@/lib/file-assurance/credits";
import { startCreditsCheckout } from "@/lib/file-assurance/credits-checkout";
import { weeklyCheck } from "@/lib/file-assurance/weekly";
import { aiBreakdown } from "@/lib/file-assurance/ai";

const APP_URL = (process.env.APP_URL ?? "https://www.roomsnow.co.uk").replace(/\/$/, "");
const BASE = "/provider/file-assurance";
const text = (form: FormData, key: string, max = 500) => String(form.get(key) ?? "").trim().slice(0, max);

export async function signOffRunAction(form: FormData) {
  const fa = await requireFileAssurance("MANAGER");
  const runId = text(form, "runId", 40);
  const { count } = await fa.store.signOff(runId, fa.user.id, text(form, "note", 1000) || null);
  if (count) await fa.store.audit(fa.user.id, "run.signed_off", { runId });
  revalidatePath(`${BASE}/runs/${runId}`);
}

export async function completeActionAction(form: FormData) {
  const fa = await requireFileAssurance("WORKER");
  const id = text(form, "id", 40);
  const explanation = text(form, "explanation", 2000) || null;
  const { count } = await fa.store.completeAction(id, fa.user.id, explanation, fa.role === "WORKER");
  if (count) await fa.store.audit(fa.user.id, "action.completed", { actionId: id });
  revalidatePath(`${BASE}/actions`);
}

export async function reopenActionAction(form: FormData) {
  const fa = await requireFileAssurance("MANAGER");
  const id = text(form, "id", 40);
  const { count } = await fa.store.reopenAction(id);
  if (count) await fa.store.audit(fa.user.id, "action.reopened", { actionId: id });
  revalidatePath(`${BASE}/actions`);
}

const num = (form: FormData, key: keyof Thresholds, min: number, max: number) => {
  const v = Math.round(Number(form.get(key)));
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : (DEFAULT_THRESHOLDS[key] as number);
};
const list = (s: string) => s.split(/[,\n]/).map((x) => x.trim()).filter(Boolean).slice(0, 40);

export async function saveSettingsAction(form: FormData) {
  const fa = await requireFileAssurance("ADMIN");
  const current = await fa.store.settings();
  const thresholds: Thresholds = {
    lateNoteDays: num(form, "lateNoteDays", 1, 90),
    sameDayNotes: num(form, "sameDayNotes", 2, 50),
    noInPersonDays: num(form, "noInPersonDays", 1, 90),
    starWithinDays: num(form, "starWithinDays", 1, 180),
    gapDays: num(form, "gapDays", 1, 90),
    repeatedOneLiners: num(form, "repeatedOneLiners", 2, 50),
    minWords: num(form, "minWords", 1, 200),
    disclosureFollowUpDays: num(form, "disclosureFollowUpDays", 1, 60),
    sharedLogins: list(text(form, "sharedLogins", 2000)),
  };
  const columns: Partial<Record<Field, string[]>> = {};
  for (const f of Object.keys(DEFAULT_COLUMNS) as Field[]) {
    const names = list(text(form, `col_${f}`, 500));
    if (names.length) columns[f] = names;
  }
  // Worker name → staff member, only for staff of this company.
  const staff = await db.companyStaff.findMany({ where: { companyId: fa.companyId }, select: { userId: true } });
  const allowed = new Set(staff.map((s) => s.userId));
  const workerUsers: Record<string, string> = {};
  for (const [k, v] of form.entries()) {
    if (!k.startsWith("worker_") || typeof v !== "string" || !allowed.has(v)) continue;
    const name = text(form, `workerName_${k.slice(7)}`, 120);
    if (name) workerUsers[name] = v;
  }
  const newName = text(form, "newWorkerName", 120);
  const newUser = text(form, "newWorkerUser", 40);
  if (newName && allowed.has(newUser)) workerUsers[newName] = newUser;
  const retentionYears = Math.min(15, Math.max(1, Math.round(Number(form.get("retentionYears")) || 7)));
  const replyTo = text(form, "replyTo", 200) || null;
  const aiReading = form.get("aiReading") === "on";
  const weeklyRun = form.get("weeklyRun") === "on";
  await fa.store.saveSettings({ thresholds, columns, workerUsers, retentionYears, replyTo, aiReading, weeklyRun });
  await fa.store.audit(fa.user.id, "settings.changed", { retentionYears, workers: Object.keys(workerUsers).length, previousRetention: current.retentionYears, aiReading, weeklyRun });
  redirect(`${BASE}/settings?saved=1`);
}

export async function deleteAllFileAssuranceAction(form: FormData) {
  const fa = await requireFileAssurance("ADMIN");
  if (text(form, "confirm", 20) !== "DELETE") redirect(`${BASE}/settings?error=confirm`);
  await fa.store.deleteAll();
  // The audit trail itself is gone, so the deletion is recorded in the main site log.
  await db.auditLog.create({ data: { actorId: fa.user.id, action: "file_assurance.deleted_all", targetType: "Company", targetId: fa.companyId } });
  redirect(`${BASE}?deleted=1`);
}

/**
 * Emails each mapped worker that they have actions waiting. No resident names
 * or details in the email: just counts, initials and a link to sign in.
 */
export async function emailWorkersAction(form: FormData) {
  const fa = await requireFileAssurance("MANAGER");
  const runId = text(form, "runId", 40);
  const run = await fa.store.getRun(runId);
  if (!run) redirect(BASE);
  const result = run.result as unknown as RunResult;
  if (!accessOf(result).plan || accessOf(result).locked) redirect(`${BASE}/runs/${runId}`);
  const settings = await fa.store.settings();
  const users = await db.user.findMany({ where: { id: { in: Object.values(settings.workerUsers) } }, select: { id: true, email: true, firstName: true } });
  let sent = 0;
  for (const [worker, userId] of Object.entries(settings.workerUsers)) {
    const mine = result.residents.filter((r) => r.worker === worker && r.findings.length);
    const user = users.find((u) => u.id === userId);
    if (!mine.length || !user) continue;
    const major = mine.some((r) => r.rating === "MAJOR");
    const line = `You have actions for ${mine.length} resident${mine.length === 1 ? "" : "s"} (${mine.map((r) => r.initials).join(", ")}).`;
    const url = `${APP_URL}${BASE}/actions`;
    await sendEmail({
      to: user.email,
      subject: `${major ? "MAJOR - " : ""}File check: actions for you`,
      text: [`Hi ${user.firstName || "there"},`, line, "Sign in to RoomsNow to see what's needed and mark each action done.", url, "Today's rules: don't edit or change the date of any record; anything late is a new note marked LATE ENTRY; use your own login only."].join("\n\n"),
      html: renderEmail({ preheader: line, heading: "File check: actions for you", bodyHtml: `<p style="margin:0;">${escapeHtml(line)}</p><p style="margin:12px 0 0;">Sign in to see what's needed. Don't edit or change the date of any record: anything late is a new note marked LATE ENTRY.</p>`, ctaLabel: "See my actions", ctaUrl: url }),
      ...(settings.replyTo ? { replyTo: settings.replyTo } : {}),
    }).then(() => (sent += 1)).catch(() => undefined);
  }
  await fa.store.audit(fa.user.id, "workers.emailed", { runId, sent });
  redirect(`${BASE}/runs/${runId}?emailed=${sent}`);
}

const isCloud = (v: string): v is CloudProvider => v === "GOOGLE" || v === "MICROSOFT";

export async function disconnectCloudAction(form: FormData) {
  const fa = await requireFileAssurance("ADMIN");
  const provider = text(form, "provider", 20);
  if (isCloud(provider)) {
    await fa.store.removeConnection(provider);
    await fa.store.audit(fa.user.id, "cloud.disconnected", { provider });
  }
  redirect(`${BASE}/settings?cloud=disconnected`);
}

/** Makes every report for a run and saves them to the provider's Drive or OneDrive. */
export async function saveRunToCloudAction(form: FormData) {
  const fa = await requireFileAssurance("MANAGER");
  const runId = text(form, "runId", 40);
  const provider = text(form, "provider", 20);
  const run = await fa.store.getRun(runId);
  if (!run || !isCloud(provider)) redirect(BASE);
  let saved = 0;
  try {
    saved = await saveToCloud(fa.store, provider, await runPdfs(fa.store, run, fa.companyName));
  } catch (error) {
    console.error("[file-assurance] save to cloud failed", error instanceof Error ? error.message : "unknown");
    redirect(`${BASE}/runs/${runId}?cloud=failed`);
  }
  await fa.store.audit(fa.user.id, "report.saved_to_cloud", { runId, provider, files: saved });
  redirect(`${BASE}/runs/${runId}?cloud=${provider}&saved=${saved}`);
}

/** Runs the weekly OneDrive check now. */
export async function checkInboxNowAction() {
  const fa = await requireFileAssurance("MANAGER");
  let outcome = "failed";
  try {
    outcome = await weeklyCheck(fa.companyId);
  } catch (error) {
    console.error("[file-assurance] inbox check failed", error instanceof Error ? error.message : "unknown");
  }
  await fa.store.audit(fa.user.id, "inbox.checked", { outcome });
  redirect(`${BASE}?inbox=${outcome}`);
}

/** (Re)writes Claude's breakdown of a check from its stored results. */
export async function aiBreakdownAction(form: FormData) {
  const fa = await requireFileAssurance("WORKER");
  const runId = text(form, "runId", 40);
  const run = await fa.store.getRun(runId);
  if (!run || !canSeeRun(fa, run)) redirect(BASE);
  const access = accessOf(run.result as unknown as RunResult);
  if (access.locked || (access.tier === "OVERSIGHT" && !fa.siteAdmin)) redirect(`${BASE}/runs/${runId}`);
  const summary = await aiBreakdown(run.result as unknown as RunResult).catch(() => null);
  if (summary) {
    await fa.store.saveAiSummary(runId, summary);
    await fa.store.audit(fa.user.id, "run.ai_breakdown", { runId });
  }
  redirect(`${BASE}/runs/${runId}?ai=${summary ? "done" : "failed"}#ai`);
}

/** One-click switch-on for the in-depth AI analysis, from the dashboard. */
export async function enableAiReadingAction() {
  const fa = await requireFileAssurance("ADMIN");
  const current = await fa.store.settings();
  await fa.store.saveSettings({ ...current, aiReading: true });
  await fa.store.audit(fa.user.id, "settings.changed", { aiReading: true });
  redirect(`${BASE}?ai=on`);
}

/** Buys a pack of File Audit credits (Stripe checkout, or instantly with mock billing). */
export async function buyCreditsAction(form: FormData) {
  const fa = await requireFileAssurance("MANAGER");
  const pack = text(form, "pack", 10);
  const credits = Number(text(form, "credits", 6));
  const back = `${BASE}/credits`;
  if (fa.siteAdmin || !(isPack(pack) || validCustom(credits))) redirect(`${back}?credits=invalid`);
  let url = `${back}?credits=failed`;
  try {
    url = await startCreditsCheckout(fa.companyId, isPack(pack) ? { pack } : { credits }, `${APP_URL}${back}`);
    await fa.store.audit(fa.user.id, "credits.checkout", { pack: isPack(pack) ? pack : null, credits: isPack(pack) ? null : credits });
  } catch (error) {
    console.error("[file-assurance] credits checkout failed", error instanceof Error ? error.message : "unknown");
  }
  redirect(url);
}

/** Unlocks a locked check (as Oversight) and/or adds its action plan. */
export async function unlockRunAction(form: FormData) {
  const fa = await requireFileAssurance("WORKER");
  const runId = text(form, "runId", 40);
  const run = await fa.store.getRun(runId);
  if (!run || !canSeeRun(fa, run)) redirect(BASE);
  const outcome = await unlockRun(fa.store, run, { userId: fa.user.id, plan: form.get("plan") === "1", unlimited: fa.siteAdmin });
  redirect(`${BASE}/runs/${runId}?unlock=${outcome}`);
}
