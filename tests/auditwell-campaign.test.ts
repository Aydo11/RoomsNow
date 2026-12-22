import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { emailRenderer } from "./helpers/email-renderer";

test("Auditwell email links the video, gives the demo contact, and never promises an outcome", () => {
  const { renderAuditwellEmail, renderAuditwellText } = emailRenderer();
  const params = { senderName: "<Ayden>", intro: "Hello providers.", ctaLabel: "Watch", ctaUrl: "https://www.roomsnow.co.uk/auditwell/auditwell-promo.mp4" };
  for (const body of [renderAuditwellEmail(params), renderAuditwellText(params)]) {
    assert.ok(body.includes(params.ctaUrl));
    assert.match(body, /help prevent clawbacks and win appeals/i);
    assert.match(body, /07542 473868/);
    assert.match(body, /RESEND_UNSUBSCRIBE_URL/);
    assert.match(body, /don't guarantee any Housing Benefit decision/);
  }
  assert.doesNotMatch(renderAuditwellEmail(params), /<Ayden>/);
  for (const file of ["auditwell-promo.mp4", "auditwell-video.jpg"]) assert.ok(existsSync(new URL(`../public/auditwell/${file}`, import.meta.url)), file);
});
