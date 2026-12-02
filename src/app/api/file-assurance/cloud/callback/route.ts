import { NextRequest, NextResponse } from "next/server";
import { fileAssuranceForApi } from "@/lib/file-assurance/access";
import { connectCloud, type CloudProvider } from "@/lib/file-assurance/cloud";

export const runtime = "nodejs";
const SETTINGS = "/provider/file-assurance/settings";

/** Google / Microsoft send the owner back here after they allow access. */
export async function GET(request: NextRequest) {
  const base = process.env.APP_URL || request.url;
  const done = (q: string) => {
    const res = NextResponse.redirect(new URL(`${SETTINGS}?cloud=${q}`, base));
    for (const n of ["fa_cloud_state", "fa_cloud_verifier", "fa_cloud_provider"]) res.cookies.delete(n);
    return res;
  };
  const fa = await fileAssuranceForApi("ADMIN");
  if (!fa) return done("failed");
  const q = request.nextUrl.searchParams;
  const state = request.cookies.get("fa_cloud_state")?.value;
  const verifier = request.cookies.get("fa_cloud_verifier")?.value;
  const provider = request.cookies.get("fa_cloud_provider")?.value as CloudProvider | undefined;
  const code = q.get("code");
  if (!state || state !== q.get("state") || !verifier || !code || (provider !== "GOOGLE" && provider !== "MICROSOFT")) return done("failed");
  try {
    await connectCloud(fa.store, provider, code, verifier, fa.user.id);
    await fa.store.audit(fa.user.id, "cloud.connected", { provider });
    return done("connected");
  } catch (error) {
    console.error("[file-assurance] cloud connect failed", error instanceof Error ? error.message : "unknown");
    return done("failed");
  }
}
