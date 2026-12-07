import { permanentRedirect } from "next/navigation";
import { requireFileAssurance } from "@/lib/file-assurance/access";

// Support Roadmap moved to its own place under Tools & audit.
export default async function OldRoadmap() {
  await requireFileAssurance("WORKER", "/provider/tools/roadmap");
  permanentRedirect("/provider/tools/roadmap");
}
