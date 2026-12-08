import test from "node:test";
import assert from "node:assert/strict";
import { emailRenderer } from "./helpers/email-renderer";

test("fill-your-rooms email shows every package with its real prices and cites its sources", () => {
  const { renderVisibilityEmail, renderVisibilityText } = emailRenderer();
  const params = { senderName: "Ayden", intro: "Hello providers.", ctaLabel: "Fill your rooms now", ctaUrl: "https://www.roomsnow.co.uk/provider/membership" };
  const html = renderVisibilityEmail(params);
  assert.match(html, /Fill your empty rooms faster/);
  for (const price of ["&pound;5", "&pound;10", "&pound;30", "&pound;19", "&pound;59", "&pound;149", "&pound;49", "&pound;20/month", "&pound;79/month"]) assert.ok(html.includes(price), price);
  assert.match(html, /spareroom\.co\.uk/);
  assert.match(html, /ofcom\.org\.uk/);
  assert.doesNotMatch(html, /Our own numbers/);
  const text = renderVisibilityText(params);
  assert.match(text, /- 30 days: £59/);
  assert.doesNotMatch(text, /&[a-z]+;|<[a-z]/);
});
