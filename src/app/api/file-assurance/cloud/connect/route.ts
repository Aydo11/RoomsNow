import { createHash, randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { fileAssuranceForApi } from "@/lib/file-assurance/access";
import { authorizeUrl, cloudConfigured, type CloudProvider } from "@/lib/file-assurance/cloud";

export const runtime = "nodejs";
const SETTINGS = "/provider/file-assurance/settings";

/** Starts connecting Google Drive or OneDrive. Owners only. */
export async function GET(request: NextRequest) {
  const base = process.env.APP_URL || request.url;
  const fa = await fileAssuranceForApi("ADMIN");
  if (!fa) return new Response("Not found", { status: 404 });
  const provider = request.nextUrl.searchParams.get("provider") as CloudProvider;
  if ((provider !== "GOOGLE" && provider !== "MICROSOFT") || !cloudConfigured(provider) || !process.env.APP_URL) return NextResponse.redirect(new URL(`${SETTINGS}?cloud=unavailable`, base));
  const state = randomBytes(24).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  const response = NextResponse.redirect(authorizeUrl(provider, state, createHash("sha256").update(verifier).digest("base64url")));
  const options = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, maxAge: 600, path: "/api/file-assurance/cloud" };
  response.cookies.set("fa_cloud_state", state, options);
  response.cookies.set("fa_cloud_verifier", verifier, options);
  response.cookies.set("fa_cloud_provider", provider, options);
  return response;
}
