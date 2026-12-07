import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { faStore, verifyChain } from "../src/lib/file-assurance/store";

/**
 * Provider separation. An in-memory stand-in for the four File Assurance
 * tables applies the same `where` rules Postgres would, so these tests prove
 * the store itself never reaches across companies.
 */

type Row = Record<string, unknown>;
function matches(row: Row, where: Row = {}): boolean {
  return Object.entries(where).every(([k, cond]) => {
    const v = row[k];
    if (cond && typeof cond === "object" && !(cond instanceof Date)) {
      const c = cond as Row;
      if ("in" in c) return (c.in as unknown[]).includes(v);
      if ("lt" in c) return (v as Date) < (c.lt as Date);
      if ("gte" in c) return (v as Date) >= (c.gte as Date);
      return true;
    }
    return cond === null ? v === null || v === undefined : v === cond;
  });
}
function table(rows: Row[] = []) {
  return {
    rows,
    findUnique: async ({ where }: { where: Row }) => rows.find((r) => matches(r, where)) ?? null,
    findFirst: async ({ where }: { where: Row }) => rows.filter((r) => matches(r, where)).at(-1) ?? null,
    findMany: async ({ where }: { where: Row }) => rows.filter((r) => matches(r, where)),
    create: async ({ data }: { data: Row }) => { const row = { id: `id${rows.length + Math.random()}`, createdAt: new Date(), ...data }; rows.push(row); return row; },
    createMany: async ({ data }: { data: Row[] }) => { rows.push(...data.map((d, i) => ({ id: `m${i}${Math.random()}`, ...d }))); return { count: data.length }; },
    updateMany: async ({ where, data }: { where: Row; data: Row }) => { const hit = rows.filter((r) => matches(r, where)); hit.forEach((r) => Object.assign(r, data)); return { count: hit.length }; },
    upsert: async ({ where, create, update }: { where: Row; create: Row; update: Row }) => { const r = rows.find((x) => matches(x, where)); if (r) Object.assign(r, update); else rows.push({ ...create }); return r; },
    aggregate: async ({ where }: { where: Row }) => ({ _sum: { delta: rows.filter((r) => matches(r, where)).reduce((n, r) => n + (r.delta as number), 0) } }),
    deleteMany: async ({ where }: { where: Row }) => { const keep = rows.filter((r) => !matches(r, where)); const n = rows.length - keep.length; rows.splice(0, rows.length, ...keep); return { count: n }; },
  };
}
function fakeDb() {
  const db = { faRun: table(), faAction: table(), faSettings: table(), faAudit: table(), faConnection: table(), faCreditTx: table(), $executeRaw: async () => 0, $transaction: async (fn: (tx: unknown) => unknown) => fn(db) };
  return db;
}

async function seed() {
  const db = fakeDb();
  const a = faStore(db as never, "company-a");
  const b = faStore(db as never, "company-b");
  const runB = await b.createRun({ createdById: "ub", result: { residents: [], files: [] } });
  await b.createActions([{ runId: runB.id as string, residentRef: "r", residentLabel: "MJ", worker: "Bo", assigneeUserId: "ub", severity: "HIGH", code: "late_notes", title: "t", detail: "d", status: "OPEN", dueAt: new Date() }]);
  await b.saveSettings({ ...(await b.settings()), retentionYears: 3 });
  await b.audit("ub", "run.created", { runId: runB.id });
  return { db, a, b, runB };
}

test("provider A can't read, list or infer provider B's runs", async () => {
  const { a, runB } = await seed();
  assert.equal(await a.getRun(runB.id as string), null);
  assert.deepEqual(await a.listRuns(), []);
  assert.equal(await a.previousRun(new Date(Date.now() + 1000)), null);
});

test("provider A can't see, complete or reopen provider B's actions", async () => {
  const { db, a } = await seed();
  assert.deepEqual(await a.listActions(), []);
  // Even passing B's company id in the filter is overridden by the store's scope.
  assert.deepEqual(await a.listActions({ companyId: "company-b" }), []);
  const id = db.faAction.rows[0].id as string;
  assert.equal((await a.completeAction(id, "ua", "done", false)).count, 0);
  assert.equal((await a.reopenAction(id)).count, 0);
  assert.equal(db.faAction.rows[0].status, "OPEN");
});

test("provider A can't sign off B's run, read B's settings or audit trail", async () => {
  const { a, runB } = await seed();
  assert.equal((await a.signOff(runB.id as string, "ua", null)).count, 0);
  assert.equal((await a.settings()).retentionYears, 7);
  assert.deepEqual((await a.listAudit()).rows, []);
});

test("deleting provider A's data leaves provider B's untouched", async () => {
  const { db, a, b } = await seed();
  await a.createRun({ createdById: "ua", result: { residents: [], files: [] } });
  await a.deleteAll();
  assert.equal(db.faRun.rows.length, 1);
  assert.equal((await b.listRuns()).length, 1);
  assert.equal((await b.listAudit()).rows.length, 1);
});

test("provider A can't see or use provider B's Drive or OneDrive", async () => {
  const { a, b } = await seed();
  await b.saveConnection("MICROSOFT", { accountEmail: "b@x", refreshToken: "sealed", connectedById: "ub" });
  assert.equal(await a.connection("MICROSOFT"), null);
  assert.deepEqual(await a.connections(), []);
  await a.removeConnection("MICROSOFT");
  assert.ok(await b.connection("MICROSOFT"));
});

test("a worker can only complete actions assigned to them", async () => {
  const { db, b } = await seed();
  const id = db.faAction.rows[0].id as string;
  assert.equal((await b.completeAction(id, "someone-else", null, true)).count, 0);
  assert.equal((await b.completeAction(id, "ub", "Late entry added", true)).count, 1);
});

test("the audit trail is hash-chained and edits break the chain", async () => {
  const { db, b } = await seed();
  await b.audit("ub", "run.viewed", { runId: "x" });
  assert.equal((await b.listAudit()).intact, true);
  const rows = db.faAudit.rows as never[];
  (rows[0] as Row).action = "something.else";
  assert.equal(verifyChain(rows), false);
});

test("retention deletes runs older than the provider's setting", async () => {
  const { db, b } = await seed();
  (db.faRun.rows[0] as Row).createdAt = new Date("2020-01-01");
  assert.equal(await b.purgeExpired(new Date("2026-12-01")), 1);
  assert.equal(db.faAction.rows.length, 0);
});

test("credits: balance, spending and refunds stay inside one provider, and survive delete-all", async () => {
  const db = fakeDb();
  const a = faStore(db as never, "company-a");
  const b = faStore(db as never, "company-b");
  await a.grant(20, "purchase:small", "checkout:1");
  assert.equal((await a.credits("2026-12-03")).balance, 20);
  assert.equal((await b.credits("2026-12-03")).balance, 0);
  assert.equal(await b.spend(5, "audit"), false);
  assert.equal(await a.spend(15, "audit"), true);
  assert.equal(await a.spend(6, "audit"), false);
  assert.equal((await a.credits("2026-12-03")).balance, 5);
  assert.equal(await a.useFree("2026-12-03", "INTENSE"), false, "Intense is never free");
  assert.equal(await a.useFree("2026-12-03", "MILD"), true);
  assert.equal((await a.credits("2026-12-03")).freeLeft.MILD, 1);
  assert.equal((await a.credits("2026-12-03")).freeLeft.OVERSIGHT, 0);
  assert.equal(await a.useFree("2026-12-03", "OVERSIGHT"), false);
  assert.equal((await b.credits("2026-12-03")).freeLeft.MILD, 2);
  await a.deleteAll();
  assert.equal((await a.credits("2026-12-03")).balance, 5);
});

/* ---------- Static guards ---------- */

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));
}

test("only the store touches File Assurance tables", () => {
  const offenders = files("src").filter((f) => /\.(ts|tsx)$/.test(f) && !f.endsWith(join("file-assurance", "store.ts"))).filter((f) => /\bdb\.fa(Run|Action|Settings|Audit|Connection|CreditTx)\b/.test(readFileSync(f, "utf8")));
  assert.deepEqual(offenders, []);
});

test("every File Assurance page, route and action checks access on the server", () => {
  const entry = [...files(join("src", "app")).filter((f) => f.includes("file-assurance") && /(page|route)\.tsx?$/.test(f)), join("src", "server", "actions", "file-assurance.ts")];
  assert.ok(entry.length >= 4);
  for (const f of entry) assert.match(readFileSync(f, "utf8"), /requireFileAssurance|fileAssuranceForApi/, f);
});

test("a support worker's list shows only the checks they ran; personal workspaces stay separate", async () => {
  const db = fakeDb();
  const team = faStore(db as never, "company-a");
  await team.createRun({ createdById: "manager", result: { residents: [], files: [] } });
  const mine = await team.createRun({ createdById: "worker", result: { residents: [], files: [] } });
  assert.deepEqual((await team.listRuns(30, "worker")).map((r) => r.id), [mine.id]);
  assert.equal((await team.listRuns(30)).length, 2);
  const personal = faStore(db as never, "user:worker");
  assert.equal((await personal.listRuns()).length, 0);
});

test("support worker invitations never make someone company staff", () => {
  const src = readFileSync(join(process.cwd(), "src/server/actions/tool-team.ts"), "utf8");
  assert.doesNotMatch(src, /companyStaff/);
});
