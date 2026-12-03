import { SAMPLE_PDFS } from "@/lib/file-assurance/sample";

/** Public File Audit sample reports (fictional data), linked from provider emails. */
export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  const make = SAMPLE_PDFS[(await params).name];
  if (!make) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(make()), { headers: { "Content-Type": "application/pdf", "Content-Disposition": "inline", "Cache-Control": "public, max-age=86400", "X-Robots-Tag": "noindex" } });
}
