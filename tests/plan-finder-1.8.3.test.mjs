// Version 1.8.3: plans_for_lot takes a town and district and applies the town's published zoning numbers
// (src/town-rules.json), returning the values used with their source link and the date they were read.
import assert from "node:assert/strict";
import { callTool, handle, _setLive, _setPlans } from "../src/worker.js";
import { SCHEMAS } from "../src/schemas.js";
import { findTownRule, townNames } from "../src/towns.js";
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
const fits = (bw, bd) => PLANS.filter((p) => p.widthFt <= bw && (bd === undefined || p.depthFt <= bd)).length;

// The data file: every entry names its source and the date it was read.
assert.equal(townNames().length, 13);
for (const t of RULES.towns) {
  assert.match(t.source_url, /^https:\/\//, t.id); assert.match(t.read_date, /^\d{4}-\d{2}-\d{2}$/, t.id);
  for (const k of ["front_ft", "side_ft", "rear_ft", "max_height_ft"]) assert.ok(t.main_house[k] === null || typeof t.main_house[k] === "number", `${t.id} ${k}`);
}
assert.ok(!/\u2014/.test(JSON.stringify(RULES)), "no em dashes in the rules");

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

// Oak Island with no district: R-7 is used and named, and the town's numbers fill all three setbacks.
const oak = await lot({ lotWidthFt: 60, lotDepthFt: 125, town: "Oak Island, NC", limit: 25 });
assert.deepEqual(oak.setbacksUsed, { sideFt: 8, frontFt: 25, rearFt: 20, assumed: [], fromTown: ["side", "front", "rear"] });
assert.equal(oak.matches, fits(44, 80));
const tr = oak.townRules;
assert.equal(tr.found, true); assert.equal(tr.town, "Oak Island, NC"); assert.equal(tr.district, "R-7"); assert.equal(tr.districtAssumed, true);
assert.deepEqual(tr.otherDistricts, ["R-9", "R-6", "R-20"]);
assert.deepEqual(tr.setbacks, { frontFt: 25, sideFt: 8, rearFt: 20, cornerSideFt: 10 });
assert.equal(tr.maxHeightFt, 35); assert.equal(tr.maxHeightVeZoneFt, 41); assert.match(tr.heightMeasuredFrom, /four corners/); assert.equal(tr.heightBasis, "ground");
assert.equal(tr.maxCoveragePct, 45); assert.equal(tr.freeboardFt, 1); assert.match(tr.floodNotes, /V-Zone Certificate/);
assert.equal(tr.sourceUrl, "https://www.zoneomics.com/code/oak-island-NC/chapter_8"); assert.equal(tr.readDate, "2026-12-25");
assert.match(tr.confirm, /not a zoning decision/i); assert.match(oak.note, /confirm with the town/); assert.match(oak.note, /No district was given, so R-7 was used/);
assert.match(oak.lotFitPage, /[?&]tn=oak-island-nc\.r-7/); assert.match(oak.lotFitPage, /[?&]s=8/);
check(SCHEMAS.plans_for_lot, oak, "plans_for_lot");
// Height: a note on every listed plan over 35 ft as drawn, and on no other.
for (const p of oak.plans) {
  const spec = PLANS.find((x) => x.name === p.name), over = ridge(spec.maxRidgeHeight) > 35;
  assert.equal("heightNote" in p, over, `${p.name} ${spec.maxRidgeHeight}`);
  if (over) assert.match(p.heightNote, /over Oak Island's 35 ft limit for R-7 \(41 ft in a VE flood zone\)/);
}
assert.ok(oak.plans.some((p) => p.heightNote) && oak.plans.some((p) => !p.heightNote), "both kinds are in the list");
assert.ok(!/\b(?:passes|will pass|complies|compliant|approved|meets the code)\b/i.test(JSON.stringify(oak)), "never says a plan passes");

// The buyer's own numbers win over the town's.
const own = await lot({ lotWidthFt: 60, lotDepthFt: 125, town: "oak island", district: "R-7", sideSetbackFt: 10 });
assert.deepEqual(own.setbacksUsed, { sideFt: 10, frontFt: 25, rearFt: 20, assumed: [], fromTown: ["front", "rear"] });
assert.ok(!own.townRules.districtAssumed && !/No district was given/.test(own.note));
// A named district, written loosely.
const r20 = await lot({ lotWidthFt: 120, lotDepthFt: 200, town: "Town of Oak Island", district: "r20" });
assert.deepEqual([r20.setbacksUsed.frontFt, r20.setbacksUsed.sideFt, r20.setbacksUsed.rearFt], [30, 10, 15]); assert.equal(r20.townRules.district, "R-20");
// A district that is not on file: the first one is used and the answer says so.
const odd = await lot({ lotWidthFt: 60, lotDepthFt: 125, town: "Oak Island", district: "CB" });
assert.equal(odd.townRules.district, "R-7"); assert.equal(odd.townRules.districtNotOnFile, "CB"); assert.equal(odd.townRules.districtAssumed, true);

// Folly Beach: the side setback is worked out from the lot width, and height is not compared.
const f70 = await lot({ lotWidthFt: 70, lotDepthFt: 150, town: "Folly Beach SC", limit: 25 });
assert.deepEqual(f70.setbacksUsed, { sideFt: 10, frontFt: 10, rearFt: 10, assumed: [], fromTown: ["side", "front", "rear"] });
assert.equal((await lot({ lotWidthFt: 50, lotDepthFt: 150, town: "Folly Beach" })).setbacksUsed.sideFt, 7.2);
assert.equal((await lot({ lotWidthFt: 30, lotDepthFt: 150, town: "Folly Beach" })).setbacksUsed.sideFt, 5);
assert.match(f70.townRules.sideRule, /14\.3% of the lot width/); assert.equal(f70.townRules.heightBasis, "above_ground"); assert.equal(f70.townRules.freeboardFt, 4);
assert.ok(f70.plans.every((p) => !("heightNote" in p)), "no height note where the town measures from above the ground");
assert.ok(!f70.townRules.districtAssumed, "one district, nothing assumed");

// Sullivan's Island has no single side number, Topsail Beach R-2 no rear number: those stay assumed.
const si = await lot({ lotWidthFt: 110, lotDepthFt: 200, town: "Sullivans Island" });
assert.deepEqual(si.setbacksUsed, { sideFt: 5, frontFt: 25, rearFt: 25, assumed: ["side"], fromTown: ["front", "rear"] }); assert.match(si.townRules.sideRule, /together at least 40 ft/);
const ts = await lot({ lotWidthFt: 50, lotDepthFt: 150, town: "Topsail Beach", district: "R-2" });
assert.deepEqual(ts.setbacksUsed, { sideFt: 5, frontFt: 7.5, rearFt: 15, assumed: ["rear"], fromTown: ["side", "front"] });
// Width only.
const wide = await lot({ lotWidthFt: 50, town: "Surf City, NC" });
assert.deepEqual(wide.setbacksUsed, { sideFt: 7.5, assumed: [], fromTown: ["side"] }); assert.equal(wide.matches, fits(35)); assert.equal(wide.townRules.maxHeightFt, 48);

// A town that is not on file changes nothing but says so.
const none = await lot({ lotWidthFt: 60, lotDepthFt: 125, town: "Asheville" });
assert.deepEqual(none.setbacksUsed, plain.setbacksUsed); assert.equal(none.matches, plain.matches);
assert.equal(none.townRules.found, false); assert.equal(none.townRules.townsOnFile.length, 13); assert.match(none.note, /No rules are on file for Asheville/);
assert.ok(!/[?&]tn=/.test(none.lotFitPage)); check(SCHEMAS.plans_for_lot, none, "plans_for_lot");
assert.equal(findTownRule("", "R-7"), null);

// Every town and district answers, fits the schema and matches a separate count.
for (const t of RULES.towns) {
  const W = 80, D = 160, r = await lot({ lotWidthFt: W, lotDepthFt: D, town: `${t.town}, ${t.state}`, district: t.district, limit: 25 });
  check(SCHEMAS.plans_for_lot, r, t.id);
  const m = t.main_house, rule = m.side_rule, side = m.side_ft ?? (rule ? Math.round(Math.max(rule.min_ft, Math.min(rule.max_ft, W * rule.pct_of_lot_width / 100)) * 10) / 10 : 5);
  assert.equal(r.matches, fits(W - 2 * side, D - (m.front_ft ?? 20) - (m.rear_ft ?? 15)), t.id);
  assert.equal(r.townRules.district, t.district, t.id); assert.equal(r.townRules.sourceUrl, t.source_url, t.id); assert.equal(r.townRules.readDate, t.read_date, t.id);
  assert.deepEqual(JSON.parse((await raw({ lotWidthFt: W, lotDepthFt: D, town: t.town, district: t.district, limit: 25 })).content[0].text).townRules, r.townRules, "the text block says the same thing");
}
// Setbacks that leave nothing still read as an error, with the town's numbers named.
const tiny = await raw({ lotWidthFt: 20, lotDepthFt: 40, town: "Wrightsville Beach" });
assert.equal(tiny.isError, true); assert.match(tiny.content[0].text, /side 15 ft each, front 15 ft, rear 15 ft/);
console.warn = warn;
console.log("1.8.3 TESTS PASSED");
