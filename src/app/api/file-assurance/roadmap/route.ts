import { NextResponse } from "next/server";
import { fileAssuranceForApi } from "@/lib/file-assurance/access";
import { extract, needsOcr } from "@/lib/file-assurance/extract";
import { ocrBudget, ocrText } from "@/lib/file-assurance/ocr";
import { clamavEnabled, clamScan } from "@/lib/file-assurance/safety";
import { aiEnabled, askClaude } from "@/lib/file-assurance/ai";
import { londonDay } from "@/lib/file-assurance/execute";
import { ROADMAP_PRICE, writeRoadmap, type RoadmapInput } from "@/lib/file-assurance/roadmap";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Builds a support roadmap from uploaded or pasted documents. Files are read
 * in memory and dropped; nothing about the resident is saved. The only record
 * is a credit line ("support_roadmap:new" or ":update").
 */

const MAX_BYTES = 40 * 1024 * 1024;

async function readFiles(files: File[]): Promise<{ text: string; notes: string[] }> {
  const notes: string[] = [];
  const parts: string[] = [];
  const budget = ocrBudget();
  for (const f of files) {
    const name = f.name.slice(0, 200);
    const data = Buffer.from(await f.arrayBuffer());
    if (clamavEnabled() && (await clamScan(data)) !== "OK") {
      notes.push(`${name}: not read (the virus scan flagged it).`);
      continue;
    }
    if (needsOcr(name, data)) {
      const t = await ocrText(name, data, budget).catch(() => "");
      if (t.replace(/\s/g, "").length >= 40) parts.push(`[${name}]\n${t}`);
      else notes.push(`${name}: a scan we couldn't read. Paste the text instead.`);
      continue;
    }
    const e = extract(name, data);
    if (e.kind === "text") parts.push(`[${name}]\n${e.text}`);
    else if (e.kind === "table") parts.push(`[${name}]\n${e.rows.map((r) => r.join(" | ")).join("\n")}`);
    else notes.push(`${name}: ${e.reason}`);
  }
  return { text: parts.join("\n\n"), notes };
}

export async function POST(request: Request) {
  const fa = await fileAssuranceForApi("WORKER");
  if (!fa) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!aiEnabled()) return NextResponse.json({ error: "Support Roadmap isn't available yet: the AI key needs adding to the server." }, { status: 503 });
  const limited = await rateLimit(`fa-roadmap:${fa.user.id}`, { limit: 20, windowMs: 60 * 60_000 });
  if (!limited.ok) return NextResponse.json({ error: "That's a lot of roadmaps in an hour. Try again later." }, { status: 429 });
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES) return NextResponse.json({ error: "The files are over 40MB together." }, { status: 413 });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "The files didn't arrive in one piece." }, { status: 400 });
  }
  const field = (k: string, max = 20_000) => String(form.get(k) ?? "").slice(0, max);
  const filesOf = (k: string) => form.getAll(k).filter((f): f is File => typeof f !== "string" && f.size > 0).slice(0, 10);

  let risk, plan, other, previous;
  try {
    [risk, plan, other, previous] = await Promise.all([readFiles(filesOf("riskFile")), readFiles(filesOf("planFile")), readFiles(filesOf("otherFiles")), readFiles(filesOf("previousFile"))]);
  } catch {
    return NextResponse.json({ error: "The virus scanner isn't responding. Try again in a few minutes." }, { status: 503 });
  }
  const join = (...t: string[]) => t.filter((x) => x.trim()).join("\n\n");
  const input: RoadmapInput = {
    name: field("name", 120).trim(),
    address: field("address", 400),
    risk: join(risk.text, field("riskText", 60_000)),
    plan: join(plan.text, field("planText", 60_000)),
    other: other.text,
    changes: field("changes", 4000),
    preferences: field("preferences", 2000),
    previous: join(previous.text, field("previousText", 40_000)),
    frequency: field("frequency", 20) === "fortnightly" ? "fortnightly" : "weekly",
    length: ["30 minutes", "60 minutes", "90 minutes"].includes(field("length", 20)) ? field("length", 20) : "60 minutes",
    mode: field("mode", 20) === "phone" ? "by phone" : "face to face",
    weeks: [4, 6, 8, 12].includes(Number(field("weeks", 2))) ? Number(field("weeks", 2)) : 6,
  };
  const notes = [...risk.notes, ...plan.notes, ...other.notes, ...previous.notes];
  if (!input.name) return NextResponse.json({ error: "Add the resident's name." }, { status: 400 });
  if (!input.plan.trim() && !input.risk.trim()) return NextResponse.json({ error: "Upload or paste the support plan or the risk assessment.", notes }, { status: 400 });

  const update = Boolean(input.previous.trim());
  const cost = ROADMAP_PRICE[update ? "UPDATE" : "NEW"];
  if (!fa.siteAdmin && (await fa.store.credits(londonDay())).balance < cost) return NextResponse.json({ error: `This needs ${cost} credits. Top up in File Audit → Credits.`, notes }, { status: 402 });

  const written = await writeRoadmap(input, askClaude);
  if (!written) console.error("[support-roadmap] the route couldn't be planned");
  const roadmap = written?.roadmap;
  if (written?.missing.length) notes.push(`The guide for week ${written.missing.join(", ")} couldn't be written, so only its outline is shown. Edit it, or update the roadmap to try again.`);
  if (!roadmap) return NextResponse.json({ error: "The roadmap couldn't be written this time. You haven't been charged: try again.", notes }, { status: 502 });
  if (!fa.siteAdmin && !(await fa.store.spend(cost, `support_roadmap:${update ? "update" : "new"}`))) return NextResponse.json({ error: `This needs ${cost} credits. Top up in File Audit → Credits.`, notes }, { status: 402 });

  return NextResponse.json({ roadmap, notes, cost: fa.siteAdmin ? 0 : cost, update, warnings: warnings(input) });
}

/** Pre-flight warnings shown above the roadmap. */
function warnings(i: RoadmapInput) {
  const out: string[] = [];
  if (!i.risk.trim()) out.push("No risk assessment: the guidance is built from the support plan only, so no risk controls are shown.");
  if (!i.plan.trim()) out.push("No support plan: outcomes can't be linked to the resident's own goals.");
  const years = [...i.risk.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/g)].map((m) => new Date(Number(m[3].length === 2 ? `20${m[3]}` : m[3]), Number(m[2]) - 1, Number(m[1])).getTime()).filter((t) => t && t <= Date.now());
  if (years.length && Date.now() - Math.max(...years) > 183 * 86_400_000) out.push("The newest date in the risk assessment is over 6 months old: check it's still current.");
  return out;
}
