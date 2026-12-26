// Town zoning numbers for plans_for_lot (1.8.3, revised through 1.8.9). src/town-rules.json is a copy of town_rules.json in the
// Atlas Design Studio market folder: published numbers for single-family districts in NC and SC beach towns,
// each read from the town's own published code, with the link to that section and the date it was read.
// A first screen, never a zoning decision.
// 1.8.4: the district is needed. 1.8.5: the state is matched; rear setbacks given as a share of the lot depth.
// 1.8.6, after an independent review: a state that cannot be read, or that disagrees with the town text, applies nothing;
// every US state is known; side rules that depend only on the lot width are worked out (and rounded up);
// analytics get a name from a fixed list, never typed text.
// 1.8.8: fixed minimum flood heights, foundation rules, a height limit for flood areas, how current each town's online code
// is and what is known of later changes; county entries say county everywhere.
// 1.8.9, after a second independent review: setbacks that depend on the size of the house (Kitty Hawk, Holden Beach R-1, Kill Devil
// Hills RL) are worked out for each plan, and the Wrightsville Beach R-2 sides grow on lots of 120 ft and wider.
import RULES from "./town-rules.json" with { type: "json" };

const STATES = { alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA", colorado: "CO", connecticut: "CT", delaware: "DE", florida: "FL", georgia: "GA", hawaii: "HI", idaho: "ID", illinois: "IL", indiana: "IN", iowa: "IA", kansas: "KS", kentucky: "KY", louisiana: "LA", maine: "ME", maryland: "MD", massachusetts: "MA", michigan: "MI", minnesota: "MN", mississippi: "MS", missouri: "MO", montana: "MT", nebraska: "NE", nevada: "NV", "new hampshire": "NH", "new jersey": "NJ", "new mexico": "NM", "new york": "NY", "north carolina": "NC", "north dakota": "ND", ohio: "OH", oklahoma: "OK", oregon: "OR", pennsylvania: "PA", "rhode island": "RI", "south carolina": "SC", "south dakota": "SD", tennessee: "TN", texas: "TX", utah: "UT", vermont: "VT", virginia: "VA", washington: "WA", "west virginia": "WV", wisconsin: "WI", wyoming: "WY", "district of columbia": "DC" };
const CODES = new Set(Object.values(STATES));
const NAMES_LONGEST_FIRST = Object.keys(STATES).sort((a, b) => b.length - a.length);
const clean = (s) => String(s ?? "").toLowerCase().replace(/[\u2018\u2019'`]/g, "").replace(/[.()]/g, " ").replace(/\s+/g, " ").trim();
// Takes the zip, the country and the state off the end of a place as typed. Returns what is left and the state code, if one was read.
function peel(text) {
  let t = clean(text);
  t = t.replace(/[\s,]*\b\d{5}(?:-\d{4})?$/, "").replace(/[\s,]+$/, "");
  t = t.replace(/(?:^|[\s,]+)(?:usa|u s a|united states(?: of america)?)$/, "").replace(/[\s,]+$/, "");
  t = t.replace(/\b(?:s|so|sth)\s+(carolina|dakota)$/, "south $1").replace(/\b(?:n|no|nth)\s+(carolina|dakota)$/, "north $1").replace(/\bw\s+virginia$/, "west virginia");
  for (const name of NAMES_LONGEST_FIRST) {
    if (t === name || t.endsWith(" " + name) || t.endsWith("," + name)) return { rest: t.slice(0, t.length - name.length).replace(/[\s,]+$/, ""), state: STATES[name] };
  }
  const m = t.match(/(?:^|[\s,])([a-z]) ?([a-z])$/);
  if (m && CODES.has((m[1] + m[2]).toUpperCase())) return { rest: t.slice(0, m.index).replace(/[\s,]+$/, ""), state: (m[1] + m[2]).toUpperCase() };
  return { rest: t, state: undefined };
}
// The state in a state field: a code, a name, with or without spaces, zip or country. Undefined if it cannot be read.
export function stateOf(s) {
  const p = peel(s);
  if (p.state && !p.rest) return p.state;
  const squeezed = clean(s).replace(/[^a-z]/g, "");
  const hit = Object.keys(STATES).find((name) => name.replace(/ /g, "") === squeezed);
  return hit ? STATES[hit] : undefined;
}
// The state at the end of a town as typed ("Oak Island, SC", "Oak Island South Carolina 29401").
export const stateInTown = (town) => { const p = peel(town); return p.rest ? p.state : undefined; };
const townKey = (s) => {
  const p = peel(s);
  const t = (p.rest || clean(s)).replace(/\b(?:town of|city of|village of)\b/g, " ");
  return t.replace(/[^a-z0-9]+/g, " ").trim();
};
const districtKey = (s) => String(s ?? "").toLowerCase().replace(/\b(?:zoning|zone|district)\b/g, " ").replace(/[^a-z0-9]+/g, "");
const NAMES = [...new Set(RULES.towns.map((t) => `${t.town}, ${t.state}`))];
export const townNames = () => NAMES;
export const RULES_READ = RULES.read_date;
// 1.8.7: an entry may list places it covers (a county's villages), so a buyer who names the village finds the county's entry.
const placeKey = (x) => clean(x).replace(/[^a-z0-9]+/g, " ").trim();
const byTown = (want) => RULES.towns.filter((t) => { const k = townKey(t.town); return k === want || k === want + " beach" || (t.places || []).some((x) => placeKey(x) === want); });
// A county entry says "county" where a town entry says "town".
export const gv = (text, e) => (e && e.government === "county" ? text.replace(/\b(the|The) town\b/g, "$1 county").replace(/\bno town setbacks\b/g, "no county setbacks") : text);

// The entry for a town and district. The district is always needed, even where one is on file, because a town can have
// other districts that are not on file. Nothing is applied when: the town is not on file; the state does not match the
// town on file; a state was typed that cannot be read; the state field and the town text name different states; no
// district was given or it is not on file; or the entry is for a different lot width.
export function findTownRule(town, district, state, lotWidthFt) {
  const want = townKey(town);
  if (!want) return null;
  const asked = String(town).slice(0, 80);
  const byName = byTown(want);
  if (!byName.length) return { found: false, asked };
  const onFileIn = [...new Set(byName.map((t) => t.state))], townName = byName[0].town;
  const typed = String(state ?? "").trim(), fromField = typed ? stateOf(typed) : undefined, fromTown = stateInTown(town);
  if (typed && !fromField) return { found: false, asked, stateUnread: true, townName, onFileIn };
  if (fromField && fromTown && fromField !== fromTown) return { found: false, asked, stateConflict: true, townName, onFileIn, states: [fromTown, fromField] };
  const st = fromField || fromTown;
  const all = st ? byName.filter((t) => t.state === st) : byName;
  if (!all.length) return { found: false, asked, stateMismatch: true, townName, askedState: st, onFileIn };
  const d = districtKey(district);
  const hit = d ? all.find((t) => districtKey(t.district) === d) : undefined;
  const range = hit?.main_house.applies_lot_width, W = Number(lotWidthFt);
  const wrongWidth = hit && range && W > 0 && ((range.under_ft != null && W >= range.under_ft) || (range.at_least_ft != null && W < range.at_least_ft));
  const base = { found: true, all, districts: all.map((t) => t.district), stateAssumed: st ? undefined : all[0].state };
  if (wrongWidth) return { ...base, entry: null, widthMismatch: { district: hit.district, lotWidthFt: W, ...range } };
  return { ...base, entry: hit || null, districtNotOnFile: d && !hit ? String(district).slice(0, 40) : undefined };
}

// What analytics may keep about the town asked for. Every value comes from a fixed list: the town on file, or one of the
// coastal places below that people are likely to ask about, or just "unlisted" with the state. Typed text is never kept.
const PLACES = { NC: ["Sunset Beach", "Caswell Beach", "Bald Head Island", "Southport", "Calabash", "Wilmington", "Figure Eight Island", "Hampstead", "Sneads Ferry", "Swansboro", "Cape Carteret", "Morehead City", "Beaufort", "Harkers Island", "Ocracoke", "Hatteras", "Frisco", "Buxton", "Avon", "Salvo", "Waves", "Rodanthe", "Manteo", "Corolla", "Carova", "Currituck", "Elizabeth City", "Edenton", "New Bern", "Oriental"],
  SC: ["Myrtle Beach", "Garden City", "Garden City Beach", "Murrells Inlet", "Litchfield Beach", "Litchfield", "Georgetown", "McClellanville", "Awendaw", "Mount Pleasant", "Charleston", "James Island", "Johns Island", "Kiawah Island", "Seabrook Island", "Wadmalaw Island", "Edisto Island", "Beaufort", "Port Royal", "Harbor Island", "Hunting Island", "Fripp Island", "Bluffton", "Hilton Head Island", "Hilton Head", "Daufuskie Island", "Cherry Grove", "Little River", "Briarcliffe Acres"] };
const PLACE_KEYS = Object.entries(PLACES).flatMap(([st, list]) => list.map((name) => ({ key: clean(name).replace(/[^a-z0-9]+/g, " "), name, st })));
export function regionLabel(town, state) {
  const want = townKey(town);
  if (!want) return undefined;
  const typed = String(state ?? "").trim(), st = (typed ? stateOf(typed) : undefined) || stateInTown(town);
  const onFile = byTown(want);
  if (onFile.length) {
    const here = st ? onFile.filter((t) => t.state === st) : onFile;
    return here.length ? `${here[0].town}, ${here[0].state}` : `${onFile[0].town}, ${st} (not on file)`;
  }
  const place = PLACE_KEYS.filter((p) => p.key === want && (!st || p.st === st));
  if (place.length === 1 || (place.length > 1 && st)) return `unlisted: ${place[0].name}, ${place[0].st}`;
  return st ? `unlisted, ${st}` : "unlisted";
}

// 1.8.8: districts that give smaller lots their own setbacks (Isle of Palms SR-1 and SR-2, Kill Devil Hills RL). The set is
// picked by the lot's width times its depth, so both are needed; without the depth the district's main numbers are used.
export function forArea(m, lotWidthFt, lotDepthFt) {
  const area = Number(lotWidthFt) * Number(lotDepthFt);
  const tier = m.lot_area_tiers && area > 0 ? m.lot_area_tiers.find((x) => (x.under_sqft != null ? area < x.under_sqft : area <= x.up_to_sqft)) : undefined;
  if (!tier) return m;
  const { front_ft, side_ft, rear_ft, corner_side_ft } = tier;
  return { ...m, ...Object.fromEntries(Object.entries({ front_ft, side_ft, rear_ft, corner_side_ft }).filter(([, v]) => v != null)), tier };
}
const areaWords = (m, W, D) => {
  if (!m.lot_area_tiers) return undefined;
  const last = m.lot_area_tiers.at(-1), some = last.under_sqft != null ? `under ${last.under_sqft.toLocaleString("en-US")} sq ft` : `of ${last.up_to_sqft.toLocaleString("en-US")} sq ft or less`;
  const area = Number(W) * Number(D), t = forArea(m, W, D).tier;
  if (!(area > 0)) return `Lots ${some} have their own setbacks here. Give lotDepthFt as well and the set for the lot is used.`;
  const size = `This lot is ${Math.round(area).toLocaleString("en-US")} sq ft by its width and depth`;
  return t ? `${size}, so the setbacks for lots ${t.text} were used.` : `${size}. Lots ${some} have their own setbacks here.`;
};

const up1 = (x) => Math.ceil(x * 10 - 1e-9) / 10;   // setbacks worked out from a rule are rounded up, never down
// Each side setback. A number; or a share of the lot width with a minimum and sometimes a maximum (Folly Beach, Pine Knoll
// Shores); or a number that grows on wide lots (Pawleys Island); or a combined total for the two sides, split evenly
// (Sullivan's Island). Undefined when the rule needs a lot width that was not given.
export function sideFromRule(m, lotWidthFt) {
  const W = Number(lotWidthFt);
  const sp = m.side_step_rule;   // with no width, the first step
  if (sp) return sp.base_ft + (W > 0 ? Math.max(0, Math.floor((W - sp.from_width_ft) / sp.every_ft + 1e-9)) * sp.add_ft : 0);
  const g = m.side_grow_rule;
  if (g) return W > 0 ? up1(Math.min(g.max_ft ?? Infinity, g.base_ft + Math.max(0, W - g.over_width_ft) * g.per_ft)) : undefined;
  if (m.side_ft != null) return m.side_ft;
  const r = m.side_rule;
  if (r) return W > 0 ? up1(Math.max(r.min_ft ?? 0, Math.min(r.max_ft ?? Infinity, (W * r.pct_of_lot_width) / 100))) : undefined;
  const t = m.side_total_rule;
  if (t) {
    if (!(W > 0)) return undefined;
    const less = W >= t.full_width_ft ? 0 : (t.full_width_ft - W) * t.less_per_ft_under;
    const total = Math.max(t.min_total_ft, t.total_ft - (t.round_to_ft ? Math.round(less / t.round_to_ft) * t.round_to_ft : less));
    return up1(total / 2);
  }
  return undefined;
}
// 1.8.9: the step of a size rule a plan falls in, by its listed heated or total square feet, and the setbacks that step asks for.
// A plan with no total on file is taken at its heated square feet, which can only be lower, and its note says so.
const sizeOf = (q, plan) => (q.basis === "total" ? plan.totalSqFt || plan.heatedSqFt : plan.heatedSqFt) || 0;
export function sizeStep(m, plan) {
  const q = m?.size_rule;
  return q ? q.tiers.filter((x) => (x.over_sqft != null ? sizeOf(q, plan) > x.over_sqft : sizeOf(q, plan) >= x.from_sqft)).at(-1) : undefined;
}
export function sizeSetbacks(m, plan, lotWidthFt) {
  const x = sizeStep(m, plan);
  if (!x) return {};
  const base = sideFromRule(m, lotWidthFt);
  return Object.fromEntries(Object.entries({ frontFt: x.front_ft, rearFt: x.rear_ft, sideFt: x.add_side_ft != null ? (base ?? 0) + x.add_side_ft : x.side_ft }).filter(([, v]) => v != null));
}
// The line for a plan whose size changes its setbacks. "applied" holds the ones this check used, so a setback the buyer gave is not listed.
// 1.8.10: "street" is set on a corner lot where the buyer's own street side is less than the side this size needs: { asks, gave }.
export function setbackNote(plan, entry, applied, short = {}, street = null) {
  const q = entry?.main_house.size_rule;
  if (!q) return undefined;
  const a = sizeOf(q, plan), sq = (x) => x.toLocaleString("en-US"), kind = q.basis === "total" ? "total" : "heated";
  if (q.basis === "total" && !plan.totalSqFt) return gv(`The town's setbacks for ${entry.district} depend on the total square feet, and this plan does not list them. Ask the designer for the gross floor area.`, entry);
  const bits = [["front", applied.frontFt], ["rear", applied.rearFt], ["each side", applied.sideFt]].filter(([, v]) => v != null).map(([k, v]) => `${k} ${v} ft`);
  const big = q.max_sqft != null && a > q.max_sqft ? `The largest house the town allows in ${entry.district} is ${sq(q.max_sqft)} sq ft, and this plan lists ${sq(a)} ${kind}.` : "";
  // A setback the buyer gave is used as given; where the plan's size asks for more, the note says so.
  const low = [["front", short.frontFt], ["rear", short.rearFt], ["each side", short.sideFt]].filter(([, v]) => v).map(([k, v]) => `${k} ${v.asks} ft where the buyer gave ${v.gave} ft`);
  if (!bits.length && !big && !low.length && !street) return undefined;
  const corner = street ? ` The street side was checked at the ${street.gave} ft the buyer gave. Ask the town what the street side needs.` : "";
  const alone = street && !bits.length && !low.length ? `At ${sq(a)} ${kind} sq ft the town asks for each side ${street.asks} ft.` : "";
  return gv([low.length ? `At ${sq(a)} ${kind} sq ft the town asks for ${low.join(", ")}. This plan was checked with the buyer's number, so it may not fit. Ask the town how it counts the size of a house.` : "", bits.length ? `At ${sq(a)} ${kind} sq ft the town asks for ${bits.join(", ")}, and this plan was checked with that${street && applied.sideFt != null ? " on the side away from the street" : ""}. Ask the town how it counts the size of a house.` : "", alone, corner.trim(), big].filter(Boolean).join(" "), entry);
}
const sizeWords = (q) => q && q.tiers.map((x) => `${x.over_sqft != null ? "over " + x.over_sqft.toLocaleString("en-US") : x.from_sqft.toLocaleString("en-US") + " or more"} sq ft (${q.basis}): ${[x.front_ft != null ? `front ${x.front_ft} ft` : "", x.rear_ft != null ? `rear ${x.rear_ft} ft` : "", x.side_ft != null ? `each side ${x.side_ft} ft` : "", x.add_side_ft != null ? `${x.add_side_ft} ft more on each side` : "", x.coverage_pct != null ? `coverage ${x.coverage_pct}%` : ""].filter(Boolean).join(", ")}`).join("; ") + (q.max_sqft != null ? `; largest house ${q.max_sqft.toLocaleString("en-US")} sq ft` : "");
// The rear setback. A number, or a share of the lot depth up to a maximum (Nags Head, Kill Devil Hills, Topsail Beach R-2).
export function rearFromRule(m, lotDepthFt) {
  if (m.rear_ft != null) return m.rear_ft;
  const r = m.rear_rule, D = Number(lotDepthFt);
  if (r && D > 0) return up1(Math.min(r.max_ft ?? Infinity, (D * r.pct_of_lot_depth) / 100));
  return undefined;
}

const ridgeFt = (s) => { const m = String(s ?? "").match(/(\d+(?:\.\d+)?)\s*(?:'|ft|feet)?\s*-?\s*(?:(\d+(?:\.\d+)?)\s*(?:"|in)?)?/); return m ? Number(m[1]) + (m[2] ? Number(m[2]) / 12 : 0) : undefined; };

// A line for a plan whose listed ridge height is over the town's limit as drawn. Nothing is said where the town measures from
// above the ground, to the middle of the roof, or from a point that depends on the house and flood zone, or where the plan or the town gives no height. It never says a plan passes.
export function heightNote(plan, entry) {
  const m = entry?.main_house;
  if (!m || m.max_height_ft == null || m.height_basis === "above_ground" || m.height_basis === "not_ridge" || m.height_basis === "varies") return undefined;
  const ridge = ridgeFt(plan.maxRidgeHeight);
  if (!(ridge > m.max_height_ft + 1e-6)) return undefined;
  return `Listed ridge height ${plan.maxRidgeHeight} as drawn is over ${entry.town}'s ${m.max_height_ft} ft limit for ${entry.district}${m.max_height_ve_ft ? ` (${m.max_height_ve_ft} ft in a VE flood zone)` : m.max_height_flood_area_ft ? ` (${m.max_height_flood_area_ft} ft in a flood hazard area)` : ""}. The two may be measured from different points, and a different foundation changes the height. Check with the ${entry.government === "county" ? "county" : "town"}.`;
}

// 1.8.11: a line for a plan smaller than the smallest house the code lists. A question for the town, never a no.
// 1.8.12: the number is for a house, so a garage apartment plan gets no line; the town's note says to ask about one.
export function smallNote(plan, entry) {
  const least = entry?.main_house.min_house_sqft, a = plan.heatedSqFt || 0;
  if (!(least > 0) || !(a > 0) || a >= least || plan.garageADU) return undefined;
  return gv(`This plan lists ${a.toLocaleString("en-US")} heated sq ft, and the code for ${entry.district} lists a smallest house of ${least.toLocaleString("en-US")} sq ft. Ask the town whether it applies to this lot.`, entry);
}

// 1.8.12: the largest house the town allows on a lot this size, from width times depth. Undefined with no depth or no rule.
export function maxHouseSqFt(m, lotWidthFt, lotDepthFt) {
  const area = Number(lotWidthFt) * Number(lotDepthFt), q = m?.house_max_rule;
  if (!q || !(area > 0)) return undefined;
  if (q.tiers) return q.tiers.find((x) => x.up_to_sqft == null || area < x.up_to_sqft + 1).sqft;
  let s = q.pct / 100 * area + (q.plus_sqft || 0);
  if (q.min_sqft) s = Math.max(s, q.min_sqft);
  if (q.max_sqft) s = Math.min(s, q.max_sqft);
  return Math.max(0, Math.floor(s + 1e-9));
}
// A line for a plan over that number by its heated square feet, which can only be lower than a gross figure.
export function largeNote(plan, entry, lotWidthFt, lotDepthFt) {
  const most = maxHouseSqFt(entry?.main_house, lotWidthFt, lotDepthFt), a = plan.heatedSqFt || 0;
  if (most === undefined || !(a > most)) return undefined;
  return gv(`This plan lists ${a.toLocaleString("en-US")} heated sq ft, and the town's largest house on a lot this size in ${entry.district} is ${most.toLocaleString("en-US")} sq ft. Ask the town how it counts the size of a house.`, entry);
}

// 1.8.8: the most ground the town lets a house cover on this lot, in square feet, from its coverage percentage and the lot's
// width times its depth. Some towns add a floor, a ceiling or a small-lot allowance; coverage_rule carries it. Undefined with no depth or no limit.
export function coverLimitSqFt(m, lotWidthFt, lotDepthFt) {
  const area = Number(lotWidthFt) * Number(lotDepthFt), q = m?.coverage_rule || {};
  if (!(m?.max_coverage_pct > 0) || !(area > 0)) return undefined;
  let s = m.max_coverage_pct / 100 * area;
  if (q.up_to_sqft && area <= q.up_to_sqft) s = q.pct / 100 * area;
  if (q.plus_sqft) s = Math.max(s, q.or_pct / 100 * area + q.plus_sqft);
  if (q.under_sqft && area < q.under_sqft) s += (q.under_sqft - area) * q.add_pct_of_difference / 100;
  if (q.min_sqft) s = Math.max(s, q.min_sqft);
  if (q.max_sqft) s = Math.min(s, q.max_sqft);
  return Math.floor(s + 1e-9);
}
// A line for a plan whose width times depth is over that number. The rectangle can be larger than the house as drawn, so this is a
// question to ask, never a no; and a plan with no line has not passed, because driveways, decks and pools may count too.
export function coverageNote(plan, entry, lotWidthFt, lotDepthFt) {
  const m0 = entry?.main_house, pct = sizeStep(m0, plan)?.coverage_pct, m = pct != null ? { ...m0, max_coverage_pct: pct } : m0;   // 1.8.9: Holden Beach R-1 lowers it for larger houses
  const lim = entry ? coverLimitSqFt(m, lotWidthFt, lotDepthFt) : undefined, ground = plan.widthFt * plan.depthFt;
  if (lim === undefined || !(ground > lim + 0.5)) return undefined;
  const n = (x) => Math.round(x).toLocaleString("en-US");
  return gv(`Width times depth as drawn is ${n(ground)} sq ft of ground, more than the ${n(lim)} sq ft the town's coverage limit gives on this lot${pct != null ? " for a house this size" : ""}${entry.main_house.coverage_condition ? ", if the limit applies" : ""} (${m.max_coverage_pct}%${entry.main_house.coverage_basis ? `, ${entry.main_house.coverage_basis}` : ""}). The house can cover less than that rectangle. Ask the designer for the footprint area and the town what counts.`, entry);
}

const drop = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ""));
// How current the published text is. A town can adopt a change months before it reaches the online code.
const through = (e) => e.code_text_through?.date;
const isOld = (e) => through(e) && Date.parse(e.read_date) - Date.parse(through(e)) > 365 * 864e5;
const widthWords = (r) => (r.under_ft != null ? `lots under ${r.under_ft} ft wide` : `lots ${r.at_least_ft} ft wide or wider`);

// What plans_for_lot reports about the town.
export function townReport(found, lotWidthFt, lotDepthFt) {
  if (!found) return undefined;
  if (!found.found) {
    const on = (found.onFileIn || []).join(" and ");
    if (found.stateUnread) return { found: false, asked: found.asked, stateUnread: true, onFileIn: found.onFileIn, note: `${found.townName} is on file for ${on}, but the state given could not be read, so no town numbers were applied. Ask which state the lot is in and give it as a two-letter code.` };
    if (found.stateConflict) return { found: false, asked: found.asked, stateConflict: true, onFileIn: found.onFileIn, note: `The town text says ${found.states[0]} and the state given says ${found.states[1]}, so no town numbers were applied. Confirm which state the lot is in.` };
    if (found.stateMismatch) return { found: false, asked: found.asked, stateMismatch: true, onFileIn: found.onFileIn, note: `${found.townName} is on file for ${on}, not ${found.askedState}, so no town numbers were applied. Confirm which state the lot is in.` };
    return { found: false, asked: found.asked, townsOnFile: NAMES, note: "No rules are on file for this town, so the setbacks used are the buyer's or the defaults. Ask the town's zoning office for the real ones." };
  }
  if (!found.entry) {
    const a = found.all[0], names = found.districts.join(", "), wm = found.widthMismatch;
    return drop({
      found: true, town: `${a.town}, ${a.state}`, county: a.county, stateAssumed: found.stateAssumed, needsDistrict: true, districtNotOnFile: found.districtNotOnFile,
      districts: found.all.map((e) => { const m = forArea(e.main_house, lotWidthFt, lotDepthFt); return drop({ district: e.district, districtName: e.district_name, frontFt: m.front_ft, sideFt: sideFromRule(m, lotWidthFt), rearFt: rearFromRule(m, lotDepthFt), maxHeightFt: m.max_height_ft, sourceUrl: e.source_url }); }),
      readDate: a.read_date,
      note: wm
        ? gv(`The ${wm.district} entry for ${a.town} is for ${widthWords(wm)}, and this lot is ${wm.lotWidthFt} ft wide, so no town setbacks were applied. Districts on file: ${names}.`, a)
        : found.districtNotOnFile
          ? gv(`${a.town} is on file, but not the ${found.districtNotOnFile} district, so no town setbacks were applied. Districts on file: ${names}. The town may have other districts that are not on file.`, a)
          : found.all.length === 1
            ? gv(`Only the ${names} district is on file for ${a.town}, and the town may have other districts, so no town setbacks were applied. Ask the buyer to confirm the lot is in ${names} (it is on the town's zoning map or the tax record), then call again with district.`, a)
            : gv(`${a.town} has ${found.all.length} residential districts on file (${names}) and their setbacks differ, so none were applied. Ask the buyer which zoning district the lot is in (it is on the town's zoning map or the tax record), then call again with district.`, a),
    });
  }
  const e = found.entry, m = forArea(e.main_house, lotWidthFt, lotDepthFt), f = e.flood, rr = m.rear_rule, g = m.side_grow_rule, t = m.side_total_rule, sp = m.side_step_rule;
  return drop({
    found: true, town: `${e.town}, ${e.state}`, county: e.county, stateAssumed: found.stateAssumed, district: e.district, districtName: e.district_name,
    otherDistricts: found.districts.length > 1 ? found.districts.filter((x) => x !== e.district) : undefined,
    setbacks: drop({ frontFt: m.front_ft, sideFt: sideFromRule(m, lotWidthFt), rearFt: rearFromRule(m, lotDepthFt), cornerSideFt: m.corner_side_ft }),
    sideRule: m.side_rule_text || (sp ? `${sp.base_ft} ft, plus ${sp.add_ft} ft for each additional ${sp.every_ft} ft of frontage, counted here from ${sp.from_width_ft} ft; the code does not say where the count starts` : g ? `${g.base_ft} ft, plus ${g.per_ft} ft for each foot of lot width over ${g.over_width_ft} ft, no more than ${g.max_ft} ft` : m.side_rule ? `${m.side_rule.pct_of_lot_width}% of the lot width, no less than ${m.side_rule.min_ft} ft${m.side_rule.max_ft != null ? ` and no more than ${m.side_rule.max_ft} ft` : ""}` : undefined),
    houseSizeRule: sizeWords(m.size_rule),
    lotAreaRule: areaWords(e.main_house, lotWidthFt, lotDepthFt),
    sideIsHalfOfCombined: t ? true : undefined,
    rearRule: rr ? `${rr.pct_of_lot_depth === 33.33 ? "one third" : rr.pct_of_lot_depth + "%"} of the lot depth, no more than ${rr.max_ft} ft` : undefined,
    maxHeightFt: m.max_height_ft, maxHeightVeZoneFt: m.max_height_ve_ft, maxHeightFloodAreaFt: m.max_height_flood_area_ft, maxHeightXZoneFt: m.max_height_x_zone_ft,
    heightMeasuredFrom: m.height_measured_from, heightBasis: m.height_basis,
    maxCoveragePct: m.max_coverage_pct, coverageBasis: m.coverage_basis, coverageLimitSqFtThisLot: coverLimitSqFt(m, lotWidthFt, lotDepthFt), coverageLimitCondition: m.coverage_condition, minHouseSqFt: m.min_house_sqft, maxHouseSqFtThisLot: maxHouseSqFt(m, lotWidthFt, lotDepthFt), maxHouseRule: m.house_max_rule?.text, maxImperviousPct: m.max_impervious_pct,
    minLotWidthFt: m.min_lot_width_ft, minLotSqFt: m.min_lot_sqft,
    freeboardFt: f.freeboard_ft, floodMinimum: f.fixed_minimum, floodNotes: f.v_zone_notes, floodSourceUrl: f.source_url, floodSection: f.section,
    foundationNotes: e.foundation_notes, codeTextThrough: through(e), codeTextLastChange: e.code_text_through?.last_change, laterChanges: e.later_changes?.text,
    notes: e.notes, sourceUrl: e.source_url, sourceLabel: e.source_label, sourceNote: e.source_note, readFrom: e.check?.where, readDate: e.read_date,
    confirm: gv(`These are ${e.town}'s published numbers for the ${e.district} district, read in the town's code on ${e.read_date}. Only the districts listed are on file; the town may have others. They are not a zoning decision. Overlay districts, HOA rules, coastal setbacks and the flood map are not included.${through(e) ? ` The code text online includes changes through ${through(e)}${isOld(e) ? "; ask the town about anything newer" : ""}.` : ""} Confirm them with the town before buying.`, e),
  });
}
