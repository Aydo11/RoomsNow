import { db } from "../db";
import { notify } from "../notify";
import { CLOUD_LABEL, oneDriveInbox, saveToCloud, type CloudProvider } from "./cloud";
import { executeRun, runPdfs } from "./execute";
import { MAX_BATCH_BYTES } from "./extract";
import { ADMIN_WORKSPACE, faStore, weeklyDue } from "./store";

/**
 * Monday mornings (UK time): for each provider with the weekly check on,
 * check every file in their OneDrive Apps/RoomsNow/Inbox folder, save the
 * reports back to their storage and tell owners and managers. Providers
 * without OneDrive get a reminder to upload this week's files instead.
 */

const BASE = "/provider/file-assurance";

async function managers(companyId: string) {
  if (companyId === ADMIN_WORKSPACE) {
    return (await db.user.findMany({ where: { role: "ADMIN", adminPermissions: { has: "ALL" }, deletedAt: null }, select: { id: true } })).map((u) => u.id);
  }
  if (companyId.startsWith("user:")) return [companyId.slice(5)];
  return (await db.companyStaff.findMany({ where: { companyId, staffRole: { in: ["OWNER", "MANAGER"] } }, select: { userId: true } })).map((s) => s.userId);
}

const tell = (userIds: string[], title: string, body: string, href: string) =>
  Promise.all(userIds.map((userId) => notify({ userId, type: "SYSTEM", title, body, href, email: true }).catch(() => undefined)));

export async function weeklyCheck(companyId: string, now = new Date()) {
  const store = faStore(db, companyId);
  await store.markWeekly(now);
  const people = await managers(companyId);
  const onedrive = await store.connection("MICROSOFT");
  if (!onedrive) {
    await tell(people, "Weekly File Audit check due", "Upload this week's support logs, STAR exports and forms to check them before they go to the council.", BASE);
    return "reminded";
  }
  const { files, skipped } = await oneDriveInbox(store, MAX_BATCH_BYTES);
  if (!files.length) {
    await tell(people, "Weekly File Audit: OneDrive inbox is empty", "Put this week's exports in OneDrive → Apps → RoomsNow → Inbox and they'll be checked next Monday, or upload them now.", BASE);
    return "empty";
  }
  const { run, result } = await executeRun(store, { userId: onedrive.connectedById, files, source: "onedrive-weekly" });
  const company = companyId === ADMIN_WORKSPACE ? "RoomsNow" : (await db.company.findUnique({ where: { id: companyId }, select: { name: true } }))?.name ?? "Your organisation";
  const pdfs = await runPdfs(store, run, company);
  const saved: string[] = [];
  for (const c of await store.connections()) {
    const p = c.provider as CloudProvider;
    await saveToCloud(store, p, pdfs).then(() => saved.push(CLOUD_LABEL[p])).catch((e) => console.error("[file-assurance] weekly save failed", p, e instanceof Error ? e.message : "unknown"));
  }
  await store.audit(null, "weekly.run", { runId: run.id, savedTo: saved, skipped });
  const major = result.residents.filter((r) => r.rating === "MAJOR").length;
  const high = result.residents.filter((r) => r.rating === "HIGH").length;
  await tell(
    people,
    `${major ? "MAJOR - " : ""}Weekly File Audit check: ${result.residents.length} resident${result.residents.length === 1 ? "" : "s"}`,
    `${major} major, ${high} high.${saved.length ? ` Reports saved to ${saved.join(" and ")}.` : ""}${skipped ? ` ${skipped} file(s) were over the 200MB limit and left for next week.` : ""}`,
    `${BASE}/runs/${run.id}`,
  );
  return "checked";
}

const londonParts = (d: Date) => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", hour: "numeric", hour12: false }).formatToParts(d).map((p) => [p.type, p.value]));
  return { weekday: parts.weekday, hour: Number(parts.hour) };
};

export async function runWeeklyChecks(now = new Date()) {
  const { weekday, hour } = londonParts(now);
  if (weekday !== "Mon" || hour < 7) return 0;
  const due = await weeklyDue(db, now);
  for (const { companyId } of due) {
    await weeklyCheck(companyId, now).catch((e) => console.error("[file-assurance] weekly check failed", e instanceof Error ? e.message : "unknown"));
  }
  return due.length;
}

let scheduled = false;
export function scheduleFileAssuranceWeekly() {
  if (scheduled) return;
  scheduled = true;
  setInterval(() => void runWeeklyChecks().catch(() => undefined), 60 * 60 * 1000);
}
