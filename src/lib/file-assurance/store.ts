import { createHash } from "crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { DEFAULT_THRESHOLDS, type Thresholds } from "./checks";
import { FREE_DAILY, type Tier } from "./credits";
import type { Field } from "./records";

/**
 * The only way File Audit code touches the database. Every method is
 * bound to one company when the store is created, and every query includes
 * that companyId, so one provider can never read, list, change or delete
 * another's runs, actions, settings or audit trail. Pages and actions never
 * import db for these tables directly (tests/file-assurance-isolation.test.ts).
 */

type Db = Pick<PrismaClient, "faRun" | "faAction" | "faSettings" | "faAudit" | "faConnection" | "faCreditTx" | "$transaction" | "$executeRaw">;

export type FaSettingsValue = {
  thresholds: Thresholds;
  columns: Partial<Record<Field, string[]>>;
  workerUsers: Record<string, string>;
  retentionYears: number;
  replyTo: string | null;
  aiReading: boolean;
  weeklyRun: boolean;
};

export const auditHash = (prevHash: string, e: { companyId: string; actorId: string | null; action: string; detail: unknown; createdAt: Date }) =>
  createHash("sha256").update(JSON.stringify([prevHash, e.companyId, e.actorId, e.action, e.detail ?? null, e.createdAt.toISOString()])).digest("hex");

/** The shared workspace for RoomsNow site admins (see access.ts). */
export const ADMIN_WORKSPACE = "roomsnow-admin";

export function faStore(db: Db, companyId: string) {
  if (!companyId) throw new Error("File Audit store needs a company.");
  const scope = { companyId };

  const store = {
    companyId,

    async settings(): Promise<FaSettingsValue> {
      const row = await db.faSettings.findUnique({ where: { companyId } });
      return {
        thresholds: { ...DEFAULT_THRESHOLDS, ...((row?.thresholds as Partial<Thresholds>) ?? {}) },
        columns: (row?.columns as FaSettingsValue["columns"]) ?? {},
        workerUsers: (row?.workerUsers as Record<string, string>) ?? {},
        retentionYears: row?.retentionYears ?? 7,
        replyTo: row?.replyTo ?? null,
        aiReading: row?.aiReading ?? false,
        weeklyRun: row?.weeklyRun ?? false,
      };
    },
    saveSettings(v: FaSettingsValue) {
      const data = { thresholds: v.thresholds as unknown as Prisma.InputJsonValue, columns: v.columns as Prisma.InputJsonValue, workerUsers: v.workerUsers, retentionYears: v.retentionYears, replyTo: v.replyTo, aiReading: v.aiReading, weeklyRun: v.weeklyRun };
      return db.faSettings.upsert({ where: { companyId }, create: { companyId, ...data }, update: data });
    },

    markWeekly(at: Date) {
      return db.faSettings.updateMany({ where: scope, data: { lastWeeklyAt: at } });
    },

    connections() {
      return db.faConnection.findMany({ where: scope, select: { id: true, provider: true, accountEmail: true, folderId: true, createdAt: true } });
    },
    connection(provider: string) {
      return db.faConnection.findFirst({ where: { ...scope, provider } });
    },
    saveConnection(provider: string, data: { accountEmail: string; refreshToken: string; folderId?: string | null; connectedById: string }) {
      return db.faConnection.upsert({ where: { companyId_provider: { companyId, provider } }, create: { companyId, provider, ...data }, update: data });
    },
    updateConnection(provider: string, data: { refreshToken?: string; folderId?: string | null }) {
      return db.faConnection.updateMany({ where: { ...scope, provider }, data });
    },
    removeConnection(provider: string) {
      return db.faConnection.deleteMany({ where: { ...scope, provider } });
    },

    /** Free audits used today: which depth was picked and how many. */
    async freeToday(day: string) {
      const prefix = `free:${companyId}:${day}:`;
      const rows = await db.faCreditTx.findMany({ where: { ...scope, ref: { startsWith: prefix } }, select: { ref: true, reason: true } });
      const used = rows.filter((r) => r.ref?.startsWith(prefix));
      const tier = used[0]?.reason.split(":")[1]?.toUpperCase() as Tier | undefined;
      return { tier: tier && tier in FREE_DAILY ? tier : null, count: used.length };
    },
    /**
     * Credit balance (sum of the ledger) and today's free audits left. The free
     * allowance is one pick a day (2 Mild or 2 Oversight; Intense is never free): once a free
     * audit is used, only more of that depth are free.
     */
    async credits(day: string) {
      const [sum, today] = await Promise.all([db.faCreditTx.aggregate({ where: scope, _sum: { delta: true } }), store.freeToday(day)]);
      const freeLeft = { ...FREE_DAILY };
      if (today.count) for (const t of Object.keys(freeLeft) as Tier[]) freeLeft[t] = t === today.tier ? Math.max(0, FREE_DAILY[t] - today.count) : 0;
      return { balance: sum._sum.delta ?? 0, freeLeft, freeUsed: Object.values(freeLeft).every((n) => n === 0) };
    },
    /** Claims a free audit at this depth. Slots are numbered per day, so the unique ref caps the count. */
    async useFree(day: string, tier: Tier, runId?: string) {
      // shortcut: two simultaneous free audits at different depths could both get through; rare, and both are small.
      const today = await store.freeToday(day);
      if (today.tier && today.tier !== tier) return false;
      for (let n = today.count + 1; n <= FREE_DAILY[tier]; n += 1) {
        try {
          await db.faCreditTx.create({ data: { companyId, delta: 0, reason: `free_daily:${tier.toLowerCase()}`, ref: `free:${companyId}:${day}:${n}`, runId } });
          return true;
        } catch (error) {
          if ((error as { code?: string }).code !== "P2002") throw error;
        }
      }
      return false;
    },
    /** Takes credits if the balance covers them. Serialised per company so two audits can't overspend. */
    spend(cost: number, reason: string, runId?: string) {
      return db.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`fa-credits:${companyId}`}))`;
        const sum = await tx.faCreditTx.aggregate({ where: scope, _sum: { delta: true } });
        if ((sum._sum.delta ?? 0) < cost) return false;
        await tx.faCreditTx.create({ data: { companyId, delta: -cost, reason, runId } });
        return true;
      });
    },
    /** Adds credits. With a ref (a Stripe checkout) it only ever happens once. */
    async grant(amount: number, reason: string, ref?: string, runId?: string) {
      try {
        await db.faCreditTx.create({ data: { companyId, delta: amount, reason, ref, runId } });
        return true;
      } catch (error) {
        if ((error as { code?: string }).code === "P2002") return false;
        throw error;
      }
    },
    creditHistory(take = 20) {
      return db.faCreditTx.findMany({ where: scope, orderBy: { createdAt: "desc" }, take });
    },
    setRunResult(id: string, result: unknown, counts?: { major: number; high: number; medium: number; ok: number }) {
      return db.faRun.updateMany({ where: { id, ...scope }, data: { result: result as Prisma.InputJsonValue, ...counts } });
    },

    /** Pass createdById for a worker, who only sees the checks they ran. */
    listRuns(take = 30, createdById?: string) {
      return db.faRun.findMany({ where: { ...scope, ...(createdById ? { createdById } : {}) }, orderBy: { createdAt: "desc" }, take, select: { id: true, createdAt: true, major: true, high: true, medium: true, ok: true, filesChecked: true, filesSkipped: true, signedOffAt: true, requestDate: true } });
    },
    /** Every check with its results, newest first, for the Files tab. */
    listRunFiles(take = 500) {
      return db.faRun.findMany({ where: scope, orderBy: { createdAt: "desc" }, take, select: { id: true, createdAt: true, result: true } });
    },
    getRun(id: string) {
      return db.faRun.findFirst({ where: { id, ...scope } });
    },
    previousRun(before: Date) {
      return db.faRun.findFirst({ where: { ...scope, createdAt: { lt: before } }, orderBy: { createdAt: "desc" } });
    },
    createRun(data: Omit<Prisma.FaRunUncheckedCreateInput, "companyId">) {
      return db.faRun.create({ data: { ...data, companyId } });
    },
    signOff(id: string, userId: string, note: string | null) {
      return db.faRun.updateMany({ where: { id, ...scope, signedOffAt: null }, data: { signedOffById: userId, signedOffAt: new Date(), signOffNote: note } });
    },

    saveAiSummary(id: string, text: string) {
      return db.faRun.updateMany({ where: { id, ...scope }, data: { aiSummary: text, aiSummaryAt: new Date() } });
    },

    listActions(where: Prisma.FaActionWhereInput = {}) {
      return db.faAction.findMany({ where: { ...where, ...scope }, orderBy: [{ status: "desc" }, { dueAt: "asc" }, { residentLabel: "asc" }], take: 2000 });
    },
    createActions(rows: Omit<Prisma.FaActionCreateManyInput, "companyId">[]) {
      return db.faAction.createMany({ data: rows.map((r) => ({ ...r, companyId })) });
    },
    /** Marks an action done. Workers may only close their own (assigneeUserId). */
    completeAction(id: string, userId: string, explanation: string | null, onlyOwn: boolean) {
      return db.faAction.updateMany({
        where: { id, ...scope, status: "OPEN", ...(onlyOwn ? { assigneeUserId: userId } : {}) },
        data: { status: "DONE", doneAt: new Date(), doneById: userId, explanation },
      });
    },
    reopenAction(id: string) {
      return db.faAction.updateMany({ where: { id, ...scope }, data: { status: "OPEN", doneAt: null, doneById: null } });
    },

    async audit(actorId: string | null, action: string, detail?: Record<string, unknown>) {
      // Serialised per company with an advisory lock so the chain never forks.
      return db.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`fa-audit:${companyId}`}))`;
        const last = await tx.faAudit.findFirst({ where: scope, orderBy: { createdAt: "desc" }, select: { hash: true } });
        const createdAt = new Date();
        const prevHash = last?.hash ?? "GENESIS";
        const hash = auditHash(prevHash, { companyId, actorId, action, detail: detail ?? null, createdAt });
        return tx.faAudit.create({ data: { companyId, actorId, action, detail: (detail ?? undefined) as Prisma.InputJsonValue | undefined, createdAt, prevHash, hash } });
      });
    },
    listAudit(take = 300) {
      return db.faAudit.findMany({ where: scope, orderBy: { createdAt: "asc" }, take: 5000 }).then((rows) => ({ rows: rows.slice(-take).reverse(), intact: verifyChain(rows) }));
    },

    /** Deletes runs and actions older than the retention period. */
    async purgeExpired(now = new Date()) {
      const { retentionYears } = await store.settings();
      const cutoff = new Date(now);
      cutoff.setFullYear(cutoff.getFullYear() - retentionYears);
      const old = await db.faRun.findMany({ where: { ...scope, createdAt: { lt: cutoff } }, select: { id: true } });
      if (!old.length) return 0;
      const ids = old.map((r) => r.id);
      await db.faAction.deleteMany({ where: { ...scope, runId: { in: ids } } });
      await db.faRun.deleteMany({ where: { ...scope, id: { in: ids } } });
      return ids.length;
    },

    /** Removes everything this provider has in File Audit, including the audit trail. Credits stay: they are payment records with no resident data. */
    async deleteAll() {
      await db.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('roomsnow.fa_purge', 'on', true)`;
        await tx.faAudit.deleteMany({ where: scope });
        await tx.faAction.deleteMany({ where: scope });
        await tx.faRun.deleteMany({ where: scope });
        await tx.faSettings.deleteMany({ where: scope });
        await tx.faConnection.deleteMany({ where: scope });
      });
    },
  };
  return store;
}

export type FaStore = ReturnType<typeof faStore>;

/** True when every row's hash matches its contents and links to the row before it. */
export function verifyChain(rows: { companyId: string; actorId: string | null; action: string; detail: unknown; createdAt: Date; prevHash: string; hash: string }[]) {
  let prev = "GENESIS";
  for (const r of rows) {
    if (r.prevHash !== prev || auditHash(prev, r) !== r.hash) return false;
    prev = r.hash;
  }
  return true;
}

/** Hourly: applies each provider's retention period. */
export async function purgeAllExpired(db: Db, now = new Date()) {
  const companies = await db.faRun.findMany({ distinct: ["companyId"], select: { companyId: true } });
  let removed = 0;
  for (const { companyId } of companies) removed += await faStore(db, companyId).purgeExpired(now);
  return removed;
}

/** Providers with the weekly check on that haven't had one in the last six days. */
export function weeklyDue(db: Db, now = new Date()) {
  const since = new Date(now.getTime() - 6 * 86_400_000);
  return db.faSettings.findMany({ where: { weeklyRun: true, OR: [{ lastWeeklyAt: null }, { lastWeeklyAt: { lt: since } }] }, select: { companyId: true } });
}

let scheduled = false;
export function scheduleFileAssuranceRetention(db: Db) {
  if (scheduled) return;
  scheduled = true;
  const run = () => void purgeAllExpired(db).catch((error) => console.error("[file-assurance] retention failed", error instanceof Error ? error.message : "unknown"));
  setTimeout(run, 570_000);
  setInterval(run, 60 * 60 * 1000);
}
