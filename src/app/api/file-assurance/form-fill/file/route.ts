import { NextResponse } from "next/server";
import { fileAssuranceForApi } from "@/lib/file-assurance/access";
import { fillForm } from "@/lib/file-assurance/form-fill";
import { readTemplate } from "@/lib/file-assurance/read-uploads";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Form Filler, step 2: writes the checked answers into the same Word form. No AI, no charge, nothing kept. */
export async function POST(request: Request) {
  const fa = await fileAssuranceForApi("WORKER");
  if (!fa) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const limited = await rateLimit(`fa-formfile:${fa.user.id}`, { limit: 120, windowMs: 60 * 60_000 });
  if (!limited.ok) return NextResponse.json({ error: "Too many downloads in an hour. Try again later." }, { status: 429 });
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "The form didn't arrive in one piece." }, { status: 400 });
  }
  let values: Record<string, string> = {};
  try {
    const raw = JSON.parse(String(form.get("values") ?? "{}").slice(0, 2_000_000)) as Record<string, unknown>;
    values = Object.fromEntries(Object.entries(raw).filter((e): e is [string, string] => /^S\d+$/.test(e[0]) && typeof e[1] === "string"));
  } catch {
    return NextResponse.json({ error: "The answers didn't arrive in one piece." }, { status: 400 });
  }
  let template;
  try {
    template = await readTemplate(form.get("template"));
  } catch {
    return NextResponse.json({ error: "The virus scanner isn't responding. Try again in a few minutes." }, { status: 503 });
  }
  if ("error" in template) return NextResponse.json({ error: template.error }, { status: template.status });
  try {
    const out = fillForm(template.data, values);
    return new NextResponse(new Uint8Array(out), { headers: { "content-type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "cache-control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "The form couldn't be written." }, { status: 400 });
  }
}
