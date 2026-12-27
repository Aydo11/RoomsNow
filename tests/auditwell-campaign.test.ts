import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { emailRenderer } from "./helpers/email-renderer";

test("Auditwell email links the demo form and video, gives the demo contact, and never promises an outcome", () => {
  const { renderAuditwellEmail, renderAuditwellText } = emailRenderer();
  const params = { senderName: "<Ayden>", intro: "Hello providers.", ctaLabel: "Watch", ctaUrl: "https://auditwell.co.uk/#contact" };
  for (const body of [renderAuditwellEmail(params), renderAuditwellText(params)]) {
    assert.ok(body.includes(params.ctaUrl));
    assert.match(body, /help prevent clawbacks/i);
    assert.match(body, /help win appeals/i);
    assert.match(body, /auditwell-promo\.mp4/);
    assert.match(body, /07542 473868/);
    assert.match(body, /RESEND_UNSUBSCRIBE_URL/);
    assert.match(body, /can't promise that a claim will be paid/);
  }
  assert.doesNotMatch(renderAuditwellEmail(params), /<Ayden>/);
  for (const file of ["auditwell-promo.mp4", "auditwell-video.jpg", "auditwell-hero.jpg", "icon-page.png", "icon-sign.png", "icon-clock.png", "icon-note.png"]) assert.ok(existsSync(new URL(`../public/auditwell/${file}`, import.meta.url)), file);
});

test("The /auditwell link used by the in-app notification goes to the demo form", async () => {
  const { default: config } = await import("../next.config.mjs");
  const redirects = await config.redirects!();
  assert.ok(redirects.some((r: { source: string; destination: string }) => r.source === "/auditwell" && r.destination === "https://auditwell.co.uk/#contact"));
});
