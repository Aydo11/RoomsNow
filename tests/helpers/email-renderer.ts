import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { brand } from "../../src/brand.config";
import * as welcome from "../../src/lib/welcome-content";
import * as boostPackages from "../../src/lib/boost-packages";
import * as sponsorPackages from "../../src/lib/sponsor-packages";
import * as spotlight from "../../src/lib/spotlight";
import * as whatsappAccess from "../../src/lib/whatsapp-access";
import * as proServices from "../../src/lib/pro-services";
import * as visibilityProof from "../../src/lib/visibility-proof";
import type * as Templates from "../../src/lib/email-template";

// Exercise the real server template outside Next's server-only module loader.
export function emailRenderer() {
 const source = readFileSync(new URL("../../src/lib/email-template.ts", import.meta.url), "utf8");
 const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
 const exports = {};
 runInNewContext(code, { exports, process: { env: { APP_URL: "https://www.roomsnow.co.uk" } }, require: (name: string) => {
   if (name === "server-only") return {};
   if (name === "@/brand.config") return { brand };
   if (name === "./welcome-content") return welcome;
   const pure: Record<string, unknown> = { "./boost-packages": boostPackages, "./sponsor-packages": sponsorPackages, "./spotlight": spotlight, "./whatsapp-access": whatsappAccess, "./pro-services": proServices, "./visibility-proof": visibilityProof };
   if (name in pure) return pure[name];
   throw new Error(`Unexpected email dependency: ${name}`);
 } });
 return exports as typeof Templates;
}
