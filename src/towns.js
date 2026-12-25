// Town zoning numbers for plans_for_lot (1.8.3). src/town-rules.json is a copy of town_rules.json in the
// Atlas Design Studio market folder: published numbers for single-family districts in NC and SC beach towns,
// each with its source link and the date it was read. A first screen, never a zoning decision.
import RULES from "./town-rules.json" with { type: "json" };

const townKey = (s) => String(s ?? "").toLowerCase().replace(/['\u2019]/g, "").replace(/\b(?:north carolina|south carolina|nc|sc|town of|city of)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
const districtKey = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "");
const NAMES = [...new Set(RULES.towns.map((t) => `${t.town}, ${t.state}`))];
export const townNames = () => NAMES;
export const RULES_READ = RULES.read_date;

// The entry for a town and district. With no district, or one that is not on file, the town's first listed district is used and named.
export function findTownRule(town, district) {
  const want = townKey(town);
  if (!want) return null;
  const all = RULES.towns.filter((t) => townKey(t.town) === want);
  if (!all.length) return { found: false, asked: String(town).slice(0, 80) };
  const d = districtKey(district);
  const hit = d ? all.find((t) => districtKey(t.district) === d) : undefined;
  return { found: true, entry: hit || all[0], districts: all.map((t) => t.district), districtAssumed: !hit && all.length > 1, districtNotOnFile: d && !hit ? String(district).slice(0, 40) : undefined };
}

// Each side setback. Folly Beach gives a share of the lot width between two limits; Sullivan's Island gives none.
export function sideFromRule(m, lotWidthFt) {
  if (m.side_ft != null) return m.side_ft;
  const r = m.side_rule;
  if (r && lotWidthFt > 0) return Math.round(Math.max(r.min_ft, Math.min(r.max_ft, (lotWidthFt * r.pct_of_lot_width) / 100)) * 10) / 10;
  return undefined;
}

const ridgeFt = (s) => { const m = String(s ?? "").match(/(\d+(?:\.\d+)?)\s*(?:'|ft|feet)?\s*-?\s*(?:(\d+(?:\.\d+)?)\s*(?:"|in)?)?/); return m ? Number(m[1]) + (m[2] ? Number(m[2]) / 12 : 0) : undefined; };

// A line for a plan whose listed ridge height is over the town's limit as drawn. Nothing is said where the town
// measures from above the ground, or where the plan or the town gives no height. It never says a plan passes.
export function heightNote(plan, entry) {
  const m = entry?.main_house;
  if (!m || m.max_height_ft == null || m.height_basis === "above_ground") return undefined;
  const ridge = ridgeFt(plan.maxRidgeHeight);
  if (!(ridge > m.max_height_ft + 1e-6)) return undefined;
  return `Listed ridge height ${plan.maxRidgeHeight} as drawn is over ${entry.town}'s ${m.max_height_ft} ft limit for ${entry.district}${m.max_height_ve_ft ? ` (${m.max_height_ve_ft} ft in a VE flood zone)` : ""}. The two may be measured from different points, and a different foundation changes the height. Check with the town.`;
}

const drop = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ""));

// What plans_for_lot reports about the town.
export function townReport(found, lotWidthFt) {
  if (!found) return undefined;
  if (!found.found) return { found: false, asked: found.asked, townsOnFile: NAMES, note: "No rules are on file for this town, so the setbacks used are the buyer's or the defaults. Ask the town's zoning office for the real ones." };
  const e = found.entry, m = e.main_house, f = e.flood;
  return drop({
    found: true, town: `${e.town}, ${e.state}`, county: e.county, district: e.district, districtName: e.district_name,
    districtAssumed: found.districtAssumed || undefined, districtNotOnFile: found.districtNotOnFile,
    otherDistricts: found.districts.length > 1 ? found.districts.filter((x) => x !== e.district) : undefined,
    setbacks: drop({ frontFt: m.front_ft, sideFt: sideFromRule(m, lotWidthFt), rearFt: m.rear_ft, cornerSideFt: m.corner_side_ft }),
    sideRule: m.side_rule_text || (m.side_rule ? `${m.side_rule.pct_of_lot_width}% of the lot width, no less than ${m.side_rule.min_ft} ft and no more than ${m.side_rule.max_ft} ft` : undefined),
    maxHeightFt: m.max_height_ft, maxHeightVeZoneFt: m.max_height_ve_ft, maxHeightXZoneFt: m.max_height_x_zone_ft,
    heightMeasuredFrom: m.height_measured_from, heightBasis: m.height_basis,
    maxCoveragePct: m.max_coverage_pct, coverageBasis: m.coverage_basis, maxImperviousPct: m.max_impervious_pct,
    minLotWidthFt: m.min_lot_width_ft, minLotSqFt: m.min_lot_sqft,
    freeboardFt: f.freeboard_ft, floodNotes: f.v_zone_notes,
    notes: e.notes, sourceUrl: e.source_url, sourceNote: e.source_note, readDate: e.read_date,
    confirm: `These are ${e.town}'s published numbers for the ${e.district} district, read on ${e.read_date}. They are not a zoning decision. Confirm them with the town before buying.`,
  });
}
