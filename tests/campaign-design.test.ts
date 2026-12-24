import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { emailRenderer } from "./helpers/email-renderer";

const t = emailRenderer();
const url = "https://www.roomsnow.co.uk/x?a=1&b=2";
const fixed = { senderName: "<Ayden>", intro: "Hello <b>providers</b>.", ctaLabel: "Go <now>", ctaUrl: url };
const typed = { senderName: "<Ayden>", heading: "Big <news> \u2014 rooms wanted", bodyText: "Hello <b>providers</b>.", ctaLabel: "Go <now>", ctaUrl: url };
const campaigns: Record<string, string> = {
  news: t.renderProviderMailshotEmail({ kind: "NEWS", ...typed }),
  promo: t.renderProviderMailshotEmail({ kind: "PROMO", promoCode: "SPRING20", promoBlurb: "20% off", ...typed }),
  custom: t.renderProviderMailshotEmail({ kind: "CUSTOM", ...typed }),
  websites: t.renderProWebsitesEmail(fixed),
  fileAudit: t.renderFileAuditEmail(fixed),
  visibility: t.renderVisibilityEmail(fixed),
  invite: t.renderPreLaunchInviteEmail({ senderName: "<Ayden>", ctaUrl: url }),
  seekers: t.renderSeekerAboutEmail({ mode: "broadcast", appUrl: "https://www.roomsnow.co.uk", senderName: "<Ayden>" }),
};
const route = readFileSync(new URL("../src/app/email-art/[name]/route.tsx", import.meta.url), "utf8");

for (const [name, html] of Object.entries(campaigns)) {
  test(`${name} campaign has the animated look, working pictures, and stays under Gmail's cut-off`, () => {
    const gifs = [...html.matchAll(/roomsnow\.co\.uk\/email\/([\w-]+)\.gif/g)].map((m) => m[1]);
    assert.ok(gifs.length >= 1);
    for (const gif of gifs) {
      assert.ok(html.includes(`<source media="(prefers-reduced-motion: reduce)" srcset="https://www.roomsnow.co.uk/email/${gif}.jpg"`), gif);
      for (const ext of ["gif", "jpg"]) assert.ok(existsSync(new URL(`../public/email/${gif}.${ext}`, import.meta.url)), `${gif}.${ext}`);
    }
    for (const [, icon] of html.matchAll(/email-art\/icon-([\w-]+)\.png/g)) assert.match(route, new RegExp(`^  ${icon}: \\[`, "m"));
    assert.doesNotMatch(html, /Georgia|<Ayden>|<news>|<b>providers|Go <now>|undefined/);
    assert.doesNotMatch(html, /padding:\s*</);
    assert.match(html, /RESEND_UNSUBSCRIBE_URL/);
    assert.ok(Buffer.byteLength(html) < 100_000, `${Buffer.byteLength(html)} bytes`);
  });
}

test("a typed subject becomes a two-line headline, or stays whole when it has no break", () => {
  assert.match(campaigns.news, />Big &lt;news&gt;<br \/><span style="color:#8FC7F5;">Rooms wanted<\/span>/);
  const whole = t.renderProviderMailshotEmail({ kind: "CUSTOM", ...typed, heading: "Half-price rooms at 10:30 today" });
  assert.match(whole, />Half-price rooms at 10:30 today<\/h1>/);
});
