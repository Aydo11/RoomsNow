import { NextResponse } from "next/server";
import { fileAssuranceForApi } from "@/lib/file-assurance/access";
import { deleteTemplate, listTemplates, saveTemplates } from "@/lib/file-assurance/form-templates";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** "My forms" for Form Filler: list, save (blank .docx forms only) and delete. */
export async function GET() {
  const fa = await fileAssuranceForApi("WORKER");
  if (!fa) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ forms: await listTemplates(fa.companyId) });
}

export async function POST(request: Request) {
  const fa = await fileAssuranceForApi("WORKER");
  if (!fa) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const limited = await rateLimit(`fa-formsave:${fa.user.id}`, { limit: 200, windowMs: 60 * 60_000 });
  if (!limited.ok) return NextResponse.json({ error: "That's a lot of forms in an hour. Try again later." }, { status: 429 });
  if (Number(request.headers.get("content-length") ?? 0) > 60 * 1024 * 1024) return NextResponse.json({ error: "Those files are over 60MB together. Save them in smaller batches." }, { status: 413 });
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "The files didn't arrive in one piece." }, { status: 400 });
  }
  const files = form.getAll("forms").filter((f): f is File => typeof f !== "string" && f.size > 0);
  if (!files.length) return NextResponse.json({ error: "Choose one or more blank Word forms." }, { status: 400 });
  try {
    const out = await saveTemplates(fa.companyId, fa.user.id, files);
    return NextResponse.json({ ...out, forms: await listTemplates(fa.companyId) });
  } catch {
    return NextResponse.json({ error: "The virus scanner isn't responding. Try again in a few minutes." }, { status: 503 });
  }
}

export async function DELETE(request: Request) {
  const fa = await fileAssuranceForApi("WORKER");
  if (!fa) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!(await deleteTemplate(fa.companyId, id, fa.user.id, fa.role !== "WORKER"))) return NextResponse.json({ error: "Only a manager or the person who saved it can delete this form." }, { status: 403 });
  return NextResponse.json({ forms: await listTemplates(fa.companyId) });
}
