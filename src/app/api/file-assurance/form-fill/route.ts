import { NextResponse } from "next/server";
import { fileAssuranceForApi } from "@/lib/file-assurance/access";
import { aiEnabled, askClaude } from "@/lib/file-assurance/ai";
import { londonDay } from "@/lib/file-assurance/execute";
import { FILL_SYSTEM, FORM_FILL_PRICE, fillPrompt, knownFill, parseFill, personalise, readForm, type Person } from "@/lib/file-assurance/form-fill";
import { readUploads } from "@/lib/file-assurance/read-uploads";
import { templateFrom } from "@/lib/file-assurance/form-templates";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Form Filler, step 1: finds the blanks in the provider's own Word form and
 * has the AI answer them from the resident's documents. Files are read in
 * memory and dropped; the only record is a "form_fill" credit line.
 * The worker checks the answers, then step 2 (./file) writes them into the form.
 */
export async function POST(request: Request) {
  const fa = await fileAssuranceForApi("WORKER");
  if (!fa) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!aiEnabled()) return NextResponse.json({ error: "Form Filler isn't available yet: the AI key needs adding to the server." }, { status: 503 });
  const limited = await rateLimit(`fa-formfill:${fa.user.id}`, { limit: 30, windowMs: 60 * 60_000 });
  if (!limited.ok) return NextResponse.json({ error: "That's a lot of forms in an hour. Try again later." }, { status: 429 });
  if (Number(request.headers.get("content-length") ?? 0) > 40 * 1024 * 1024) return NextResponse.json({ error: "The files are over 40MB together." }, { status: 413 });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "The files didn't arrive in one piece." }, { status: 400 });
  }
  const field = (k: string, max = 400) => String(form.get(k) ?? "").slice(0, max).trim();
  const today = new Date().toLocaleDateString("en-GB", { timeZone: "Europe/London" });
  const person: Person = {
    name: field("name", 120),
    dob: field("dob", 40),
    ni: field("ni", 20),
    address: field("address"),
    phone: field("phone", 40),
    email: field("email", 254),
    room: field("room", 40),
    moveIn: field("moveIn", 40),
    previous: field("previous"),
    worker: field("worker", 120) || `${fa.user.firstName} ${fa.user.lastName}`.trim(),
    appointment: field("appointment", 200),
    formDate: field("formDate", 40) || today,
  };
  const notesText = field("notes", 8000);
  if (!person.name) return NextResponse.json({ error: "Add the resident's name." }, { status: 400 });

  let template, sources;
  try {
    template = await templateFrom(form, fa.companyId);
    sources = await readUploads(form.getAll("sources").filter((f): f is File => typeof f !== "string" && f.size > 0).slice(0, 10));
  } catch {
    return NextResponse.json({ error: "The virus scanner isn't responding. Try again in a few minutes." }, { status: 503 });
  }
  if ("error" in template) return NextResponse.json({ error: template.error }, { status: template.status });
  let blank;
  try {
    blank = readForm(template.data);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "The form couldn't be opened." }, { status: 400 });
  }
  if (!blank.slots.length) return NextResponse.json({ error: "We couldn't find any blanks to fill in this form: it has no empty boxes, lines ending in a colon, or ____ lines." }, { status: 400 });
  if (!sources.text.trim() && !notesText) return NextResponse.json({ error: "Upload the resident's documents, or add notes for the form.", notes: sources.notes }, { status: 400 });

  if (!fa.siteAdmin && (await fa.store.credits(londonDay())).balance < FORM_FILL_PRICE) return NextResponse.json({ error: `This needs ${FORM_FILL_PRICE} credits. Top up in File Audit → Credits.` }, { status: 402 });
  const prompt = fillPrompt(blank.text, sources.text, notesText, person, { worker: person.worker!, company: fa.companyName, today: person.formDate!, formName: template.name.replace(/\.docx$/i, "") });
  const parsed = parseFill((await askClaude(prompt, FILL_SYSTEM, 32000, "low")) ?? "", blank.slots);
  if (!parsed) return NextResponse.json({ error: "The form couldn't be filled this time. You haven't been charged: try again.", notes: sources.notes }, { status: 502 });
  if (!fa.siteAdmin && !(await fa.store.spend(FORM_FILL_PRICE, "form_fill"))) return NextResponse.json({ error: `This needs ${FORM_FILL_PRICE} credits. Top up in File Audit → Credits.` }, { status: 402 });

  return NextResponse.json({
    slots: blank.slots.map((s) => ({ ...s, value: knownFill(s, person) || personalise(parsed.fill[s.id] ?? "", person) })),
    missing: parsed.missing.map((m) => personalise(m, person)),
    notes: sources.notes,
    cost: fa.siteAdmin ? 0 : FORM_FILL_PRICE,
  });
}
