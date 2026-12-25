// Version 1.7.0: text search, closest matches, reasons, lot answers, other versions, plan names.
// Store reads are mocked. The write-ups below are short stand-ins, not the store's copy.
import assert from "node:assert/strict";
import { callTool, forLot, help, _setLive, _setPlans } from "../src/worker.js";
import { FAMILIES } from "../src/families.js";
const { default: PLANS } = await import("../src/plans.json", { with: { type: "json" } });
const writeUps = {
  "2718-sq-ft-outerbanks-beach-house": "<p>It is a reverse living plan. A bunk room sleeps four.</p>",
  "the-curtis": "<p>A separate door for the golf cart sits beside the garage.</p>",
  "2299-sq-ft-ellies-hideaway": "<p>The outdoor shower is beside a door into the primary bath.</p>",
  "penny-lane": "<p>The primary bedroom is on the main floor.</p>",
  "baileys-bay": "<p>Foundation: Slab | Optional Walkout Basement</p>",
};
const products = PLANS.map((p, i) => ({ handle: p.handle, body_html: writeUps[p.handle] || "", images: [{ src: `https://cdn.shopify.com/${p.handle}.jpg` }],
  variants: [{ id: i + 1, title: "PDF", option1: "PDF Files", price: String(p.priceFrom), available: true }] }));
const faq = ["Do I get a license to build?|One build per purchase.", "Can you change a plan?|Yes, quotes are free.", "Do plans include an engineer stamp?|No. A local engineer stamps them."]
  .map((x) => x.split("|")).map(([name, a]) => ({ "@type": "Question", name, acceptedAnswer: { text: a } }));
const store = async (url) => {
  const u = String(url);
  if (u.includes("products.json")) return Response.json({ products });
  if (u.includes("/pages/faq")) return new Response(`<script type="application/ld+json">${JSON.stringify({ "@type": "FAQPage", mainEntity: faq })}</script>`);
  if (u.includes("study-map")) return Response.json({ price: 75, plans: [] });
  throw new Error("no specs view in this test");
};
const warn = console.warn; console.warn = () => {};
_setPlans(PLANS); _setLive(null);
const raw = (name, args) => callTool(name, args, store);
const ask = async (name, args) => JSON.parse((await raw(name, args)).content[0].text);
const names = (r) => r.plans.map((p) => p.name);
const by = Object.fromEntries(PLANS.map((p) => [p.name, p]));

// 1. Text: spelling of the same thing never changes the answer.
const REVERSE = ["Casa Azul", "Haddie's Hideaway", "Haddie's Hideaway 2700R", "Haddie's Hideaway 2700R FLG", "Haddie's Hideaway 3000", "Outer Banks Beach House"];
for (const t of ["reverse living", "reverse-living", "Reverse  Living house", "upside down house", "inverted floor plan"]) assert.deepEqual(names(await ask("search_plans", { text: t })), REVERSE, t);
assert.ok(REVERSE.every((x) => by[x].features.includes("reverse living")), "the store's collection decides, not a mention in the copy");
assert.deepEqual(names(await ask("search_plans", { feature: "reverse living" })).sort(), [...REVERSE].sort());
assert.equal((await ask("search_plans", { text: "narrow lot beach house on stilts", limit: 25 })).count, PLANS.filter((p) => p.features.includes("narrow lot") && p.features.includes("beach") && p.elevated).length);
for (const t of ["screened porch", "porch, screened", "scrrened porches"]) assert.deepEqual(names(await ask("search_plans", { text: t, limit: 25 })).sort(), names(await ask("search_plans", { text: "screened-porch", limit: 25 })).sort(), t);
for (const [t, flag] of [["house on stilts", "elevated"], ["pilings", "elevated"], ["mother-in-law suite", "inLawSuite"], ["mother in law suite", "inLawSuite"], ["ADU", "garageADU"], ["elavator", "elevator"], ["elevater", "elevator"], ["360 tour", "virtualTour"], ["drive under garage", "driveUnder"]]) {
  const r = await ask("search_plans", { text: t, limit: 25 });
  assert.equal(r.count, PLANS.filter((p) => p[flag]).length, t);
  assert.equal(r.readTextAs.filters[flag], true, t);
}
assert.equal((await ask("search_plans", { text: "no elevator", limit: 25 })).count, PLANS.filter((p) => !p.elevator).length);
assert.equal((await ask("search_plans", { text: "elevator", elevator: false })).readTextAs, undefined, "an explicit filter wins over the text");
assert.deepEqual(names(await ask("search_plans", { text: "carriage house", limit: 25 })).sort(), PLANS.filter((p) => p.features.includes("carriage house")).map((p) => p.name).sort());
assert.deepEqual(names(await ask("search_plans", { text: "golf cart garage" })), ["Ellie's Hideaway", "The Curtis"]);
assert.deepEqual(names(await ask("search_plans", { text: "bunkroom" })).sort(), ["Outer Banks Beach House", "The Upland II"]);
assert.deepEqual(names(await ask("search_plans", { text: "walk-out basement" })), ["Baileys Bay"]);
assert.ok((await ask("search_plans", { text: "outdoor shower" })).plans[0].why.includes('The write-up says: "The outdoor shower'));
assert.ok(names(await ask("search_plans", { text: "master on main", maxSqFt: 2000 })).includes("Penny Lane"));
assert.ok(names(await ask("search_plans", { text: "three car garage", limit: 25 })).every((x) => /3/.test(by[x].garage)));
for (const w of ["master", "three", "basement", "cabin", "stone", "garden", "theater", "library", "courtyard"]) assert.equal((await ask("search_plans", { text: w })).readTextAs?.spelling, undefined, `${w} is a real word`);
// Plan names through text.
assert.deepEqual(names(await ask("search_plans", { text: "Lambert’s Cottage" })), ["The Heron"]);
assert.deepEqual(names(await ask("search_plans", { text: "the wave" })), ["The Wave", "The Wave II"]);

// 2. No dead ends: every empty answer names near plans, and each says what it misses, correctly.
const none = await ask("search_plans", { elevated: true, elevator: true, maxSqFt: 1000 });
assert.equal(none.count, 0); assert.equal(none.closest.length, 3);
assert.ok(none.closest.every((p) => by[p.name].elevator && by[p.name].elevated), "physical requirements are kept");
assert.deepEqual(none.closest[0].missesOn, ["1,430 heated sq ft, 430 over your limit"]);
assert.equal(none.whatToLoosen[0].requirement, "1,000 heated sq ft or less");
const width = await ask("search_plans", { garageADU: true, minBedrooms: 2, maxWidthFt: 35 });
assert.equal(width.closest[0].name, "The Perry Garage ADU"); assert.deepEqual(width.closest[0].missesOn, ["36 ft 7 in wide, 1 ft 7 in over your limit"]);
const both = await ask("search_plans", { elevator: true, garageADU: true });
assert.ok(both.closest.every((p) => p.missesOn.some((m) => /elevator|garage apartment/.test(m))), "a missing physical feature is always named");
assert.match(both.note, /lacks at least one/);
const wine = await ask("search_plans", { text: "wine cellar", minBedrooms: 4 });
assert.ok(wine.closest.length && wine.closest.every((p) => /doesn't mention wine cellar/.test(p.missesOn.join())));
const odd = await ask("search_plans", { text: "helipad" });
assert.equal(odd.closest.length, 0); assert.match(odd.note, /No plan's listing mentions helipad/);
assert.equal((await ask("search_plans", { elevator: true })).closest, undefined, "only when nothing matches");

// 3. Why lines use the record's own numbers and nothing else.
for (const args of [{ elevator: true, maxWidthFt: 40, minBedrooms: 3, maxPrice: 1700, limit: 25 }, { feature: "Low Country", limit: 25 }, { minBathrooms: 3, stories: 2, maxDepthFt: 60, limit: 25 }, { limit: 25 }]) {
  for (const p of (await ask("search_plans", args)).plans) {
    const rec = by[p.name]; assert.ok(p.why, p.name);
    const inches = (x) => { let f = Math.floor(x), i = Math.round((x - f) * 12); if (i === 12) { f++; i = 0; } return [f, i]; };
    const allowed = new Set([rec.bedrooms, rec.optionalBedrooms, rec.bathrooms, rec.stories, rec.heatedSqFt, rec.priceFrom, ...inches(rec.widthFt), ...inches(rec.depthFt)].map(Number));
    for (const x of p.why.replace(/,(?=\d{3})/g, "").match(/\d+(?:\.\d+)?/g) || []) assert.ok(allowed.has(Number(x)), `${p.name}: ${x} in "${p.why}"`);
  }
}
const three = await ask("search_plans", { minBedrooms: 3, limit: 25 });
assert.equal(by[three.plans[0].name].bedrooms, 3, "plans with exactly the bedrooms asked for come first");

// 4. Lots: assumed setbacks are named, near misses are separate and right, the store page opens on the same lot.
const lot = await ask("plans_for_lot", { lotWidthFt: 50, lotDepthFt: 100, sideSetbackFt: 7 });
assert.deepEqual(lot.setbacksUsed, { sideFt: 7, frontFt: 20, rearFt: 15, assumed: ["front", "rear"] });
assert.ok(lot.plans.every((p) => by[p.name].widthFt <= 36 && by[p.name].depthFt <= 65));
assert.ok(lot.nearMisses.length && lot.nearMisses.every((p) => { const r = by[p.name]; return (r.widthFt > 36 || r.depthFt > 65) && r.widthFt <= 38 && r.depthFt <= 67; }));
const page = new URL(lot.lotFitPage); assert.equal(page.pathname, "/pages/lot-fit");
assert.deepEqual(["w", "d", "f", "r", "s"].map((k) => page.searchParams.get(k)), ["50", "100", "20", "15", "7"]);
assert.match(lot.note, /front and rear setbacks are assumed/);
const wide = await ask("plans_for_lot", { lotWidthFt: 40 });
assert.ok(wide.matches > 0 && /depth not checked/.test(wide.buildableArea)); assert.deepEqual(wide.setbacksUsed.assumed, ["side"]);
assert.ok((await ask("plans_for_lot", { lotWidthFt: 30, lotDepthFt: 60 })).closest.length, "no dead end on a small lot");
assert.equal((await raw("plans_for_lot", {})).isError, true); assert.equal((await raw("plans_for_lot", { lotWidthFt: 1, lotDepthFt: 1 })).isError, true);
assert.ok(forLot({ lotWidthFt: 200, lotDepthFt: 300 }).matches === PLANS.length);

// 5. Names, other versions, change link.
for (const [q, name] of [["The Herron", "The Heron"], ["macy 2", "The Macy II"], ["Ellie’s Hideaway", "Ellie's Hideaway"], ["Winthrop 35 Enclosed", "Winthrop 35 Enclosed"], ["the quinn pilings house plan", "The Quinn Pilings"], ["Grace Bay Cottage", "Cloudy Bay"]]) assert.equal((await ask("get_plan", { plan: q })).name, name, q);
assert.equal((await ask("get_plan", { name: "Cloudy Moon" })).name, "Cloudy Moon", "some assistants send `name`");
for (const q of ["Winthrop 36", "Macy IV"]) { const r = await raw("get_plan", { plan: q }); assert.equal(r.isError, true, q); assert.match(r.content[0].text, /Close names: /); }
assert.equal((await raw("get_plan", { plan: "github" })).isError, true); assert.equal((await raw("get_plan", {})).isError, true);
const w = await ask("get_plan", { plan: "Winthrop" });
assert.equal(w.otherVersions.length, 4); assert.ok(w.otherVersions.find((v) => v.name === "Winthrop Studio").differs.startsWith("576 heated sq ft, studio"));
assert.equal((await ask("get_plan", { plan: "The Heron" })).otherVersions, undefined);
assert.ok(FAMILIES.flat().every((h) => PLANS.some((p) => p.handle === h)) && new Set(FAMILIES.flat()).size === FAMILIES.flat().length);
const form = new URL(w.requestChanges).searchParams;
assert.equal(form.get("plan"), "Winthrop"); assert.equal(form.get("plan_url"), by.Winthrop.url); assert.equal(form.get("utm_source"), "mcp");

// 6. FAQ: the entry that answers the question comes first.
const q = await ask("buying_help", { topic: "faq", question: "Do I need an engineer to stamp these?" });
assert.match(q.questions[0].question, /engineer/); assert.equal(help("faq", "license", { faq: [{ question: "Do I get a license?", answer: "One build." }] }).questions.length, 1);
console.warn = warn; _setLive(null);
console.log("1.7.0 TESTS PASSED");
