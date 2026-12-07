import { NextResponse } from "next/server";
import { fileAssuranceForApi } from "@/lib/file-assurance/access";
import { aiEnabled, askClaude } from "@/lib/file-assurance/ai";
import { londonDay } from "@/lib/file-assurance/execute";
import { docPrompt, docSystem, docTool, parseDoc } from "@/lib/file-assurance/doc-tools";
import type { Person } from "@/lib/file-assurance/form-fill";
import { readUploads } from "@/lib/file-assurance/read-uploads";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * The document tools (referral checker, support evidence pack, incident
 * report, move-on readiness, policy pack). Files are read in memory and
 * dropped; the only record is a "doc_tool:<slug>" credit line.
 */
export async function POST(request: Request) {
  const fa = await fileAssuranceForApi("WORKER");
  if (!fa) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!aiEnabled()) return NextResponse.json({ error: "This tool isn't available yet: the AI key needs adding to the server." }, { status: 503 });
  const limited = await rateLimit(`fa-doctool:${fa.user.id}`, { limit: 30, windowMs: 60 * 60_000 });
  if (!limited.ok) return NextResponse.json({ error: "That's a lot of checks in an hour. Try again later." }, { status: 429 });
  if (Number(request.headers.get("content-length") ?? 0) > 40 * 1024 * 1024) return NextResponse.json({ error: "The files are over 40MB together." }, { status: 413 });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "The files didn't arrive in one piece." }, { status: 400 });
  }
  const tool = docTool(String(form.get("tool") ?? ""));
  if (!tool) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const field = (k: string, max = 400) => String(form.get(k) ?? "").slice(0, max).trim();
  const person: Person = { name: tool.resident ? field("name", 120) : "", dob: "", ni: "", address: tool.resident ? field("address") : "", phone: "" };
  if (tool.resident && !person.name) return NextResponse.json({ error: "Add the resident's name." }, { status: 400 });

  const texts: Record<string, string> = {};
  const notes: string[] = [];
  try {
    for (const input of tool.inputs) {
      const read = await readUploads(form.getAll(input.key).filter((f): f is File => typeof f !== "string" && f.size > 0).slice(0, 10));
      texts[input.key] = [read.text, input.paste ? field(`${input.key}Text`, 40_000) : ""].filter((x) => x.trim()).join("\n\n");
      notes.push(...read.notes);
    }
  } catch {
    return NextResponse.json({ error: "The virus scanner isn't responding. Try again in a few minutes." }, { status: 503 });
  }
  const empty = tool.inputs.find((i) => i.required && !texts[i.key].trim());
  if (empty) return NextResponse.json({ error: `Add ${empty.label.charAt(0).toLowerCase()}${empty.label.slice(1)}.`, notes }, { status: 400 });

  if (!fa.siteAdmin && (await fa.store.credits(londonDay())).balance < tool.price) return NextResponse.json({ error: `This needs ${tool.price} credits. Top up in File Audit → Credits.`, notes }, { status: 402 });
  const today = new Date().toLocaleDateString("en-GB", { timeZone: "Europe/London" });
  const prompt = docPrompt(tool, texts, field("notes", 8000), person, { worker: `${fa.user.firstName} ${fa.user.lastName}`.trim(), company: fa.companyName, today });
  const report = parseDoc((await askClaude(prompt, docSystem(tool), 16000, "low")) ?? "", tool, person);
  if (!report) return NextResponse.json({ error: "That didn't work this time. You haven't been charged: try again.", notes }, { status: 502 });
  if (!fa.siteAdmin && !(await fa.store.spend(tool.price, `doc_tool:${tool.slug}`))) return NextResponse.json({ error: `This needs ${tool.price} credits. Top up in File Audit → Credits.`, notes }, { status: 402 });

  return NextResponse.json({ report, notes, cost: fa.siteAdmin ? 0 : tool.price });
}
