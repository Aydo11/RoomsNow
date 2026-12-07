import { NextResponse } from "next/server";
import { fileAssuranceForApi } from "@/lib/file-assurance/access";
import { parseRoadmap, parseStart } from "@/lib/file-assurance/roadmap";
import { residentPdf, roadmapPdf } from "@/lib/file-assurance/roadmap-pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Turns the (edited) roadmap on the worker's page into a PDF. Nothing is saved. */
export async function POST(request: Request) {
  const fa = await fileAssuranceForApi("WORKER");
  if (!fa) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = (await request.json().catch(() => null)) as { roadmap?: unknown; name?: string; address?: string; resident?: boolean; start?: string; frequency?: string } | null;
  // Re-validate through the same parser so only known fields and lengths reach the PDF.
  const roadmap = body?.roadmap ? parseRoadmap(JSON.stringify(body.roadmap)) : null;
  if (!roadmap) return NextResponse.json({ error: "Nothing to print." }, { status: 400 });
  const pdf = (body?.resident === true ? residentPdf : roadmapPdf)({ roadmap, name: String(body?.name ?? "").slice(0, 120), address: String(body?.address ?? "").slice(0, 400), worker: `${fa.user.firstName} ${fa.user.lastName}`.trim(), company: fa.companyName, date: new Date(), start: parseStart(body?.start), frequency: body?.frequency === "fortnightly" ? "fortnightly" : "weekly" });
  return new NextResponse(new Uint8Array(pdf), { headers: { "content-type": "application/pdf", "cache-control": "no-store" } });
}
