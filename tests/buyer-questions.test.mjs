// Runs tests/buyer_questions.json against the tools with the store mocked. Pass mark: 38 of 40, no empty answer,
// nothing on a question's mustNotSay list. Set LIVE_FETCH to a module exporting `fetcher` to use other store data.
import assert from "node:assert/strict";
import { callTool, _setLive, _setPlans } from "../src/worker.js";
const { default: SET } = await import("./buyer_questions.json", { with: { type: "json" } });
const { default: PLANS } = await import("../src/plans.json", { with: { type: "json" } });
// Stand-in write-ups: one short line each, only for facts the short listing doesn't carry.
const notes = { "the-curtis": "A golf cart bay.", "the-wren": "A screened porch. The primary suite is on the main floor." };
const products = PLANS.map((p, i) => ({ handle: p.handle, body_html: notes[p.handle] ? `<p>${notes[p.handle]}</p>` : "", images: [{ src: `https://cdn.shopify.com/${p.handle}.jpg` }],
  variants: [{ id: i + 1, title: "PDF", option1: "PDF Files", price: String(p.priceFrom), available: true }] }));
const faq = [["Do I need an engineer?", "Plans don't include an engineer's stamp; a local engineer adds one where it is required."], ["Do I get a license to build?", "One build per purchase."]].map(([name, a]) => ({ "@type": "Question", name, acceptedAnswer: { text: a } }));
const mocked = async (url) => {
  const u = String(url);
  if (u.includes("products.json")) return Response.json({ products });
  if (u.includes("/pages/faq")) return new Response(`<script type="application/ld+json">${JSON.stringify({ "@type": "FAQPage", mainEntity: faq })}</script>`);
  if (u.includes("study-map")) return Response.json({ price: 75, plans: [] });
  throw new Error("not mocked");
};
const fetcher = process.env.LIVE_FETCH ? (await import(process.env.LIVE_FETCH)).fetcher : mocked;
const warn = console.warn; console.warn = () => {};
_setPlans(PLANS); _setLive(null);
const failed = [];
for (const q of SET.questions) {
  const args = "limit" in q.args || !["search_plans", "plans_for_lot"].includes(q.tool) ? q.args : { ...q.args, limit: 25 };
  const res = await callTool(q.tool, args, fetcher);
  const raw = res.content[0].text, o = res.structuredContent || {}, r = q.right;
  const names = (list) => (list || []).map((p) => p.name);
  try {
    assert.ok(raw.length > 40, "empty answer");
    for (const bad of q.mustNotSay || []) assert.ok(!raw.toLowerCase().includes(bad.toLowerCase()), `says "${bad}"`);
    if (r.error) { assert.equal(res.isError, true); assert.ok(raw.includes(r.error), raw); continue; }
    assert.ok(!res.isError, raw);
    if (r.exactly) assert.deepEqual(names(o.plans).sort(), [...r.exactly].sort());
    for (const x of r.includes || []) assert.ok(names(o.plans).includes(x), `missing ${x}: ${names(o.plans)}`);
    for (const x of r.excludes || []) assert.ok(!names(o.plans).includes(x), `wrongly has ${x}`);
    if (r.assumed) assert.deepEqual(o.setbacksUsed.assumed, r.assumed);
    for (const x of r.near || []) assert.ok(names(o.nearMisses).includes(x), `near misses lack ${x}: ${names(o.nearMisses)}`);
    if (r.none) { assert.equal(o.count, 0); assert.ok(o.note); }
    if (r.closestFirst) { assert.equal(o.closest[0].name, r.closestFirst); assert.ok(o.closest[0].missesOn.join("; ").includes(r.closestSays), o.closest[0].missesOn.join("; ")); }
    if (r.noteSays) assert.ok(o.note.includes(r.noteSays), o.note);
    if (r.plan) assert.equal(o.name, r.plan);
    if (r.versions) assert.deepEqual(names(o.otherVersions).sort(), [...r.versions].sort());
    for (const x of r.differ || []) assert.ok(o.differences.some((d) => d.item === x), `no difference shown for ${x}`);
    if (r.request) { const link = new URL(o.requestLink); assert.equal(link.pathname, "/pages/modification-request"); for (const x of r.request) assert.ok(link.searchParams.get("details").includes(x), link.searchParams.get("details")); assert.match(o.whatHappensNext.join(" "), /Nothing is sent until/); }
    if (r.already) assert.ok(o.alreadyDrawn?.length);
    if (r.alreadyPlan) assert.equal(o.alreadyDrawn[0].plan, r.alreadyPlan);
    for (const x of r.says || []) assert.ok(raw.includes(x), `doesn't say "${x}"`);
    if (r.firstQuestion && !process.env.LIVE_FETCH) assert.ok(o.questions[0].question.toLowerCase().includes(r.firstQuestion));
  } catch (error) { failed.push(`#${q.id} ${q.buyerAsks}\n    ${error.message.split("\n").slice(0, 14).join(" ")}`); }
}
console.warn = warn; _setLive(null);
const passed = SET.questions.length - failed.length;
if (failed.length) console.log(failed.join("\n"));
assert.ok(passed >= SET.passMark, `${passed} of ${SET.questions.length} buyer questions right`);
console.log(`BUYER QUESTIONS PASSED (${passed} of ${SET.questions.length})`);
