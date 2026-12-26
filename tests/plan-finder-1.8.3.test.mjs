// Version 1.8.3: plans_for_lot takes a town and district and applies the town's published zoning numbers
// (src/town-rules.json), returning the values used with their source link and the date they were read.
// Version 1.8.4: the rules were read again in each town's own published code and every source link opens that code.
// A town with more than one district on file needs the district; without it nothing is applied and the districts are listed.
// Version 1.8.5: 25 towns; the state must match; a plan at exactly the buildable width fits; the lot fit link carries the
// raised-foundation filter; analytics never get the town text as typed; ifTheBuildableAreaChanges shows what a foot changes.
// Version 1.8.7: cornerLot and streetSideSetbackFt; a near miss carries the height note; free-text lot search allows the same half inch.
// Version 1.8.8: fixed flood heights, foundation rules, the flood-area height limit, how current each code text is, county wording,
// side garages, coverage on this lot, plans with nothing to check first, and optional baths.
// Version 1.8.9: setbacks by the size of the house, the Wrightsville Beach R-2 width step, and ty= in the lot fit link.
import assert from "node:assert/strict";
import worker, { callTool, handle, forLot, usagePoint, matchSitePlans, _setLive, _setPlans } from "../src/worker.js";
import { SCHEMAS } from "../src/schemas.js";
import { findTownRule, townNames, stateOf, stateInTown, regionLabel, heightNote, coverLimitSqFt, coverageNote, setbackNote } from "../src/towns.js";
const TOL = 1 / 24;
const { default: PLANS } = await import("../src/plans.json", { with: { type: "json" } });
const { default: RULES } = await import("../src/town-rules.json", { with: { type: "json" } });
const offline = async () => { throw new Error("offline"); };
const warn = console.warn; console.warn = () => {};
_setPlans(PLANS); _setLive(null);
const raw = (args) => callTool("plans_for_lot", args, offline);
const lot = async (args) => { const r = await raw(args); assert.ok(!r.isError, r.content[0].text); return r.structuredContent; };
function check(schema, value, path) {
  const type = Array.isArray(value) ? "array" : value === null ? "null" : typeof value;
  assert.equal(type, schema.type, `${path} is ${type}`);
  if (type === "array") value.forEach((x, i) => check(schema.items, x, `${path}[${i}]`));
  if (type === "object") {
    for (const k of schema.required || []) assert.ok(Object.hasOwn(value, k), `${path}.${k} is missing`);
    for (const [k, v] of Object.entries(value)) { const s = schema.properties?.[k]; if (s) check(s, v, `${path}.${k}`); }
  }
}
const ridge = (s) => { const m = String(s ?? "").match(/(\d+(?:\.\d+)?)'\s*(?:(\d+(?:\.\d+)?)")?/); return m ? Number(m[1]) + (m[2] ? Number(m[2]) / 12 : 0) : undefined; };
// A separate count of the plans that fit, straight from the plan specs.
const fits = (bw, bd) => PLANS.filter((p) => p.widthFt <= bw + TOL && (bd === undefined || p.depthFt <= bd + TOL)).length;

// The same count with the setbacks each house needs for its size, written out from the code sections (Kitty Hawk Sec. 42-247 to 42-249,
// Holden Beach Sec. 157.060(D), Kill Devil Hills Sec. 153.121), not read from the rules file.
const ownSet = (id, p, s) => {
  const g = p.totalSqFt || p.heatedSqFt, h = p.heatedSqFt;
  if (id.startsWith("kitty-hawk-nc.")) return { ...s, side: h > 6000 ? 25 : h > 5000 ? 20 : h > 4000 ? 17.5 : h > 3500 ? 15 : h > 3000 ? 12.5 : 10 };
  if (id === "holden-beach-nc.r-1") return g >= 5000 ? { front: 35, side: 10, rear: 30, pct: 20 } : g >= 4000 ? { front: 30, side: 7, rear: 25, pct: 25 } : s;
  if (id === "kill-devil-hills-nc.rl") return g > 6000 ? { ...s, side: s.side + 2 } : s;
  return s;
};
const ownFits = (id, W, D, s) => PLANS.filter((p) => { const x = ownSet(id, p, s); return p.widthFt <= W - 2 * x.side + TOL && p.depthFt <= D - x.front - x.rear + TOL; }).length;

// The data file: every entry names its source and the date it was read.
assert.equal(townNames().length, 27); assert.equal(RULES.towns.length, 79);
for (const t of RULES.towns) {
  assert.match(t.source_url, /^https:\/\//, t.id); assert.match(t.read_date, /^\d{4}-\d{2}-\d{2}$/, t.id);
  for (const k of ["front_ft", "side_ft", "rear_ft", "max_height_ft"]) assert.ok(t.main_house[k] === null || typeof t.main_house[k] === "number", `${t.id} ${k}`);
}
assert.ok(!/\u2014/.test(JSON.stringify(RULES)), "no em dashes in the rules");
assert.equal(RULES.version, "2026-12-26.2");
for (const t of RULES.towns) {
  assert.match(t.source_url, /^https:\/\/(library\.municode\.com|codelibrary\.amlegal\.com|kurebeach\.municipalcodeonline\.com|currituckcountync\.gov)\//, `${t.id} links to the town's code`);
  assert.equal(t.check.status, "read_in_official_code", t.id); assert.equal(t.check.checked_date, "2026-12-25", t.id);
  assert.ok(t.source_label && Array.isArray(t.unverified) && t.check.verified.includes("main_house.front_ft"), t.id);
  // Anything not found again in the official text is kept out of the fields the tool reads.
  for (const u of t.unverified) assert.ok(!JSON.stringify([t.main_house, t.accessory, t.flood, t.notes]).includes(u.what.slice(0, 40)), `${t.id} unverified text is not in a live field`);
}
const fb = (id) => RULES.towns.find((t) => t.id === id).flood.freeboard_ft;
assert.deepEqual([fb("oak-island-nc.r-7"), fb("carolina-beach-nc.r-1"), fb("surf-city-nc.r-5"), fb("folly-beach-sc.rsf"), fb("isle-of-palms-sc.sr-1"), fb("holden-beach-nc.r-1"), fb("ocean-isle-beach-nc.r-1"), fb("topsail-beach-nc.r-1"), fb("wrightsville-beach-nc.r-1"), fb("sullivans-island-sc.rs")], [1, 2, 2, 4, 1, 2, 3, 3, 2, 1]);
assert.deepEqual(["kure-beach-nc.ra-1", "edisto-beach-sc.r-1", "pawleys-island-sc.r-1", "currituck-county-nc.sfo"].map(fb), [1, 3, 3, 2]);   // found on Dec 25 in rules 2026-12-25.7
for (const t of RULES.towns) assert.ok(t.code_text_through === null ? t.town === "Kure Beach" : /^\d{4}-\d{2}-\d{2}$/.test(t.code_text_through.date) && t.code_text_through.date <= t.read_date, `${t.id} says how current its code text is`);

// The tool definition.
const tools = (await handle({ jsonrpc: "2.0", id: 1, method: "tools/list" })).result.tools;
assert.equal(tools.length, 8);
const def = tools.find((t) => t.name === "plans_for_lot");
assert.ok(def.inputSchema.properties.town && def.inputSchema.properties.district && def.inputSchema.additionalProperties === false);
assert.deepEqual(def.inputSchema.required, ["lotWidthFt"]);
assert.match(def.description, /townRules/); assert.ok(!/\u2014/.test(def.description));

// No town: the answer is what it was in 1.8.2.
const plain = await lot({ lotWidthFt: 60, lotDepthFt: 125 });
assert.deepEqual(plain.setbacksUsed, { sideFt: 5, frontFt: 20, rearFt: 15, assumed: ["side", "front", "rear"] });
assert.ok(!("townRules" in plain) && !/[?&]tn=/.test(plain.lotFitPage) && plain.plans.every((p) => !("heightNote" in p)));
assert.equal(plain.matches, fits(50, 90));

// Oak Island with no district: four districts are on file, so nothing is applied and they are listed.
const ask = await lot({ lotWidthFt: 60, lotDepthFt: 125, town: "Oak Island, NC", limit: 25 });
assert.deepEqual(ask.setbacksUsed, plain.setbacksUsed); assert.equal(ask.matches, plain.matches);
assert.equal(ask.townRules.found, true); assert.equal(ask.townRules.needsDistrict, true); assert.equal(ask.townRules.town, "Oak Island, NC");
assert.deepEqual(ask.townRules.districts.map((d) => d.district), ["R-7", "R-9", "R-6", "R-20"]);
assert.deepEqual(ask.townRules.districts[3], { district: "R-20", districtName: "Single-family, large lot", frontFt: 30, sideFt: 10, rearFt: 15, maxHeightFt: 35, sourceUrl: "https://library.municode.com/nc/oak_island/codes/code_of_ordinances?nodeId=PTIICOOR_APXAUNDEOR_ART8ZODIDEST_S8.1DIRETA" });
assert.ok(!("setbacks" in ask.townRules) && !("district" in ask.townRules) && ask.plans.every((p) => !("heightNote" in p)));
assert.match(ask.note, /Oak Island has 4 districts on file \(R-7, R-9, R-6, R-20\) with different setbacks, so no town setbacks were applied\. Ask the buyer which district/);
assert.match(ask.townRules.note, /call again with district/); assert.match(ask.lotFitPage, /[?&]tn=oak-island-nc(&|$)/);
check(SCHEMAS.plans_for_lot, ask, "plans_for_lot");
// Oak Island R-7: the town's numbers fill all three setbacks.
const oak = await lot({ lotWidthFt: 60, lotDepthFt: 125, town: "Oak Island, NC", district: "R-7", limit: 25 });
assert.deepEqual(oak.setbacksUsed, { sideFt: 8, frontFt: 25, rearFt: 20, assumed: [], fromTown: ["side", "front", "rear"] });
assert.equal(oak.matches, fits(44, 80));
const tr = oak.townRules;
assert.equal(tr.found, true); assert.equal(tr.town, "Oak Island, NC"); assert.equal(tr.district, "R-7"); assert.ok(!("needsDistrict" in tr) && !("districtAssumed" in tr));
assert.deepEqual(tr.otherDistricts, ["R-9", "R-6", "R-20"]);
assert.deepEqual(tr.setbacks, { frontFt: 25, sideFt: 8, rearFt: 20, cornerSideFt: 10 });
assert.equal(tr.maxHeightFt, 35); assert.equal(tr.maxHeightVeZoneFt, 41); assert.match(tr.heightMeasuredFrom, /four corners/); assert.equal(tr.heightBasis, "ground");
assert.equal(tr.maxCoveragePct, 45); assert.equal(tr.freeboardFt, 1); assert.match(tr.floodNotes, /V-zone certification/);
assert.equal(tr.sourceUrl, "https://library.municode.com/nc/oak_island/codes/code_of_ordinances?nodeId=PTIICOOR_APXAUNDEOR_ART8ZODIDEST_S8.1DIRETA"); assert.equal(tr.sourceLabel, "Oak Island code, Sec. 8.1"); assert.match(tr.readFrom, /Municode/); assert.equal(tr.readDate, "2026-12-25");
assert.ok(!/zoneomics/i.test(JSON.stringify(tr)), "no third-party copy in the answer");
assert.match(tr.confirm, /not a zoning decision/i); assert.match(oak.note, /confirm with the town/); assert.ok(!/districts on file/.test(oak.note));
assert.match(oak.lotFitPage, /[?&]tn=oak-island-nc\.r-7/); assert.match(oak.lotFitPage, /[?&]s=8/);
check(SCHEMAS.plans_for_lot, oak, "plans_for_lot");
// Height: a note on every listed plan over 35 ft as drawn, and on no other.
for (const p of oak.plans) {
  const spec = PLANS.find((x) => x.name === p.name), over = ridge(spec.maxRidgeHeight) > 35;
  assert.equal("heightNote" in p, over, `${p.name} ${spec.maxRidgeHeight}`);
  if (over) assert.match(p.heightNote, /over Oak Island's 35 ft limit for R-7 \(41 ft in a VE flood zone\)/);
}
assert.ok(oak.plans.every((p) => !p.heightNote && !p.coverageNote), "1.8.8: plans with nothing to check fill the short list first");
assert.ok(!/\b(?:passes|will pass|complies|compliant|approved|meets the code)\b/i.test(JSON.stringify(oak)), "never says a plan passes");

// The buyer's own numbers win over the town's.
const own = await lot({ lotWidthFt: 60, lotDepthFt: 125, town: "oak island", district: "R-7", sideSetbackFt: 10 });
assert.deepEqual(own.setbacksUsed, { sideFt: 10, frontFt: 25, rearFt: 20, assumed: [], fromTown: ["front", "rear"] });
assert.ok(!own.townRules.needsDistrict && !/districts on file/.test(own.note));
// A named district, written loosely.
const r20 = await lot({ lotWidthFt: 120, lotDepthFt: 200, town: "Town of Oak Island", district: "r20" });
assert.deepEqual([r20.setbacksUsed.frontFt, r20.setbacksUsed.sideFt, r20.setbacksUsed.rearFt], [30, 10, 15]); assert.equal(r20.townRules.district, "R-20");
// A district that is not on file: nothing is applied and the answer says so. The same for a one-district town.
const odd = await lot({ lotWidthFt: 60, lotDepthFt: 125, town: "Oak Island", district: "CB" });
assert.deepEqual(odd.setbacksUsed, plain.setbacksUsed); assert.equal(odd.townRules.needsDistrict, true); assert.equal(odd.townRules.districtNotOnFile, "CB");
assert.match(odd.note, /Oak Island is on file, but not the CB district, so no town setbacks were applied; districts on file: R-7, R-9, R-6, R-20\./);
const odd2 = await lot({ lotWidthFt: 70, lotDepthFt: 150, town: "Folly Beach", district: "RTF" });
assert.deepEqual(odd2.setbacksUsed, { sideFt: 5, frontFt: 20, rearFt: 15, assumed: ["side", "front", "rear"] }); assert.equal(odd2.townRules.districtNotOnFile, "RTF");

// Folly Beach: the side setback is worked out from the lot width, and height is not compared.
const f70 = await lot({ lotWidthFt: 70, lotDepthFt: 150, town: "Folly Beach SC", district: "RSF", limit: 25 });
assert.deepEqual(f70.setbacksUsed, { sideFt: 10, frontFt: 10, rearFt: 10, assumed: [], fromTown: ["side", "front", "rear"] });
assert.equal((await lot({ lotWidthFt: 50, lotDepthFt: 150, town: "Folly Beach", district: "rsf" })).setbacksUsed.sideFt, 7.2);
assert.equal((await lot({ lotWidthFt: 30, lotDepthFt: 150, town: "Folly Beach", district: "RSF" })).setbacksUsed.sideFt, 5);
assert.match(f70.townRules.sideRule, /14\.3% of the lot width/); assert.equal(f70.townRules.heightBasis, "above_ground"); assert.equal(f70.townRules.freeboardFt, 4); assert.equal(f70.townRules.setbacks.cornerSideFt, 5); assert.match(f70.townRules.floodNotes, /^AO zones: 4 ft above the depth number/);
assert.ok(f70.plans.every((p) => !("heightNote" in p)), "no height note where the town measures from above the ground");
assert.ok(!f70.townRules.needsDistrict && f70.townRules.district === "RSF");
// 1.8.5: a town with one district on file still needs the district, because the town can have others that are not on file.
for (const [tn, dn] of [["Folly Beach", "RSF"], ["Indian Beach", "R-15"], ["Kill Devil Hills", "RL"], ["Southern Shores", "RS-1"]]) {
  const one = await lot({ lotWidthFt: 70, lotDepthFt: 150, town: tn });
  assert.deepEqual(one.setbacksUsed, { sideFt: 5, frontFt: 20, rearFt: 15, assumed: ["side", "front", "rear"] }, tn); assert.equal(one.townRules.needsDistrict, true); assert.deepEqual(one.townRules.districts.map((d) => d.district), [dn]);
  assert.match(one.note, new RegExp(`Only the ${dn} district is on file for ${tn}, and the town may have others, so no town setbacks were applied`)); assert.match(one.townRules.note, /may have other districts/);
  assert.ok(new RegExp(`[?&]tn=${tn.toLowerCase().replace(/ /g, "-")}-[a-z]{2}(&|$)`).test(one.lotFitPage), one.lotFitPage); check(SCHEMAS.plans_for_lot, one, "plans_for_lot");
}

// Sullivan's Island has no single side number, Topsail Beach R-2 no rear number: those stay assumed.
const si = await lot({ lotWidthFt: 110, lotDepthFt: 200, town: "Sullivans Island", district: "RS" });
assert.deepEqual(si.setbacksUsed, { sideFt: 20, frontFt: 25, rearFt: 25, assumed: [], fromTown: ["side", "front", "rear"] }); assert.equal(si.townRules.sideIsHalfOfCombined, true); assert.match(si.note, /combined total for the two side setbacks; this check split it evenly, 20 ft each side/); assert.match(si.townRules.sideRule, /together at least 40 ft/);
const ts = await lot({ lotWidthFt: 50, lotDepthFt: 150, town: "Topsail Beach", district: "R-2" });
assert.deepEqual(ts.setbacksUsed, { sideFt: 5, frontFt: 7.5, rearFt: 33, assumed: [], fromTown: ["side", "front", "rear"] }); assert.match(ts.townRules.rearRule, /one third of the lot depth, no more than 33 ft/);
assert.equal((await lot({ lotWidthFt: 50, lotDepthFt: 90, town: "Topsail Beach", district: "R-2" })).setbacksUsed.rearFt, 30);
// Width only.
const wide = await lot({ lotWidthFt: 50, town: "Surf City, NC", district: "R-5" });
assert.deepEqual(wide.setbacksUsed, { sideFt: 7.5, assumed: [], fromTown: ["side"] }); assert.equal(wide.matches, fits(35)); assert.equal(wide.townRules.maxHeightFt, 48); assert.equal(wide.townRules.freeboardFt, 2);

// A town that is not on file changes nothing but says so.
const none = await lot({ lotWidthFt: 60, lotDepthFt: 125, town: "Asheville" });
assert.deepEqual(none.setbacksUsed, plain.setbacksUsed); assert.equal(none.matches, plain.matches);
assert.equal(none.townRules.found, false); assert.equal(none.townRules.townsOnFile.length, 27); assert.match(none.note, /No rules are on file for Asheville/);
assert.ok(!/[?&]tn=/.test(none.lotFitPage)); check(SCHEMAS.plans_for_lot, none, "plans_for_lot");
assert.equal(findTownRule("", "R-7"), null);

// Every town and district answers, fits the schema and matches a separate count.
for (const t of RULES.towns) {
  const W = t.main_house.applies_lot_width?.under_ft ? 70 : 80, D = 160, r = await lot({ lotWidthFt: W, lotDepthFt: D, town: `${t.town}, ${t.state}`, district: t.district, limit: 25 });
  check(SCHEMAS.plans_for_lot, r, t.id);
  const m = t.main_house, rule = m.side_rule, up = (x) => Math.ceil(x * 10 - 1e-9) / 10, g = m.side_grow_rule, tot = m.side_total_rule;
  const side = g ? up(Math.min(g.max_ft, g.base_ft + Math.max(0, W - g.over_width_ft) * g.per_ft)) : m.side_ft ?? (rule ? up(Math.max(rule.min_ft, Math.min(rule.max_ft ?? Infinity, W * rule.pct_of_lot_width / 100))) : tot ? up(Math.max(tot.min_total_ft, tot.total_ft - Math.round(Math.max(0, tot.full_width_ft - W) * tot.less_per_ft_under)) / 2) : 5);
  const rear = m.rear_ft ?? (m.rear_rule ? up(Math.min(m.rear_rule.max_ft, D * m.rear_rule.pct_of_lot_depth / 100)) : 15);
  assert.equal(r.matches, ownFits(t.id, W, D, { front: m.front_ft ?? 20, side, rear }), t.id);
  assert.equal(r.ifTheBuildableAreaChanges.now.plansThatFit, r.matches, t.id);
  assert.equal(r.townRules.district, t.district, t.id); assert.equal(r.townRules.sourceUrl, t.source_url, t.id); assert.equal(r.townRules.readDate, t.read_date, t.id);
  assert.deepEqual(JSON.parse((await raw({ lotWidthFt: W, lotDepthFt: D, town: t.town, state: t.state, district: t.district, limit: 25 })).content[0].text).townRules, r.townRules, "the text block says the same thing");
  assert.ok(!r.townRules.stateAssumed, t.id);
}
// Setbacks that leave nothing still read as an error, with the town's numbers named.
const tiny = await raw({ lotWidthFt: 20, lotDepthFt: 40, town: "Wrightsville Beach", district: "R-1" });
assert.equal(tiny.isError, true); assert.match(tiny.content[0].text, /side 15 ft each, front 15 ft, rear 15 ft/);
// ---- 1.8.5 ----
// The state is matched. Oak Island is on file for NC only, so SC applies nothing and says so.
assert.equal(stateInTown("Oak Island, SC"), "SC"); assert.equal(stateInTown("Oak Island South Carolina"), "SC"); assert.equal(stateInTown("Oak Island"), undefined); assert.equal(stateOf("nc"), "NC");
for (const args of [{ town: "Oak Island, SC" }, { town: "Oak Island", state: "SC" }, { town: "Oak Island South Carolina" }, { town: "Oak Island", state: "South Carolina" }]) {
  const sc = await lot({ lotWidthFt: 60, lotDepthFt: 125, district: "R-7", ...args });
  assert.deepEqual(sc.setbacksUsed, plain.setbacksUsed, JSON.stringify(args)); assert.equal(sc.matches, plain.matches);
  assert.equal(sc.townRules.found, false); assert.equal(sc.townRules.stateMismatch, true); assert.deepEqual(sc.townRules.onFileIn, ["NC"]);
  assert.match(sc.note, /Oak Island is on file for NC, not SC, so no town numbers were applied/); assert.ok(!/[?&]tn=/.test(sc.lotFitPage));
  check(SCHEMAS.plans_for_lot, sc, "plans_for_lot");
}
for (const args of [{ town: "Oak Island, NC" }, { town: "Oak Island", state: "NC" }, { town: "Town of Oak Island, North Carolina" }, { town: "oak island nc" }]) {
  const nc = await lot({ lotWidthFt: 60, lotDepthFt: 125, district: "R-7", ...args });
  assert.deepEqual(nc.setbacksUsed, { sideFt: 8, frontFt: 25, rearFt: 20, assumed: [], fromTown: ["side", "front", "rear"] }, JSON.stringify(args)); assert.ok(!nc.townRules.stateAssumed);
}
const noState = await lot({ lotWidthFt: 60, lotDepthFt: 125, town: "Oak Island", district: "R-7" });
assert.equal(noState.townRules.stateAssumed, "NC"); assert.match(noState.note, /No state was given; these are the numbers for Oak Island, NC\./);
// A plan at exactly its published width and depth fits. Oak Leaf is listed at 40 ft 5 in wide.
const leaf = PLANS.find((p) => p.name === "Oak Leaf"); assert.ok(leaf, "Oak Leaf is in the catalog");
const exact = await lot({ lotWidthFt: 40 + 5 / 12, lotDepthFt: 65, sideSetbackFt: 0, frontSetbackFt: 0, rearSetbackFt: 0, limit: 25 });
const all25 = forLot({ lotWidthFt: 40 + 5 / 12, lotDepthFt: 65, sideSetbackFt: 0, frontSetbackFt: 0, rearSetbackFt: 0, limit: 25 }, null);
assert.ok(!(all25.nearMisses || []).some((p) => p.name === "Oak Leaf"), "Oak Leaf is not a near miss at its own width");
assert.equal(exact.matches, PLANS.filter((p) => p.widthFt <= 40 + 5 / 12 + TOL && p.depthFt <= 65 + TOL).length);
assert.ok(PLANS.filter((p) => p.widthFt <= 40 + 5 / 12 + TOL && p.depthFt <= 65 + TOL).some((p) => p.name === "Oak Leaf"), "Oak Leaf counts as fitting");
for (const p of PLANS) { const own = forLot({ lotWidthFt: p.widthFt, lotDepthFt: p.depthFt, sideSetbackFt: 0, frontSetbackFt: 0, rearSetbackFt: 0, limit: 25 }, null); assert.ok(!(own.nearMisses || []).some((x) => x.name === p.name), `${p.name} fits a lot of its own size`); }
// The lot fit link carries the raised-foundation filter, and the answer says what it does not carry.
const filt = await lot({ lotWidthFt: 50, lotDepthFt: 100, elevated: true, minBedrooms: 4 }), open = await lot({ lotWidthFt: 50, lotDepthFt: 100 });
assert.ok(filt.matches < open.matches); assert.match(filt.lotFitPage, /[?&]fd=raised(&|$)/); assert.ok(!/[?&]fz=/.test(open.lotFitPage));
assert.match(filt.lotFitPageNote, /not the bedroom filter/); assert.ok(!("lotFitPageNote" in open));
// Analytics: the town on file by name, a place-shaped name for a town that is not, and never an address or other typed text.
const pt = (args) => usagePoint({ method: "tools/call", params: { name: "plans_for_lot", arguments: args } }, { result: { content: [{ text: "{}" }] } }, "x").blobs[1];
assert.match(pt({ lotWidthFt: 60, town: "oak island nc", district: "R-7" }), /town=Oak Island, NC/);
assert.equal(pt({ lotWidthFt: 60, town: "412 Seaside Lane, Oak Island NC 28465", district: "lot 14 block B" }), "lotWidthFt=60;town=unlisted, NC");
assert.equal(pt({ lotWidthFt: 60, town: "Corolla, NC" }), "lotWidthFt=60;town=Currituck County, NC"); assert.equal(pt({ lotWidthFt: 60, town: "Ocracoke, NC" }), "lotWidthFt=60;town=unlisted: Ocracoke, NC");
assert.equal(pt({ lotWidthFt: 60, town: "Jane Doe 555-0100 jane@example.com" }), "lotWidthFt=60;town=unlisted");
assert.equal(pt({ lotWidthFt: 60, town: "Oak Island", state: "SC" }), "lotWidthFt=60;town=Oak Island, SC (not on file)");
assert.ok(!/district|state=/.test(pt({ lotWidthFt: 60, town: "Oak Island", district: "R-7", state: "NC" })));
assert.equal(regionLabel(undefined), undefined); assert.equal(pt({ lotWidthFt: 60 }), "lotWidthFt=60");
// What more or less room changes: checked against a separate count for Jeff's table (house plans, 65 ft deep).
const houses = (w, d) => PLANS.filter((p) => !/garage|adu/i.test(p.planType) && p.widthFt <= w + TOL && p.depthFt <= d + TOL);
assert.deepEqual([32, 33, 38, 39, 40, 41].map((w) => houses(w, 65).length), [9, 11, 16, 16, 20, 21]);
assert.deepEqual([32, 33, 38, 39, 40, 41].map((w) => houses(w, 65).filter((p) => p.elevator).length), [1, 3, 5, 5, 8, 9]);
const room = (await lot({ lotWidthFt: 40, lotDepthFt: 65, sideSetbackFt: 0, frontSetbackFt: 0, rearSetbackFt: 0 })).ifTheBuildableAreaChanges;
const all = (w, d) => PLANS.filter((p) => p.widthFt <= w + TOL && p.depthFt <= d + TOL);
assert.equal(room.now.plansThatFit, all(40, 65).length); assert.equal(room.now.withElevator, all(40, 65).filter((p) => p.elevator).length);
const ch = Object.fromEntries(room.changes.map((c) => [c.change, c]));
assert.equal(ch["1 ft more width"].plansThatFit, all(41, 65).length); assert.ok(ch["1 ft more width"].adds.includes("Oak Leaf"));
assert.equal(ch["1 ft more depth"].plansThatFit, all(40, 66).length); assert.equal(ch["2 ft less width"].plansThatFit, all(38, 65).length);
assert.ok(ch["2 ft less width"].loses.length === all(40, 65).length - all(38, 65).length && !("adds" in ch["2 ft less width"]));
assert.match(room.note, /does not mean a setback can be changed/);
const wOnly = (await lot({ lotWidthFt: 50, sideSetbackFt: 5 })).ifTheBuildableAreaChanges; assert.ok(wOnly.changes.every((c) => /width/.test(c.change)), "width only: no depth steps");
// Rules worked out from the lot: Nags Head rear is 20% of the depth up to 30 ft; Pine Knoll Shores sides are 10% of the width with a minimum.
const nh = await lot({ lotWidthFt: 75, lotDepthFt: 120, town: "Nags Head", state: "NC", district: "R-1" });
assert.deepEqual(nh.setbacksUsed, { sideFt: 12, frontFt: 30, rearFt: 24, assumed: [], fromTown: ["side", "front", "rear"] }); assert.match(nh.townRules.rearRule, /20% of the lot depth, no more than 30 ft/);
assert.equal((await lot({ lotWidthFt: 75, lotDepthFt: 200, town: "Nags Head", district: "R-1" })).setbacksUsed.rearFt, 30);
assert.ok(nh.plans.every((p) => !("heightNote" in p)), "no height note where the town measures from the flood elevation");
assert.equal((await lot({ lotWidthFt: 120, lotDepthFt: 300, town: "Pine Knoll Shores", district: "R-1" })).setbacksUsed.sideFt, 12);
assert.equal((await lot({ lotWidthFt: 100, lotDepthFt: 300, town: "Pine Knoll Shores", district: "R-1" })).setbacksUsed.sideFt, 10);
const emi = await lot({ lotWidthFt: 80, lotDepthFt: 150, town: "Emerald Isle", district: "R2" });
assert.equal(emi.townRules.needsDistrict, true); assert.deepEqual(emi.townRules.districts.map((d) => d.district), ["R2 new lot", "R2 old lot"]);
const emo = await lot({ lotWidthFt: 80, lotDepthFt: 150, town: "Emerald Isle", district: "R2 old lot", limit: 25 });
assert.equal(emo.setbacksUsed.sideFt, 10); assert.ok(emo.plans.every((p) => !("heightNote" in p)), "no height note where the town measures to the middle of the roof");
assert.ok(!/\u2014/.test(JSON.stringify([nh, emo, room])));
// ---- 1.8.6: the independent review of 1.8.5 ----
// Every state name and code is read; a state that cannot be read, or that disagrees with the town text, applies nothing.
const ALL_STATES = { Alabama: "AL", Alaska: "AK", Arizona: "AZ", Arkansas: "AR", California: "CA", Colorado: "CO", Connecticut: "CT", Delaware: "DE", Florida: "FL", Georgia: "GA", Hawaii: "HI", Idaho: "ID", Illinois: "IL", Indiana: "IN", Iowa: "IA", Kansas: "KS", Kentucky: "KY", Louisiana: "LA", Maine: "ME", Maryland: "MD", Massachusetts: "MA", Michigan: "MI", Minnesota: "MN", Mississippi: "MS", Missouri: "MO", Montana: "MT", Nebraska: "NE", Nevada: "NV", "New Hampshire": "NH", "New Jersey": "NJ", "New Mexico": "NM", "New York": "NY", "North Carolina": "NC", "North Dakota": "ND", Ohio: "OH", Oklahoma: "OK", Oregon: "OR", Pennsylvania: "PA", "Rhode Island": "RI", "South Carolina": "SC", "South Dakota": "SD", Tennessee: "TN", Texas: "TX", Utah: "UT", Vermont: "VT", Virginia: "VA", Washington: "WA", "West Virginia": "WV", Wisconsin: "WI", Wyoming: "WY" };
for (const [name, code] of Object.entries(ALL_STATES)) { assert.equal(stateOf(name), code, name); assert.equal(stateOf(code.toLowerCase()), code); assert.equal(stateInTown(`Oak Island, ${name}`), code, name); }
const oi = { lotWidthFt: 60, lotDepthFt: 125, town: "Oak Island", district: "R-7" };
for (const st of ["S. C.", "S Carolina", "So. Carolina", "SC 29451", "SC, USA", "Southcarolina", "California", "Minnesota", "Massachusetts", "Georgia", "Florida", "Ontario", "Jersey", "somewhere", "N J"]) {
  const x = await lot({ ...oi, state: st });
  assert.deepEqual(x.setbacksUsed, plain.setbacksUsed, `state ${st} applies nothing`); assert.equal(x.townRules.found, false, st); assert.ok(!/No state was given/.test(x.note), st);
  assert.ok(x.townRules.stateMismatch || x.townRules.stateUnread, st); check(SCHEMAS.plans_for_lot, x, "plans_for_lot");
}
assert.match((await lot({ ...oi, state: "Ontario" })).note, /the state given could not be read, so no town numbers were applied/);
for (const st of ["NC", "nc", "N.C.", "N. C.", "North Carolina", "N Carolina", "NC 28465", "North Carolina, USA"]) assert.equal((await lot({ ...oi, state: st })).setbacksUsed.sideFt, 8, st);
const clash = await lot({ ...oi, town: "Oak Island, SC", state: "NC" });
assert.deepEqual(clash.setbacksUsed, plain.setbacksUsed); assert.equal(clash.townRules.stateConflict, true); assert.match(clash.note, /The town text says SC and the state given says NC, so no town numbers were applied/);
assert.deepEqual((await lot({ ...oi, town: "Oak Island, NC", state: "SC" })).setbacksUsed, plain.setbacksUsed);
for (const [tn, st, dn] of [["Surf City", "N J", "R-5"], ["Surf City, New Jersey", undefined, "R-5"], ["Duck", "Oklahoma", "RS-1"], ["Atlantic Beach, FL", undefined, "RSN"], ["Atlantic Beach", "New York", "RSN"]]) assert.equal((await lot({ lotWidthFt: 60, lotDepthFt: 125, town: tn, state: st, district: dn })).townRules.found, false, tn);
for (const tn of ["Oak Island NC 28465", "Oak Island North Carolina 28465", "Oak Island, NC, USA", "Oak Island (NC)", "Oak Island, N. C.", "Town of Oak Island"]) assert.equal((await lot({ ...oi, town: tn })).setbacksUsed.sideFt, 8, tn);
assert.equal((await lot({ lotWidthFt: 60, lotDepthFt: 125, town: "Ocean Isle", district: "R-1" })).townRules.town, "Ocean Isle Beach, NC");
assert.equal((await lot({ lotWidthFt: 60, lotDepthFt: 125, town: "Sullivan\u2018s Island", district: "RS zone" })).townRules.town, "Sullivan's Island, SC");
assert.equal((await lot({ ...oi, district: "R-7 zoning district" })).setbacksUsed.sideFt, 8);
// Analytics: nothing typed is kept, through any argument or any tool.
const blob = (tool, args) => usagePoint({ method: "tools/call", params: { name: tool, arguments: args } }, { result: { content: [{ text: "{}" }] } }, "x").blobs;
const PII = /jane|doe|seaside|412|555|910|example|husband|lane/i;
for (const [tool, args] of [["plans_for_lot", { lotWidthFt: 60, town: "Jane Doe" }], ["plans_for_lot", { lotWidthFt: 60, town: "Seaside Lane, Oak Island" }], ["plans_for_lot", { lotWidthFt: 60, town: "Four Twelve Seaside Lane" }], ["plans_for_lot", { lotWidthFt: 60, town: "my husband left me" }],
  ["plans_for_lot", { lotWidthFt: 60, address: "412 Seaside Lane" }], ["plans_for_lot", { lotWidthFt: "412 Seaside Lane, Oak Island" }], ["plans_for_lot", { lotWidthFt: 60, sideSetbackFt: "5 Jane" }], ["plans_for_lot", { lotWidthFt: 60, town: { a: "Jane Doe" } }],
  ["get_plan", { plan: "Jane Doe 412 Seaside Lane 910-555-0100" }], ["get_plan", { name: "jane@example.com" }], ["prepare_change_request", { plan: "Jane Doe", changes: ["412 Seaside Lane"], foundation: "Jane" }], ["buying_help", { topic: "jane doe", question: "my husband left me" }],
  ["search_plans", { feature: "Jane Doe", query: "412 Seaside Lane", text: "Jane Doe", minBedrooms: "three, ask Jane" }], ["compare_plans", { plans: ["Jane Doe", "412 Seaside Lane"] }], ["Jane Doe 412", { x: 1 }]]) {
  const b = blob(tool, args); assert.ok(!PII.test(b.slice(0, 2).join(" ")), `${tool} ${JSON.stringify(args)} -> ${b[0]} | ${b[1]}`);
}
assert.equal(blob("Jane Doe 412", {})[0], "unknown"); assert.equal(blob("get_plan", { plan: "the heron" })[1], "plan=The Heron"); assert.equal(blob("get_plan", { plan: "Jane" })[1], "plan=other");
assert.equal(blob("search_plans", { feature: "Elevator", minBedrooms: 3, elevated: true, limit: "5" })[1], "elevated=true;feature=elevator;limit=5;minBedrooms=3");
assert.equal(pt({ lotWidthFt: 60, town: "Jane Doe" }), "lotWidthFt=60;town=unlisted"); assert.equal(pt({ lotWidthFt: 60, town: "Myrtle Beach, SC" }), "lotWidthFt=60;town=unlisted: Myrtle Beach, SC"); assert.equal(pt({ lotWidthFt: 60, town: "Savannah, GA" }), "lotWidthFt=60;town=unlisted, GA");
// Half an inch of tolerance, no more: 40.4 typed for 40 ft 5 in fits; a plan 0.6 in over does not; nothing reads "0 ft over".
const near40 = await lot({ lotWidthFt: 50.4, lotDepthFt: 110, limit: 25 });
assert.ok(!(near40.nearMisses || []).some((p) => p.name === "Oak Leaf"), "Oak Leaf fits a 40.4 ft buildable width");
const tight = forLot({ lotWidthFt: leaf.widthFt - 0.05, lotDepthFt: 65, sideSetbackFt: 0, frontSetbackFt: 0, rearSetbackFt: 0, limit: 25 }, null);
assert.ok(!tight.plans.some((p) => p.name === "Oak Leaf") && (tight.nearMisses || []).concat(tight.plans).length > 0, "0.6 in over does not fit");
for (const p of PLANS) for (const d of [0.05, 0.08, 0.3, 1.4]) { const o = forLot({ lotWidthFt: p.widthFt - d, lotDepthFt: p.depthFt + 30, sideSetbackFt: 0, frontSetbackFt: 0, rearSetbackFt: 0, limit: 25 }, null); assert.ok(!/\b0 ft over|\b0 in over/.test(JSON.stringify(o.nearMisses || [])), `${p.name} ${d}`); assert.ok(!o.plans.some((x) => x.name === p.name), `${p.name} over by ${d} does not fit`); }
// Setbacks must be numbers, zero or more.
for (const bad of [{ sideSetbackFt: -5 }, { frontSetbackFt: "abc" }, { rearSetbackFt: -0.1 }, { sideSetbackFt: "5 ft" }]) { const e = await raw({ lotWidthFt: 60, lotDepthFt: 120, ...bad }); assert.ok(e.isError && /must be a number of feet, zero or more/.test(e.content[0].text), JSON.stringify(bad)); }
assert.equal((await lot({ lotWidthFt: 60, lotDepthFt: 120, sideSetbackFt: 0, frontSetbackFt: "10" })).setbacksUsed.frontFt, 10);
// Sullivan's Island: the combined side rule is worked out, checked here against a separate count.
for (const [w, total] of [[120, 40], [105, 40], [90, 35], [75, 30], [65, 27], [60, 25], [45, 20], [40, 20]]) {
  const x = await lot({ lotWidthFt: w, lotDepthFt: 200, town: "Sullivan's Island", state: "SC", district: "RS", limit: 25 });
  assert.equal(x.setbacksUsed.sideFt, total / 2, `Sullivan's ${w}`); assert.equal(x.matches, fits(w - total, 200 - 50), `Sullivan's ${w} ft lot`);
}
// Pawleys Island R-1 sides grow on wide lots; Folly Beach's share is rounded up, never down.
assert.deepEqual([50, 60, 70, 100, 120].map((w) => forLot({ lotWidthFt: w, lotDepthFt: 150, town: "Pawleys Island", district: "R-1" }, null).setbacksUsed.sideFt), [10, 10, 12, 18, 20]);
assert.deepEqual([42, 49, 56, 63, 69.5].map((w) => forLot({ lotWidthFt: w, lotDepthFt: 150, town: "Folly Beach", district: "RSF" }, null).setbacksUsed.sideFt), [6.1, 7.1, 8.1, 9.1, 10]);
// Rules 2026-12-25.7: Kill Devil Hills OIR is held back until the town's May 2025 ordinance can be read, so the tools do not know it.
const kd = await lot({ lotWidthFt: 100, lotDepthFt: 150, town: "Kill Devil Hills", district: "OIR" });
assert.equal(kd.townRules.districtNotOnFile, "OIR"); assert.deepEqual(kd.townRules.districts.map((x) => x.district), ["RL"]); assert.deepEqual(kd.setbacksUsed.assumed, ["side", "front", "rear"]);
assert.ok(!RULES.towns.some((t) => /oir/.test(t.id)) && RULES.held_back.length === 2 && RULES.held_back.every((x) => /Ord\. 20-20/.test(x.why)));
// Nothing in what the tools return says a rule can be relaxed, and a corner lot is named where the town has a number.
for (const t of RULES.towns) assert.ok(!/flexible|can adjust|may reduce|variance|waive/i.test(`${t.notes} ${t.buyer_note || ""}`), t.id);
assert.match((await lot({ lotWidthFt: 70, lotDepthFt: 260, town: "Isle of Palms", district: "SR-1" })).note, /On a corner lot Isle of Palms asks for 30 ft on the street side; this check used 10 ft on both sides/);
// The room-change block against a separate count, step by step, with the elevator count and the cap on names.
for (const [w, d] of [[40, 65], [34, 80], [52, 90], [61, 70]]) {
  const o = forLot({ lotWidthFt: w, lotDepthFt: d, sideSetbackFt: 0, frontSetbackFt: 0, rearSetbackFt: 0 }, null).ifTheBuildableAreaChanges, base = all(w, d);
  for (const [label, dw, dd] of [["1 ft more width", 1, 0], ["2 ft more width", 2, 0], ["5 ft more width", 5, 0], ["1 ft more depth", 0, 1], ["2 ft more depth", 0, 2], ["5 ft more depth", 0, 5], ["1 ft less width", -1, 0], ["2 ft less width", -2, 0], ["1 ft less depth", 0, -1], ["2 ft less depth", 0, -2]]) {
    const c = o.changes.find((x) => x.change === label), got = all(w + dw, d + dd), adds = got.filter((p) => !base.includes(p)), loses = base.filter((p) => !got.includes(p));
    assert.equal(c.plansThatFit, got.length, `${w}x${d} ${label}`); assert.equal(c.withElevator, got.filter((p) => p.elevator).length, `${w}x${d} ${label} elevators`);
    assert.equal((c.adds || []).length + (c.addsNotListed || 0), adds.length); assert.equal((c.loses || []).length + (c.losesNotListed || 0), loses.length); assert.ok((c.adds || []).length <= 10 && (c.loses || []).length <= 10);
  }
}
// Found by the independent check of the town numbers: flood heights, Kill Devil Hills coverage, how height is measured.
const trw = async (tn, dn, w = 80) => (await lot({ lotWidthFt: w, lotDepthFt: 160, town: tn, district: dn, limit: 25 }));
assert.equal((await trw("Emerald Isle", "R2 old lot")).townRules.freeboardFt, 2); assert.equal((await trw("North Topsail Beach", "R-5")).townRules.freeboardFt, 2); assert.equal((await trw("North Myrtle Beach", "R-1")).townRules.freeboardFt, 1);
const ib = await trw("Indian Beach", "R-15"); assert.equal(ib.townRules.freeboardFt, 0); assert.equal(ib.townRules.heightBasis, "not_ridge"); assert.ok(ib.plans.every((p) => !("heightNote" in p)));
const kh = await trw("Kitty Hawk", "BR-1"); assert.ok(!("freeboardFt" in kh.townRules)); assert.match(kh.townRules.floodNotes, /depends on the flood zone/);
{ const rl = (await trw("Kill Devil Hills", "RL")).townRules; assert.equal(rl.maxCoveragePct, 40); assert.equal(rl.codeTextThrough, "2023-08-14"); assert.match(rl.confirm, /includes changes through 2023-08-14; ask the town about anything newer\./); assert.match(rl.laterChanges, /37 ordinances/); }
for (const [tn, dn] of [["Duck", "RS-1"], ["Nags Head", "R-2"]]) { const x = await trw(tn, dn); assert.equal(x.townRules.heightBasis, "varies", tn); assert.ok(x.plans.every((p) => !("heightNote" in p)), tn); }
// Rules 2026-12-25.5: the Outer Banks outside the towns. A village name finds its county's entry; the district is still needed.
for (const v of ["Avon", "Buxton, NC", "rodanthe", "Hatteras Village", "Colington", "Dare County"]) { const f = findTownRule(v, "R-2", v.includes("NC") ? undefined : "NC", 80); assert.equal(f.entry?.id, "dare-county-nc.r-2", v); }
assert.equal(findTownRule("Corolla", "SFO", "NC", 100).entry.id, "currituck-county-nc.sfo"); assert.equal(findTownRule("Avon", "R-2", "CO", 80).entry, undefined);
const bx = await lot({ lotWidthFt: 80, lotDepthFt: 90, town: "Buxton, NC", district: "R-2", limit: 25 });
assert.deepEqual(bx.setbacksUsed, { sideFt: 10, frontFt: 25, rearFt: 18, assumed: [], fromTown: ["side", "front", "rear"] }); assert.equal(bx.townRules.town, "Dare County, NC");
assert.equal(bx.townRules.heightBasis, "varies"); assert.ok(bx.plans.every((p) => !("heightNote" in p))); assert.ok(!("freeboardFt" in bx.townRules)); assert.match(bx.townRules.floodNotes, /depends on the flood zone/);
assert.match(bx.townRules.confirm, /read in the county's code/); assert.ok(!/the town/.test(bx.townRules.confirm));
assert.equal((await lot({ lotWidthFt: 80, lotDepthFt: 150, town: "Avon", state: "NC", district: "R-2" })).setbacksUsed.rearFt, 20);
const hv = await lot({ lotWidthFt: 80, lotDepthFt: 150, town: "Hatteras", state: "NC" }); assert.equal(hv.townRules.needsDistrict, true); assert.equal(hv.townRules.districts.length, 9); assert.deepEqual(hv.setbacksUsed.assumed, ["side", "front", "rear"]);
const s1c = await lot({ lotWidthFt: 80, lotDepthFt: 150, town: "Salvo", state: "NC", district: "S-1", cornerLot: true }); assert.equal(s1c.setbacksUsed.streetSideFt, 15); assert.ok(s1c.setbacksUsed.assumed.includes("street side"));
const co = await lot({ lotWidthFt: 100, lotDepthFt: 200, town: "Corolla, NC", district: "SFO", cornerLot: true, limit: 25 });
assert.deepEqual(co.setbacksUsed, { sideFt: 10, frontFt: 20, rearFt: 25, streetSideFt: 20, assumed: [], fromTown: ["side", "front", "rear", "street side"] }); assert.equal(co.townRules.heightBasis, "not_ridge"); assert.ok(co.plans.every((p) => !("heightNote" in p)));
assert.equal(regionLabel("Avon", "NC"), "Dare County, NC"); assert.equal(regionLabel("Avon", "CO"), "Dare County, CO (not on file)");
assert.ok(!JSON.stringify(usagePoint({ method: "tools/call", params: { name: "plans_for_lot", arguments: { lotWidthFt: 60, town: "12 Sea Oats Trail, Avon", state: "NC" } } }, { result: {} }, "x")).includes("Sea Oats"));
// 1.8.7: corner lots, near-miss height notes, the same half inch in free-text lot search, and the privacy page.
const c0 = await lot({ lotWidthFt: 70, lotDepthFt: 260, town: "Isle of Palms", district: "SR-1", limit: 25 });
const c1 = await lot({ lotWidthFt: 70, lotDepthFt: 260, town: "Isle of Palms", district: "SR-1", cornerLot: true, limit: 25 });
assert.equal(c1.setbacksUsed.streetSideFt, 30); assert.equal(c1.setbacksUsed.sideFt, c0.setbacksUsed.sideFt); assert.ok(c1.setbacksUsed.fromTown.includes("street side"));
assert.match(c1.buildableArea, /^30 ft wide/); assert.match(c1.note, /Corner lot: 30 ft on the street side and 10 ft on the other side\./); assert.ok(!/this check used 10 ft on both sides/.test(c1.note));
const fullOf = (p) => PLANS.find((q) => q.name === p.name || `The ${q.name}` === p.name || q.name === `The ${p.name}`);
assert.ok(c1.matches < c0.matches && c1.plans.length > 0 && c1.plans.every((p) => fullOf(p).widthFt <= 30 + 1 / 24));
assert.match(c1.lotFitPage, /[?&]c=1(&|$)/); assert.match(c1.lotFitPage, /[?&]ss=30(&|$)/); assert.ok(!/[?&]c=1/.test(c0.lotFitPage) && !("streetSideFt" in c0.setbacksUsed));
// The buyer's own street-side number wins; with no number from anyone, the side setback stands in and is listed as assumed.
const c2 = await lot({ lotWidthFt: 70, lotDepthFt: 260, town: "Isle of Palms", district: "SR-1", cornerLot: true, streetSideSetbackFt: 18 });
assert.equal(c2.setbacksUsed.streetSideFt, 18); assert.ok(!c2.setbacksUsed.fromTown.includes("street side")); assert.match(c2.buildableArea, /^42 ft wide/);
const c3 = await lot({ lotWidthFt: 60, lotDepthFt: 120, cornerLot: true, sideSetbackFt: 8 });
assert.equal(c3.setbacksUsed.streetSideFt, 8); assert.ok(c3.setbacksUsed.assumed.includes("street side")); assert.match(c3.buildableArea, /^44 ft wide/);
assert.equal((await lot({ lotWidthFt: 60, lotDepthFt: 120, streetSideSetbackFt: 30 })).buildableArea, (await lot({ lotWidthFt: 60, lotDepthFt: 120 })).buildableArea);   // ignored without cornerLot
{ const bad = await raw({ lotWidthFt: 60, lotDepthFt: 120, cornerLot: true, streetSideSetbackFt: -4 }); assert.ok(bad.isError); assert.match(bad.content[0].text, /zero or more/); }
for (const tw of RULES.towns.filter((x) => x.main_house.corner_side_ft != null && x.main_house.side_ft != null && !x.main_house.applies_lot_width)) {
  const r = forLot({ lotWidthFt: 120, lotDepthFt: 200, town: tw.town, state: tw.state, district: tw.district, cornerLot: true }, null);
  assert.equal(r.setbacksUsed.streetSideFt, tw.main_house.corner_side_ft, tw.id);
}
// Corner input never reaches analytics as anything but a boolean and a number.
const cu = usagePoint({ method: "tools/call", params: { name: "plans_for_lot", arguments: { lotWidthFt: 60, cornerLot: true, streetSideSetbackFt: 20 } } }, { result: {} }, "x");
assert.ok(JSON.stringify(cu).includes("cornerLot") && !/undefined/.test(JSON.stringify(cu)));
// A near miss that is also taller than the town allows says so.
let sawTall = 0;
for (const tw of RULES.towns.filter((x) => x.main_house.max_height_ft && (x.main_house.height_basis || "ground") === "ground" && !x.main_house.applies_lot_width)) {
  for (const w of [40, 50, 60]) {
    const r = forLot({ lotWidthFt: w, lotDepthFt: 110, town: tw.town, state: tw.state, district: tw.district, limit: 25 }, null);
    for (const p of r.nearMisses || []) { const full = PLANS.find((q) => q.name === p.name || `The ${q.name}` === p.name || q.name === `The ${p.name}`); assert.ok(full, p.name); const over = heightNote(full, tw) !== undefined; assert.equal("heightNote" in p, over, `${tw.id} ${p.name}`); if (over) { sawTall++; assert.equal(p.heightNote, heightNote(full, tw)); } }
  }
}
assert.ok(sawTall > 0, "no near miss over a town height limit was exercised");
// Free-text lot search: a plan at its exact published width is found, as in plans_for_lot.
const oakLeaf = PLANS.find((p) => /Oak Leaf/.test(p.name));
const exactW = matchSitePlans({ lotWidthFt: oakLeaf.widthFt + 10, sideSetbackFt: 5 }, null);
assert.ok(exactW.some((p) => /Oak Leaf/.test(p.name)), "exact width in site search");
assert.ok(!matchSitePlans({ lotWidthFt: oakLeaf.widthFt + 10 - 0.2, sideSetbackFt: 5 }, null).some((p) => /Oak Leaf/.test(p.name)));
const privPage = await (await worker.fetch(new Request("https://x.test/privacy"), {}, { waitUntil() {} })).text();
assert.match(privPage, /records the town when the town is on a fixed list of coastal towns/); assert.match(privPage, /never kept as typed/);
// 1.8.8: smaller lots with their own setbacks, checked against the numbers in the code sections (5-4-32, 5-4-33, 153.121).
const tierSet = (W, D, town, district, extra = {}) => { const x = forLot({ lotWidthFt: W, lotDepthFt: D, town, district, cornerLot: true, limit: 25, ...extra }, null); return [x.setbacksUsed.frontFt, x.setbacksUsed.rearFt, x.setbacksUsed.sideFt, x.setbacksUsed.streetSideFt].join("/"); };
assert.equal(tierSet(80, 120, "Isle of Palms", "SR-1"), "24/24/10/24"); assert.equal(tierSet(100, 175, "Isle of Palms", "SR-1"), "30/30/10/30"); assert.equal(tierSet(99.9, 175, "Isle of Palms", "SR-1"), "24/24/10/24");
assert.equal(tierSet(70, 114, "Isle of Palms", "SR-2"), "20/20/10/20"); assert.equal(tierSet(80, 100, "Isle of Palms", "SR-2"), "25/25/10/25"); assert.equal(tierSet(60, 100, "Isle of Palms", "SR-3").split("/")[0], "20");
assert.equal(tierSet(50, 100, "Kill Devil Hills", "RL"), "15/20/6/7.5"); assert.equal(tierSet(50, 101, "Kill Devil Hills", "RL"), "30/20.2/8/15"); assert.equal(tierSet(75, 100, "Kill Devil Hills", "RL"), "30/20/8/15"); assert.equal(tierSet(76, 100, "Kill Devil Hills", "RL"), "30/20/10/15");
{ const x = await lot({ lotWidthFt: 80, lotDepthFt: 120, town: "Isle of Palms", state: "SC", district: "SR-1", limit: 25 });
  assert.equal(x.matches, fits(60, 120 - 48)); assert.match(x.note, /This lot is 9,600 sq ft by its width and depth, so the setbacks for lots under 17,500 sq ft were used\./); assert.deepEqual([x.townRules.setbacks.frontFt, x.townRules.setbacks.rearFt, x.townRules.setbacks.cornerSideFt], [24, 24, 24]);
  const w = await lot({ lotWidthFt: 80, town: "Isle of Palms", state: "SC", district: "SR-1" }); assert.match(w.townRules.lotAreaRule, /Lots under 17,500 sq ft have their own setbacks here\. Give lotDepthFt as well/); assert.equal(w.townRules.setbacks.frontFt, 30);
  const own = await lot({ lotWidthFt: 80, lotDepthFt: 120, frontSetbackFt: 35, town: "Isle of Palms", state: "SC", district: "SR-1" }); assert.equal(own.setbacksUsed.frontFt, 35); assert.equal(own.setbacksUsed.rearFt, 24);
  const none = await lot({ lotWidthFt: 80, lotDepthFt: 120, town: "Isle of Palms", state: "SC" }); assert.deepEqual(none.townRules.districts.map((d) => d.frontFt), [24, 25, 20]); assert.ok(!("lotAreaRule" in (await lot({ lotWidthFt: 60, lotDepthFt: 120, town: "Oak Island", district: "R-7" })).townRules)); }
// 1.8.8: fixed flood heights, the flood-area height limit, foundation rules, how current the code is, county wording, Kure Beach.
const nhf = (await trw("Nags Head", "R-2")).townRules; assert.equal(nhf.freeboardFt, 1); assert.match(nhf.floodMinimum, /^or at a fixed height where that is higher: 12 ft NAVD 1988 east of NC 12/); assert.match(nhf.floodSourceUrl, /S11\.42GEPR$/); assert.equal(nhf.codeTextThrough, "2026-09-02"); assert.ok(!/anything newer/.test(nhf.confirm));
assert.match((await trw("Southern Shores", "RS-1")).townRules.floodMinimum, /14 ft NAVD 1988 in VE zones and 8 ft NAVD 1988 elsewhere/);
assert.match((await trw("Surfside Beach", "R-1")).townRules.foundationNotes, /slabs of any kind and stem walls are not allowed/);
for (const [tn, dn, fb] of [["Kure Beach", "RA-3A", 1], ["Edisto Beach", "R-1", 3], ["Pawleys Island", "R-2", 3], ["Corolla", "SFO", 2]]) assert.equal((await trw(tn, dn, 100)).townRules.freeboardFt, fb, tn);
{ const tb = await trw("Topsail Beach", "R-1", 90); assert.equal(tb.townRules.maxHeightFt, 38); assert.equal(tb.townRules.maxHeightFloodAreaFt, 41); const te = findTownRule("Topsail Beach", "R-1", "NC").entry, tall = PLANS.map((p) => heightNote(p, te)).filter(Boolean); assert.ok(tall.length && tall.every((x) => /38 ft limit for R-1 \(41 ft in a flood hazard area\)/.test(x))); }
{ const kb = await lot({ lotWidthFt: 60, lotDepthFt: 120, town: "Kure Beach", state: "NC" }); assert.equal(kb.townRules.districts.length, 7); const c = await lot({ lotWidthFt: 60, lotDepthFt: 120, town: "Kure Beach", state: "NC", district: "RA-4", cornerLot: true }); assert.deepEqual([c.setbacksUsed.frontFt, c.setbacksUsed.rearFt, c.setbacksUsed.sideFt, c.setbacksUsed.streetSideFt], [20, 10, 5, 10]); }
for (const args of [{ town: "Avon", state: "NC", district: "R-2" }, { town: "Avon", state: "NC" }, { town: "Avon", state: "NC", district: "R-99" }, { town: "Corolla", state: "NC", district: "SFO" }, { town: "Corolla", state: "NC" }]) {
  const x = await lot({ lotWidthFt: 80, lotDepthFt: 150, ...args }); const { notes, sourceNote, heightMeasuredFrom, ...rest } = x.townRules; void notes; void sourceNote; void heightMeasuredFrom;
  assert.ok(!/\b(the|The|no) town\b/.test(`${x.note} ${rest.note || ""} ${rest.confirm || ""}`), JSON.stringify(args) + " " + x.note);
}
for (const t of RULES.towns) { assert.ok(t.flood.source_url && /nodeId=|\/0-0-0-|#name=|currituck/.test(t.flood.source_url), `${t.id} flood link opens a section`); assert.ok(t.flood.freeboard_ft != null || /depends on the flood zone/.test(t.flood.v_zone_notes), t.id); }
console.warn = warn;
// 1.8.8: garage doors on the side only. The answer says how much room the lot leaves beside the house, and counts the tight ones.
{ const { SIDE_GARAGE, sideEntryOnly } = await import("../src/families.js");
  assert.equal(SIDE_GARAGE.size, 23);
  assert.ok(sideEntryOnly("<strong>Two-car garage on the side:</strong> two overhead doors") && sideEntryOnly("a side-entry, drive-under garage that keeps") && !sideEntryOnly("An optional detached garage has a side entry that can serve as a mudroom"));   // Tilbury Lane, The Quinn, and Skipper's Den, which is not one
  for (const h of SIDE_GARAGE) assert.ok(PLANS.some((p) => p.handle === h), h);
  assert.ok(sideEntryOnly("<td>Drive-Under, 2 Cars, Side Entry</td>") && !sideEntryOnly("Front or Side Entry") && !sideEntryOnly("Optional Side Entry") && !sideEntryOnly("Front Entry") && !sideEntryOnly(undefined));
  const byName = new Map(PLANS.map((p) => [p.name, p])), inches = (s) => { const m = s.match(/leaves (\d+) ft(?: (\d+) in)? there/); return Number(m[1]) + (m[2] ? Number(m[2]) / 12 : 0); };
  for (const W of [52, 60, 75, 100]) { const r = forLot({ lotWidthFt: W, lotDepthFt: 130, sideSetbackFt: 7.5, limit: 25 }, null); let seen = 0;
    for (const p of [...r.plans, ...(r.nearMisses || [])]) { const full = byName.get(p.name); assert.equal("garageNote" in p, SIDE_GARAGE.has(full.handle), p.name); if (p.garageNote) { seen++; assert.ok(Math.abs(inches(p.garageNote) - Math.max(0, W - full.widthFt - 7.5)) < 0.05, `${p.name} ${p.garageNote}`); assert.match(p.garageNote, /24 ft is common\.$/); } }
    assert.ok(seen > 0, `side garages at ${W}`); }
  const all = PLANS.filter((p) => SIDE_GARAGE.has(p.handle) && p.widthFt <= 45 && p.depthFt <= 85 && 60 - p.widthFt - 7.5 < 24).length;
  const n60 = forLot({ lotWidthFt: 60, lotDepthFt: 130, frontSetbackFt: 25, rearSetbackFt: 20, sideSetbackFt: 7.5 }, null); assert.match(n60.note, new RegExp(`\\b${all} of the ${n60.matches} plans that fit have garage doors on the side and less than 24 ft`));
  const co2 = forLot({ lotWidthFt: 60, lotDepthFt: 130, cornerLot: true, streetSideSetbackFt: 15, sideSetbackFt: 5, limit: 25 }, null); const bi = co2.plans.find((p) => p.name === "Blue Isle");
  assert.match(bi.garageNote, /can face the side street\. If they face the neighbor instead, this lot leaves 8 ft there/); assert.doesNotMatch(co2.note, /garage doors on the side/);
  assert.doesNotMatch(JSON.stringify(n60), /will fit your car|enough room for cars/);
  // The plan page's own text wins over the list.
  const live = { byHandle: { "3699-blue-isle": { images: [], sideGarage: false } } }; const rl = forLot({ lotWidthFt: 60, lotDepthFt: 130, limit: 25 }, live);
  assert.ok(!("garageNote" in rl.plans.find((p) => p.name === "Blue Isle"))); }
// 1.8.8: coverage. The limit in square feet for the plain case and for every town with a rule of its own, then the note on each plan.
{ const RT = JSON.parse((await import("node:fs")).readFileSync(new URL("../src/town-rules.json", import.meta.url), "utf8")).towns, m = (id) => RT.find((x) => x.id === id).main_house;
  assert.equal(coverLimitSqFt(m("topsail-beach-nc.r-1"), 50, 100), 1750); assert.equal(coverLimitSqFt(m("topsail-beach-nc.r-1"), 50), undefined); assert.equal(coverLimitSqFt(m("wrightsville-beach-nc.r-1"), 70, 110), undefined);
  assert.equal(coverLimitSqFt(m("nags-head-nc.r-2"), 50, 100), 1800); assert.equal(coverLimitSqFt(m("nags-head-nc.r-2"), 100, 200), 6600);           // 30% plus 300 sq ft or 33%
  assert.equal(coverLimitSqFt(m("sullivans-island-sc.rs"), 100, 120), 1950); assert.equal(coverLimitSqFt(m("sullivans-island-sc.rs"), 50, 100), 1250); assert.equal(coverLimitSqFt(m("sullivans-island-sc.rs"), 120, 150), 2700);   // the code's own examples
  assert.equal(coverLimitSqFt(m("isle-of-palms-sc.sr-1"), 70, 100), 3200); assert.equal(coverLimitSqFt(m("isle-of-palms-sc.sr-1"), 100, 300), 7000); assert.equal(coverLimitSqFt(m("isle-of-palms-sc.sr-1"), 100, 120), 4200);
  assert.equal(coverLimitSqFt(m("pawleys-island-sc.r-1"), 50, 150), 3000); assert.equal(coverLimitSqFt(m("pawleys-island-sc.r-1"), 100, 150), 4000);
  assert.equal(coverLimitSqFt(m("currituck-county-nc.sfo"), 95, 200), 6650); assert.equal(coverLimitSqFt(m("currituck-county-nc.sfo"), 100, 200), 6000);
  const byName = new Map(PLANS.map((p) => [p.name, p]));
  for (const e of RT) { const W = e.main_house.min_lot_width_ft, D = Math.round(e.main_house.min_lot_sqft / W); const r = forLot({ town: e.town, state: e.state, district: e.district, lotWidthFt: W, lotDepthFt: D, limit: 25 }, null);
    if (r.error) continue; const lim = coverLimitSqFt(e.main_house, W, D); assert.equal(r.townRules.coverageLimitSqFtThisLot, lim, e.id);
    for (const p of [...r.plans, ...(r.nearMisses || [])]) { const f = byName.get(p.name), pc = ownSet(e.id, f, {}).pct, lim1 = pc ? Math.floor(pc / 100 * W * D + 1e-9) : lim, over = lim1 !== undefined && f.widthFt * f.depthFt > lim1 + 0.5; assert.equal("coverageNote" in p, over, `${e.id} ${p.name}`); if (over) { assert.match(p.coverageNote, /never|can cover less than that rectangle/); if (e.government === "county") assert.doesNotMatch(p.coverageNote, /the town/); } }
    const all = PLANS.filter((p) => coverageNote(p, e, W, D)).length; if (all && /could cover more of this lot/.test(r.note)) assert.ok(Number(r.note.match(/(\d+) of the \d+ plans? that fit the setbacks/)[1]) <= r.matches); }
  const tb = forLot({ town: "Topsail Beach", state: "NC", district: "R-1", lotWidthFt: 50, lotDepthFt: 100 }, null); assert.match(tb.note, /\b\d+ of the 43 plans that fit the setbacks could cover more of this lot than the town allows/); assert.equal(tb.townRules.coverageLimitSqFtThisLot, 1750);
  const nd = forLot({ town: "Topsail Beach", state: "NC", district: "R-1", lotWidthFt: 50 }, null); assert.ok(!nd.plans.some((p) => p.coverageNote) && !("coverageLimitSqFtThisLot" in nd.townRules));
  assert.ok(!forLot({ lotWidthFt: 50, lotDepthFt: 100 }, null).plans.some((p) => p.coverageNote)); }
// 1.8.8: plans with nothing to check come first, then by size, and the note counts them.
{ for (const a of [{ town: "Oak Island", state: "NC", district: "R-7", lotWidthFt: 60, lotDepthFt: 125 }, { town: "Topsail Beach", state: "NC", district: "R-1", lotWidthFt: 50, lotDepthFt: 100 }, { lotWidthFt: 60, lotDepthFt: 130 }, { town: "Avon", state: "NC", district: "R-2", lotWidthFt: 60, lotDepthFt: 90 }]) {
    const r = forLot({ ...a, limit: 25 }, null), m = r.plans.map((p) => (p.setbackNote || p.houseSizeNote || p.heightNote || p.coverageNote || (p.garageNote && Number(p.garageNote.match(/leaves (\d+)/)[1]) < 24) ? 1 : 0));
    assert.ok(m.every((x, k) => !k || x >= m[k - 1]), `${JSON.stringify(a)} ${m.join("")}`); const c = Number((r.note.match(/(\d+) of the \d+ ha(?:s|ve) no setback, house size, height, coverage or garage note/) || [])[1]);
    if (m.includes(1) && m.includes(0)) assert.equal(c, m.filter((x) => !x).length, JSON.stringify(a));
    for (const k of [0, 1]) { const s = r.plans.filter((_, j) => m[j] === k).map((p) => p.heatedSqFt); assert.ok(s.every((x, j) => !j || x <= s[j - 1])); } }
  const oa = forLot({ town: "Oak Island", state: "NC", district: "R-7", lotWidthFt: 60, lotDepthFt: 125, minBedrooms: 4, limit: 25 }, null); assert.ok(oa.plans.some((p) => p.heightNote) && oa.plans.some((p) => !p.heightNote), "both kinds are in a full list");
  assert.ok(!/first in the list/.test(forLot({ lotWidthFt: 130, lotDepthFt: 250 }, null).note)); }
// 1.8.8: an optional bath counts toward "at least N baths", the way an optional bedroom does, and every answer says it is a range.
{ const { specsFromStore, search } = await import("../src/worker.js"); const s = (t, ba, oba) => specsFromStore({ h: "x", t, ba, oba }).optionalBathrooms;
  assert.equal(s("A | B | 3,450 Sq Ft | 4-5BR 3.5-4.5BA", "3.5"), 1); assert.equal(s("A | B | 3,089 Sq Ft | 4-5BR 3.5-4BA", 3.5), 0.5); assert.equal(s("A | B | 2BR 1–2BA", 1), 1);
  assert.equal(s("A | B | 3-4BR 4BA", 4), undefined, "a bedroom range is not a bath range"); assert.equal(s("A | B | 4BR 4-5BA", 3), undefined, "the title must start from the store's own count");
  assert.equal(s("A | B | 5BR 4.5BA", 4.5, "1.0"), 1, "the field wins when the store sends it"); assert.equal(s("A | B | 4BR 3.5-4.5BA", 3.5, 0), 0);
  const ranged = PLANS.filter((p) => p.optionalBathrooms); assert.equal(ranged.length, 7);
  for (const p of ranged) { const top = p.bathrooms + p.optionalBathrooms; assert.ok(search({ minBathrooms: top }, null).includes(p)); assert.ok(!search({ minBathrooms: top + 0.5 }, null).includes(p)); }
  const r = (await callTool("search_plans", { minBedrooms: 5, minBathrooms: 4, feature: "reverse living" }, offline)).structuredContent;
  assert.deepEqual(r.plans.map((p) => p.name).sort(), ["Haddie's Hideaway", "Haddie's Hideaway 3000", "Outer Banks Beach House"]); check(SCHEMAS.search_plans, r, "optional baths");
  assert.match(r.plans.find((p) => p.name === "Haddie's Hideaway 3000").why, /4 bedrooms plus 1 optional, 3\.5 to 4 baths/); assert.equal(r.plans.find((p) => p.name === "Haddie's Hideaway").optionalBathrooms, 1);
  assert.ok(!("optionalBathrooms" in r.plans.find((p) => p.name === "Outer Banks Beach House")));
  const near = (await callTool("search_plans", { minBathrooms: 7 }, offline)).structuredContent; assert.match(near.closest[0].missesOn[0], /baths?, you asked for at least 7/);
  const c = JSON.stringify((await callTool("compare_plans", { plans: ["Haddie's Hideaway", "Casa Azul"] }, offline)).structuredContent); assert.match(c, /3\.5 to 4\.5/); }
// 1.8.9: setbacks by the size of the house, on the lots from the review, then every plan against the code's own tables.
{ const at = (o) => forLot({ limit: 25, ...o }, null), has = (r, n) => r.plans.some((p) => p.name === n);
  const kh = at({ lotWidthFt: 60, lotDepthFt: 150, town: "Kitty Hawk", state: "NC", district: "BR-1" }), out = ["Casa Azul", "Haddie's Hideaway", "Haddie's Hideaway ASMU", "Haddie's Hideaway 3000", "The Palm House", "Skipper's Den", "Blue Isle"];
  for (const n of out) assert.ok(PLANS.some((p) => p.name === n) && !has(kh, n), n);
  assert.equal(kh.matches, ownFits("kitty-hawk-nc.br-1", 60, 150, { front: 25, side: 10, rear: 25 })); assert.ok(kh.matches <= fits(40, 100) - out.length, "those seven are not just past the end of a short list");
  assert.match(kh.note, /the setbacks grow with the size of the house/); assert.match(kh.townRules.houseSizeRule, /over 3,000 sq ft \(heated\): each side 12\.5 ft/); check(SCHEMAS.plans_for_lot, JSON.parse(JSON.stringify(kh)), "Kitty Hawk");
  assert.ok(!has(at({ lotWidthFt: 75, lotDepthFt: 200, town: "Kitty Hawk", state: "NC", district: "BR-1" }), "The Upland II"));
  const u = at({ lotWidthFt: 77.5, lotDepthFt: 200, town: "Kitty Hawk", state: "NC", district: "BR-1" }); assert.equal(u.matches, ownFits("kitty-hawk-nc.br-1", 77.5, 200, { front: 25, side: 10, rear: 25 }));
  const own = at({ lotWidthFt: 60, lotDepthFt: 150, sideSetbackFt: 10, town: "Kitty Hawk", state: "NC", district: "BR-1" }); assert.equal(own.matches, fits(40, 100)); assert.match(own.note, /setbacks the buyer gave were used for every plan as given, and setbackNote marks/); assert.doesNotMatch(own.note, /Each larger plan was checked/);
  for (const p of own.plans) { const f = PLANS.find((q) => q.name === p.name), s = ownSet("kitty-hawk-nc.br-1", f, {}).side; assert.equal("setbackNote" in p, s > 10, p.name); if (s > 10) assert.ok(p.setbackNote.includes(`each side ${s} ft where the buyer gave 10 ft. This plan was checked with the buyer's number, so it may not fit`), p.setbackNote); }
  assert.ok(own.plans.concat(own.nearMisses || []).some((p) => p.setbackNote) || own.matches > 25);
  const big = at({ lotWidthFt: 60, lotDepthFt: 150, sideSetbackFt: 10, minBedrooms: 4, town: "Kitty Hawk", state: "NC", district: "BR-1" }); assert.match(big.plans.find((p) => p.name === "Casa Azul").setbackNote, /^At 3,058 heated sq ft the town asks for each side 12\.5 ft where the buyer gave 10 ft\./);
  assert.ok(!at({ lotWidthFt: 80, lotDepthFt: 150, sideSetbackFt: 15, town: "Kitty Hawk", state: "NC", district: "BR-1" }).plans.some((p) => p.setbackNote), "a given side that is enough gets no line");
  // a corner lot in a town with no street-side number: 15 ft, or the side where that is more
  assert.equal(at({ lotWidthFt: 120, lotDepthFt: 120, cornerLot: true, town: "Wrightsville Beach", state: "NC", district: "R-2" }).setbacksUsed.streetSideFt, 30); assert.equal(at({ lotWidthFt: 75, lotDepthFt: 150, cornerLot: true, town: "Kitty Hawk", state: "NC", district: "BR-1" }).setbacksUsed.streetSideFt, 15); assert.equal(at({ lotWidthFt: 75, lotDepthFt: 150, cornerLot: true }).setbacksUsed.streetSideFt, 5);
  for (const [id, town, district] of [["kitty-hawk-nc.br-2", "Kitty Hawk", "BR-2"], ["holden-beach-nc.r-1", "Holden Beach", "R-1"], ["kill-devil-hills-nc.rl", "Kill Devil Hills", "RL"]]) {
    const e = RULES.towns.find((t) => t.id === id);
    for (let W = 48; W <= 110; W += 3.5) for (const D of [110, 131, 150, 175]) {
      const r = at({ lotWidthFt: W, lotDepthFt: D, town, state: "NC", district }), b = r.setbacksUsed; assert.equal(r.matches, ownFits(id, W, D, { front: b.frontFt, side: b.sideFt, rear: b.rearFt }), `${id} ${W} by ${D}`);
      for (const p of [...r.plans, ...(r.nearMisses || [])]) { const f = PLANS.find((q) => q.name === p.name), x = ownSet(id, f, { front: b.frontFt, side: b.sideFt, rear: b.rearFt }), noTotal = e.main_house.size_rule.basis === "total" && !f.totalSqFt;
        assert.equal("setbackNote" in p, noTotal || x.side !== b.sideFt || x.front !== b.frontFt, `${id} ${p.name}`); if (p.setbackNote && !noTotal) assert.match(p.setbackNote, new RegExp(`each side ${String(x.side).replace(".", "\\.")} ft`)); assert.doesNotMatch(p.setbackNote || "", /will pass|approved|complies/); }
    } }
  const hb = at({ lotWidthFt: 60, lotDepthFt: 131, minBedrooms: 4, town: "Holden Beach", state: "NC", district: "R-1" }), h3 = hb.plans.find((p) => p.name === "Haddie's Hideaway 3000");
  assert.match(h3.setbackNote, /^At 5,282 total sq ft the town asks for front 35 ft, rear 30 ft, each side 10 ft, and this plan was checked with that\./); assert.match(h3.coverageNote, /1,572 sq ft the town's coverage limit gives on this lot for a house this size \(20%/); assert.match(h3.why, /with 3 ft of width and no depth to spare/);
  assert.match(setbackNote(PLANS.find((p) => p.name === "Haddie's Hideaway"), RULES.towns.find((t) => t.id === "holden-beach-nc.r-1"), {}), /largest house the town allows in R-1 is 6,000 sq ft, and this plan lists 6,541 total/);
  const co = at({ lotWidthFt: 70, lotDepthFt: 150, cornerLot: true, town: "Kitty Hawk", state: "NC", district: "BR-1" }); assert.ok(co.plans.every((p) => { const f = PLANS.find((q) => q.name === p.name); return f.widthFt <= 70 - 2 * ownSet("kitty-hawk-nc.br-1", f, {}).side + TOL; }), "a corner lot takes the wider side on both sides when neither was given");
  // Wrightsville Beach R-2: 15 ft, 15 more for each additional 50 ft of frontage, counted from 70 ft.
  for (const [W, s] of [[70, 15], [119.9, 15], [120, 30], [169, 30], [170, 45]]) assert.equal(at({ lotWidthFt: W, lotDepthFt: 120, town: "Wrightsville Beach", state: "NC", district: "R-2" }).setbacksUsed.sideFt, s, String(W));
  const wb = at({ lotWidthFt: 120, lotDepthFt: 120, town: "Wrightsville Beach", state: "NC", district: "R-2" }); assert.equal(wb.matches, fits(60, 90)); assert.match(wb.note, /does not say where the count starts/); assert.match(wb.townRules.sideRule, /counted here from 70 ft/);
  assert.equal(at({ lotWidthFt: 120, lotDepthFt: 120, town: "Wrightsville Beach", state: "NC", district: "R-1" }).setbacksUsed.sideFt, 15);
  // The link says which setbacks the buyer gave, and nothing more.
  const ty = (o) => new URL(at(o).lotFitPage).searchParams.get("ty");
  assert.equal(ty({ lotWidthFt: 60, lotDepthFt: 125, town: "Oak Island", state: "NC" }), "0"); assert.equal(ty({ lotWidthFt: 60, lotDepthFt: 125, town: "Oak Island", state: "NC", district: "R-7" }), "0"); assert.equal(ty({ lotWidthFt: 60, lotDepthFt: 125, sideSetbackFt: 9 }), "s"); assert.equal(ty({ lotWidthFt: 60, lotDepthFt: 125, sideSetbackFt: 9, frontSetbackFt: 20, rearSetbackFt: 15, cornerLot: true, streetSideSetbackFt: 12 }), "f.r.s.ss"); assert.equal(ty({ lotWidthFt: 60, frontSetbackFt: 25 }), "f"); }
// 1.8.10, after the Codex review of the live server: the front and rear with no depth, raised plans without a flood zone, the street side the
// buyer gave, the no-room message on a corner lot, and the Kure Beach exceptions.
{ const at = (o) => forLot({ limit: 25, ...o }, null), q = (r) => new URL(r.lotFitPage).searchParams, oak = { lotWidthFt: 60, town: "Oak Island", state: "NC", district: "R-7" };
  for (const [o, f, r, ty] of [[{ frontSetbackFt: 35, rearSetbackFt: 30 }, "35", "30", "f.r"], [{ frontSetbackFt: 35 }, "35", null, "f"], [{ rearSetbackFt: 30 }, null, "30", "r"], [{ frontSetbackFt: 0 }, "0", null, "f"], [{ frontSetbackFt: 25, rearSetbackFt: 20 }, "25", "20", "f.r"], [{}, null, null, "0"]]) {
    const x = at({ ...oak, ...o }), p = q(x); assert.equal(p.get("f"), f); assert.equal(p.get("r"), r); assert.equal(p.get("ty"), ty); assert.equal(p.get("d"), null); assert.match(x.buildableArea, /depth not checked/); assert.equal(/Only the width was checked/.test(x.note), ty !== "0"); assert.equal(x.setbacksUsed.frontFt, undefined); check(SCHEMAS.plans_for_lot, JSON.parse(JSON.stringify(x)), "width only"); }
  assert.equal(at({ ...oak, lotDepthFt: 125, frontSetbackFt: 35, rearSetbackFt: 30 }).matches, 24);
  const up = at({ lotWidthFt: 50, lotDepthFt: 100, elevated: true, town: "Topsail Beach", state: "NC", district: "R-1" }); assert.equal(q(up).get("fd"), "raised"); assert.equal(q(up).get("fz"), null);
  const kh = { lotWidthFt: 60, lotDepthFt: 150, cornerLot: true, minBedrooms: 5, town: "Kitty Hawk", state: "NC", district: "BR-1" }, bi = (o) => at({ ...kh, ...o }).plans.find((p) => p.name === "Blue Isle");
  assert.match(bi({ streetSideSetbackFt: 5 }).setbackNote, /each side 15 ft, and this plan was checked with that on the side away from the street\..*The street side was checked at the 5 ft the buyer gave\. Ask the town what the street side needs\./);
  assert.match(at({ ...kh, streetSideSetbackFt: 5 }).note, /The setbacks the buyer gave were used for every plan as given/);
  assert.match(bi({ lotWidthFt: 70, streetSideSetbackFt: 15 }).setbackNote, /and this plan was checked with that\. Ask/);
  assert.match(bi({ sideSetbackFt: 15, streetSideSetbackFt: 5 }).setbackNote, /^At 3,699 heated sq ft the town asks for each side 15 ft\. The street side was checked at the 5 ft/);
  assert.match(at({ ...oak, lotWidthFt: 17, lotDepthFt: 160, cornerLot: true }).error, /side 8 ft, street side 10 ft, front 25 ft/); assert.match(at({ lotWidthFt: 9 }).error, /side 5 ft each/);
  assert.match(at({ ...oak, lotDepthFt: 125, streetSideSetbackFt: 12 }).note, /streetSideSetbackFt was not used, because cornerLot is not set/);
  for (const d of ["RA-1", "RA-1A", "RA-2", "RA-2A", "RA-3", "RA-3A", "RA-4"]) { const t = at({ lotWidthFt: 50, lotDepthFt: 100, town: "Kure Beach", state: "NC", district: d }).townRules; assert.match(t.coverageBasis, /fire district are excepted/); assert.match(t.floodMinimum, /at least 1 ft above the highest ground/); assert.match(t.notes, /15\.36\.030.*50% of the front setback.*15\.36\.060/); assert.equal(t.setbacks.cornerSideFt, d === "RA-1" ? 20 : 10); } }
// 1.8.11, second Codex review: the Kure Beach coverage number carries its condition, and Topsail Beach plans under the listed smallest house get a note.
{ const at = (o) => forLot({ limit: 25, ...o }, null), kb = at({ lotWidthFt: 50, lotDepthFt: 100, town: "Kure Beach", state: "NC", district: "RA-2" });
  assert.equal(kb.townRules.coverageLimitSqFtThisLot, 3250); assert.match(kb.townRules.coverageLimitCondition, /Only where the 65% limit applies/); check(SCHEMAS.plans_for_lot, JSON.parse(JSON.stringify(kb)), "Kure Beach");
  for (const W of [60, 70]) for (const p of at({ lotWidthFt: W, lotDepthFt: 90, town: "Kure Beach", state: "NC", district: "RA-2" }).plans) if (p.coverageNote) assert.match(p.coverageNote, /on this lot, if the limit applies \(65%/);
  const tb = at({ lotWidthFt: 50, lotDepthFt: 100, town: "Topsail Beach", state: "NC", district: "R-1" }); assert.equal(tb.matches, 43); assert.equal(tb.townRules.minHouseSqFt, 1200); check(SCHEMAS.plans_for_lot, JSON.parse(JSON.stringify(tb)), "Topsail Beach");
  for (const p of tb.plans) assert.equal("houseSizeNote" in p, p.heatedSqFt > 0 && p.heatedSqFt < 1200 && !PLANS.find((x) => x.name === p.name).garageADU, p.name);
  assert.match(tb.note, /are smaller than the smallest house the town.s code lists, 1,200 sq ft/); assert.equal(at({ lotWidthFt: 60, lotDepthFt: 125, town: "Oak Island", state: "NC", district: "R-7" }).plans.some((p) => p.houseSizeNote), false); }
// 1.8.12, the Gemini Neon review: the smallest house number is not put on garage apartments, Folly Beach says what applies in X zones, and Currituck links open.
{ const at = (o) => forLot({ limit: 25, ...o }, null), ga = at({ lotWidthFt: 50, lotDepthFt: 100, town: "Topsail Beach", state: "NC", district: "R-1" });
  assert.match(ga.note, /\b5 of the 43 plans that fit the setbacks are smaller than the smallest house the town.s code lists/); assert.match(ga.note, /\b11 of the 43 have no setback, house size/);
  const fo = at({ lotWidthFt: 70, lotDepthFt: 120, town: "Folly Beach", state: "SC", district: "RSF" }).townRules; assert.equal(fo.freeboardFt, 4); assert.match(fo.floodMinimum, /4 ft above the highest ground beside the building.*X and shaded X zones.*ask the city/);
  const cu = at({ lotWidthFt: 100, lotDepthFt: 200, town: "Corolla", state: "NC", district: "SFO" }).townRules; for (const u of [cu.sourceUrl, cu.floodSourceUrl]) assert.equal(u, "https://currituckcountync.gov/unified-development-ordinance/"); assert.match(cu.notes, /major arterial street the setback is 50 ft/); }
// 1.8.12: the largest house by lot size. Folly Beach's own four worked examples, the ceilings and floors, Duck's table, and every plan over the number carries the line.
{ const { maxHouseSqFt } = await import("../src/towns.js"); const { readFileSync } = await import("node:fs"); const R = JSON.parse(readFileSync(new URL("../src/town-rules.json", import.meta.url), "utf8")).towns, m = (id) => R.find((t) => t.id === id).main_house;
  for (const [w, d, x] of [[75, 100, 3300], [105, 100, 3600], [125, 100, 3800], [195, 100, 4500], [300, 100, 4500]]) assert.equal(maxHouseSqFt(m("folly-beach-sc.rsf"), w, d), x);
  for (const [w, d, x] of [[50, 100, 3200], [100, 100, 4000], [200, 100, 7000]]) assert.equal(maxHouseSqFt(m("isle-of-palms-sc.sr-1"), w, d), x);
  for (const [w, d, x] of [[40, 100, 2000], [75, 100, 3000], [120, 100, 4000]]) assert.equal(maxHouseSqFt(m("pawleys-island-sc.r-1"), w, d), x);
  for (const [w, d, x] of [[90, 111, 3500], [100, 100, 4000], [100, 150, 5000], [100, 200, 7000], [100, 250, 8000], [100, 300, 9000]]) assert.equal(maxHouseSqFt(m("duck-nc.rs-1"), w, d), x);
  assert.equal(maxHouseSqFt(m("ocean-isle-beach-nc.r-1"), 50, 100), 2500); assert.equal(maxHouseSqFt(m("wrightsville-beach-nc.r-1"), 50, 100), 3500); assert.equal(maxHouseSqFt(m("folly-beach-sc.rsf"), 75), undefined); assert.equal(maxHouseSqFt(m("oak-island-nc.r-7"), 75, 100), undefined);
  let marks = 0; for (const e of R.filter((t) => t.main_house.house_max_rule)) for (const [W, D] of [[60, 100], [75, 110], [80, 150]]) { const r = forLot({ limit: 25, lotWidthFt: W, lotDepthFt: D, town: e.town, state: e.state, district: e.district }, null); if (r.error) continue; check(SCHEMAS.plans_for_lot, JSON.parse(JSON.stringify(r)), e.id);
    const lim = maxHouseSqFt(e.main_house, W, D); assert.equal(r.townRules.maxHouseSqFtThisLot, lim, e.id); assert.ok(r.townRules.maxHouseRule); for (const p of r.plans) { assert.equal("houseSizeNote" in p, p.heatedSqFt > lim, `${e.id} ${p.name}`); if (p.houseSizeNote) { marks++; assert.match(p.houseSizeNote, /largest house on a lot this size/); } } if (r.plans.some((p) => p.houseSizeNote)) assert.match(r.note, /larger than the largest house the town allows on a lot this size/); }
  assert.ok(marks >= 5, String(marks)); const nd = forLot({ lotWidthFt: 75, town: "Folly Beach", state: "SC", district: "RSF", limit: 25 }, null); assert.ok(!nd.plans.some((p) => p.houseSizeNote) && !("maxHouseSqFtThisLot" in nd.townRules)); }
// The LobeHub manifest repeats every tool's description and inputs; keep it in step.
{ const { readFileSync } = await import("node:fs"); const l = JSON.parse(readFileSync(new URL("../lhm.plugin.json", import.meta.url), "utf8")); const tl = (await handle({ jsonrpc: "2.0", id: 1, method: "tools/list" })).result.tools;
  for (const x of tl) { const y = l.tools.find((q) => q.name === x.name); assert.ok(y, x.name); assert.equal(y.description, x.description, `lhm.plugin.json ${x.name}`); assert.deepEqual(y.inputSchema || y.parameters, x.inputSchema, x.name); } }
console.log("1.8.3 THROUGH 1.8.12 TOWN TESTS PASSED");
