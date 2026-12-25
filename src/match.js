// Reading, explaining and loosening a search for the MCP tools (1.7.0). The buyer vocabulary stays in
// search-vocab.js. Every line returned to an assistant is built from the plan's own record or write-up.
import { readText, normalizeDescription, listingWords, plain, stem, contentWords, planNameIndex, VOCABULARY_WORDS, HARD_FEATURE_FOR } from "./search-vocab.js";
import { feetInches } from "./site-search.js";
import { FAMILIES } from "./families.js";

const commas = (x) => String(x).replace(/\B(?=(\d{3})+(?!\d))/, ",");
const usd = (x) => { const [whole, cents] = (Number.isInteger(Number(x)) ? String(x) : Number(x).toFixed(2)).split("."); return `$${commas(whole)}${cents ? `.${cents}` : ""}`; };
export const ft = (x) => (feetInches(x)?.text ?? "").replace(/^0 ft (?=\d)/, "");
const num = (x) => (x === undefined || x === null || x === "" || !Number.isFinite(Number(x)) ? undefined : Number(x));
const rooms = (x, word) => `${x} ${word}${x === 1 ? "" : "s"}`;
const priceOf = (p, live) => live?.byHandle?.[p.handle]?.priceFrom ?? p.priceFrom;
export const FLAGS = {
  elevated: ["raised foundation", "not on a raised foundation", "on a raised foundation"],
  elevator: ["elevator", "no elevator on the listing", "has an elevator"],
  driveUnder: ["drive-under garage", "no drive-under garage on the listing", "has a drive-under garage"],
  inLawSuite: ["in-law suite", "no in-law suite on the listing", "has an in-law suite"],
  garageADU: ["garage apartment", "not a garage apartment plan", "is a garage apartment plan"],
  virtualTour: ["virtual tour", "no virtual tour yet", "has a virtual tour"],
};

// ---------- the text filter ----------
const tokensOf = listingWords;
const sentencesOf = (value) => String(value || "").split(/\n|(?<=[.!?])\s+(?=[A-Z])/).map((x) => x.trim()).filter(Boolean);
const cache = new WeakMap();
// The listing in searchable form. Rebuilt only when the plan record or its live write-up changes.
function listing(plan, live) {
  const long = live?.byHandle?.[plan.handle]?.description || "";
  const hit = cache.get(plan);
  if (hit && hit.long === long) return hit;
  const names = [plan.name, ...(plan.alsoKnownAs || [])].map((x) => tokensOf(x).join(" "));
  const identity = tokensOf([plan.name, ...(plan.alsoKnownAs || []), plan.subtitle, plan.planType, ...(plan.features || []), plan.foundation].join(" "));
  const short = tokensOf([plan.name, ...(plan.alsoKnownAs || []), plan.subtitle, plan.planType, ...(plan.features || []), plan.foundation, plan.garage ? `${plan.garage} garage` : "", plan.groundLevel, plan.framing, plan.summary].join(" "));
  // The write-up is read only when a search needs it, in one pass (a Worker's CPU time is short).
  let lines = null;
  const entry = { long, names, identity, short, get lines() {
    if (!lines) {
      const raw = sentencesOf(long), parts = [[]];
      for (const t of tokensOf(raw.join(" zqz "))) { if (t === "zqz") parts.push([]); else parts[parts.length - 1].push(t); }
      lines = raw.map((x, i) => ({ raw: x, tokens: parts[i] || [] }));
    }
    return lines;
  } };
  cache.set(plan, entry);
  return entry;
}
// A word is present as itself, as the start of a longer word (court, courtyard) or run together (bunkroom, bunk room).
const has = (tokens, word) => tokens.includes(word) || (word.length >= 4 && tokens.some((t) => t.startsWith(word))) || (word.length >= 7 && tokens.join("").includes(word));
const adjacent = (tokens, words) => ` ${tokens.join(" ")} `.includes(` ${words.join(" ")} `);

function distance(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
// Spelling: only a word the listings never use is corrected, only to a house word from the vocabulary or the
// listings' own titles, features and summaries, and the answer says so. Ordinary prose is never a target.
let SPELLER = null;
function speller(plans, live) {
  if (SPELLER && SPELLER.plans === plans && SPELLER.live === live) return SPELLER;
  const targets = new Map(), short = new Set();
  let prose = null;
  const used = { has: (w) => {
    if (short.has(w)) return true;
    if (!prose) { prose = new Set(); for (const p of plans) for (const x of listing(p, live).lines) for (const t of x.tokens) prose.add(t); }
    return prose.has(w);
  } };
  for (const w of VOCABULARY_WORDS) targets.set(stem(w), 1);
  for (const p of plans) {
    const l = listing(p, live);
    for (const t of l.short) short.add(t);
    for (const t of l.short) if (t.length > 4 && !/\d/.test(t)) targets.set(t, (targets.get(t) || 0) + 1);
  }
  const known = [...targets.keys()];
  const fix = (word) => {
    const w = stem(word);
    if (w.length < 6 || /\d/.test(w) || used.has(w) || targets.has(w) || listingWords(word).join(" ") !== w || known.some((k) => k.startsWith(w))) return word;
    let best = null;
    for (const k of known) {
      if (k[0] !== w[0]) continue;
      const d = distance(w, k);
      if (d <= (w.length >= 9 ? 2 : 1) && (!best || d < best.d || (d === best.d && targets.get(k) > targets.get(best.k)))) best = { k, d };
    }
    return best ? best.k : word;
  };
  SPELLER = { plans, live, fix, knows: (w) => used.has(stem(w)) };
  return SPELLER;
}
// Turns `text` into filters plus words, unless the words are simply a plan's name.
export function readTextFilter(raw, plans, live) {
  const { fix, knows } = speller(plans, live);
  const corrected = {};
  // "walk-out" and "walk out" where the listings write "walkout".
  const joined = normalizeDescription(raw).replace(/\b([a-z]{3,})[\s-]+(?=([a-z]{3,})\b)/gi, (all, x, y) => (knows(`${x}${y}`.toLowerCase()) ? x : all));
  const text = joined.replace(/[A-Za-z][A-Za-z'’]*/g, (w) => {
    const c = fix(plain(w));
    if (c === plain(w)) return w;
    corrected[w.toLowerCase()] = c;
    return c;
  });
  const reading = readText(text);
  const said = contentWords(text).join(" ");
  const isName = said.length >= 3 && plans.some((p) => listing(p, live).names.some((n) => contentWords(n).join(" ") === said));
  if (isName) return { name: said, filters: {}, words: [], phrases: [], excluded: [], corrected };
  return { filters: reading.filters, exactBedrooms: reading.parsed.bedroomMode === "exact", words: reading.words, phrases: reading.phrases, excluded: reading.excluded, corrected };
}
// null when the listing lacks a word; otherwise a rank (higher is better) and the line that says so.
export function textHit(plan, text, live) {
  const l = listing(plan, live);
  if (text.name) {
    const names = l.names.map((n) => contentWords(n).join(" "));
    if (names.includes(text.name)) return { rank: 5 };
    return names.some((n) => n.startsWith(`${text.name} `)) ? { rank: 4 } : null;
  }
  let rank = 3, quote = null, listed = null;
  const mention = (test) => {
    if (test(tokensOf(plan.subtitle))) { listed = listed || plan.subtitle; return true; }
    if (plan.garage && test(tokensOf(`${plan.garage} garage`))) { listed = listed || `Garage: ${plan.garage}`; return true; }
    if (test(l.short)) { if (test(tokensOf(plan.summary))) listed = listed || plan.summary; return true; }
    const line = l.lines.find((x) => test(x.tokens));
    if (line) { quote = quote || line.raw; rank = Math.min(rank, 2); }
    return Boolean(line);
  };
  for (const phrase of text.phrases) if (COLLECTION_PHRASES.has(phrase)) { if (!plan.features.includes(phrase)) return null; } else if (!mention((tokens) => adjacent(tokens, tokensOf(phrase)))) return null;
  if (text.words.length) {
    const rest = text.words.filter((w) => !has(l.identity, w));
    if (!rest.length) mention((tokens) => text.words.every((w) => has(tokens, w)));
    if (rest.length && !mention((tokens) => rest.every((w) => has(tokens, w)))) return null;
    if (text.words.length > 1 && adjacent(l.names.flatMap((n) => n.split(" ")), text.words)) rank = 4;
  }
  if (text.excluded.some((w) => has(l.short, w) || l.lines.some((x) => has(x.tokens, w)))) return null;
  return { rank: quote ? Math.min(rank, 2) : rank, quote, listed };
}
const COLLECTION_PHRASES = new Set(["reverse living", "narrow lot"]);
const missingWords = (plan, text, live) => {
  const l = listing(plan, live);
  if (text.name) return [text.name];
  const anywhere = (test) => test(l.short) || l.lines.some((x) => test(x.tokens));
  return [...text.phrases.filter((ph) => COLLECTION_PHRASES.has(ph) ? !plan.features.includes(ph) : !anywhere((tokens) => adjacent(tokens, tokensOf(ph)))), ...text.words.filter((w) => !anywhere((tokens) => has(tokens, w)))];
};
const hasText = (text) => Boolean(text && (text.name || text.words.length || text.phrases.length || text.excluded.length));
export { hasText };

// Some plans are drawn with an extra bath as an option. "At least 4 baths" counts it, the way an optional bedroom counts.
export const topBaths = (p) => p.bathrooms + (p.optionalBathrooms || 0);
export const bathText = (p) => (p.optionalBathrooms ? `${p.bathrooms} to ${topBaths(p)} baths` : rooms(p.bathrooms, "bath"));

// ---------- requirements: test, explain, measure ----------
// `hard` marks the physical ones. A plan that misses a hard one is offered only when nothing else exists, and says so.
export function requirements(a, text, live) {
  const out = [];
  const add = (key, label, hard, test, miss, gap = () => 0) => out.push({ key, label, hard, test, miss, gap });
  const v = (k) => num(a[k]);
  const beds = (p) => `${rooms(p.bedrooms, "bedroom")}${p.optionalBedrooms ? ` plus ${p.optionalBedrooms} optional` : ""}`;
  const over = (value, limit) => Math.max(0, (value - limit) / Math.max(limit, 1));
  const under = (value, limit) => Math.max(0, (limit - value) / Math.max(limit, 1));
  let x;
  if ((x = v("minBedrooms")) !== undefined) { const m = x; add("minBedrooms", `at least ${rooms(m, "bedroom")}`, false, (p) => p.bedrooms + (p.optionalBedrooms || 0) >= m, (p) => `${beds(p)}, you asked for at least ${m}`, (p) => under(p.bedrooms + (p.optionalBedrooms || 0), m)); }
  if ((x = v("maxBedrooms")) !== undefined) { const m = x; add("maxBedrooms", `no more than ${rooms(m, "bedroom")}`, false, (p) => p.bedrooms <= m, (p) => `${beds(p)}, you asked for no more than ${m}`, (p) => over(p.bedrooms, m)); }
  if ((x = v("minBathrooms")) !== undefined) { const m = x; add("minBathrooms", `at least ${rooms(m, "bath")}`, false, (p) => topBaths(p) >= m, (p) => `${bathText(p)}, you asked for at least ${m}`, (p) => under(topBaths(p), m)); }
  if ((x = v("minSqFt")) !== undefined) { const m = x; add("minSqFt", `${commas(m)} heated sq ft or more`, false, (p) => p.heatedSqFt >= m, (p) => `${commas(p.heatedSqFt)} heated sq ft, ${commas(m - p.heatedSqFt)} under your minimum`, (p) => under(p.heatedSqFt, m)); }
  if ((x = v("maxSqFt")) !== undefined) { const m = x; add("maxSqFt", `${commas(m)} heated sq ft or less`, false, (p) => p.heatedSqFt <= m, (p) => `${commas(p.heatedSqFt)} heated sq ft, ${commas(p.heatedSqFt - m)} over your limit`, (p) => over(p.heatedSqFt, m)); }
  if ((x = v("stories")) !== undefined) { const m = x; add("stories", m === 1 ? "one story" : `${m} stories`, false, (p) => p.stories === m, (p) => `${p.stories === 1 ? "one story" : `${p.stories} stories`}, you asked for ${m}`, () => 0.1); }
  if ((x = v("maxWidthFt")) !== undefined) { const m = x; add("maxWidthFt", `${ft(m)} wide or less`, false, (p) => p.widthFt <= m, (p) => `${ft(p.widthFt)} wide, ${ft(p.widthFt - m)} over your limit`, (p) => over(p.widthFt, m)); }
  if ((x = v("maxDepthFt")) !== undefined) { const m = x; add("maxDepthFt", `${ft(m)} deep or less`, false, (p) => p.depthFt <= m, (p) => `${ft(p.depthFt)} deep, ${ft(p.depthFt - m)} over your limit`, (p) => over(p.depthFt, m)); }
  if ((x = v("maxPrice")) !== undefined) { const m = x; add("maxPrice", `plans from ${usd(m)} or less`, false, (p) => priceOf(p, live) <= m, (p) => `starts at ${usd(priceOf(p, live))}, ${usd(Math.round((priceOf(p, live) - m) * 100) / 100)} over your budget`, (p) => over(priceOf(p, live), m)); }
  for (const [k, [yes, no, unwanted]] of Object.entries(FLAGS)) if (typeof a[k] === "boolean") add(k, a[k] ? yes : `no ${yes}`, true, (p) => p[k] === a[k], () => (a[k] ? no : unwanted));
  if (a.feature) { const want = String(a.feature).toLowerCase(); add("feature", String(a.feature), Boolean(HARD_FEATURE_FOR[a.feature]) || want === "carriage house", (p) => (p.features || []).some((y) => y.toLowerCase() === want), () => `not listed under ${a.feature}`); }
  if (hasText(text)) add("text", text.name ? `a plan named ${text.name}` : `"${[...text.phrases, ...text.words, ...text.excluded.map((w) => `no ${w}`)].join(" ")}" in the listing`, false, (p) => textHit(p, text, live) !== null,
    (p) => { const w = missingWords(p, text, live); return w.length ? `the listing doesn't mention ${w.join(", ")}` : text.excluded.length ? `the listing mentions ${text.excluded.join(", ")}` : `the listing doesn't describe "${[...text.phrases, ...text.words].join(" ")}"`; },
    (p) => { const total = Math.max(1, text.words.length + text.phrases.length); return 0.6 * (missingWords(p, text, live).length / total); });
  return out;
}

// Up to three nearest plans, each with what it misses. Physical requirements are kept whenever any plan can keep them.
export function closestPlans(plans, reqs, limit = 3) {
  const scored = plans.map((plan, index) => {
    const missed = reqs.filter((r) => !r.test(plan));
    return { plan, index, missed, hard: missed.filter((r) => r.hard).length, cost: missed.reduce((sum, r) => sum + 0.3 + 3 * r.gap(plan), 0) };
  }).filter((s) => s.missed.length);
  const fewestHard = Math.min(...scored.map((s) => s.hard));
  return scored.filter((s) => s.hard === fewestHard).sort((a, b) => a.cost - b.cost || a.index - b.index).slice(0, limit)
    .map((s) => ({ plan: s.plan, missesOn: s.missed.map((r) => r.miss(s.plan)), missesPhysical: s.hard > 0 }));
}
// True when the words asked for are mostly absent from every listing, so "closest" on words alone would be a guess.
export function wordsUnknown(plans, text, live) {
  if (!hasText(text) || text.name || !(text.words.length + text.phrases.length)) return false;
  const total = text.words.length + text.phrases.length;
  const fewest = Math.min(...plans.map((p) => missingWords(p, text, live).length));
  return total <= 2 ? fewest > 0 : fewest / total > 0.6;
}
// Which single requirement, if dropped, brings plans back, so an assistant can ask the buyer the useful question.
export function whatBlocks(plans, reqs) {
  if (reqs.length < 2) return [];
  return reqs.map((r) => ({ requirement: r.label, plansWithoutIt: plans.filter((p) => reqs.every((q) => q === r || q.test(p))).length }))
    .filter((x) => x.plansWithoutIt > 0).sort((a, b) => b.plansWithoutIt - a.plansWithoutIt).slice(0, 3);
}

// One plain line on why a plan is in the list, from the plan's own record.
export function whyPlan(p, a, text, live) {
  const facts = [];
  for (const [k, [yes]] of Object.entries(FLAGS)) if (a[k] === true && p[k]) facts.push(yes);
  if (a.elevated === false && !p.elevated && p.foundation) facts.push(`${p.foundation} foundation`);
  if (a.feature && !(HARD_FEATURE_FOR[a.feature] && a[HARD_FEATURE_FOR[a.feature][0]] === true)) facts.push(`listed under ${a.feature}`);
  for (const ph of text?.phrases || []) if (COLLECTION_PHRASES.has(ph) && (p.features || []).includes(ph)) facts.push(`listed under ${ph}`);
  const need = num(a.minBedrooms);
  if (Number.isFinite(p.bedrooms)) facts.push(p.bedrooms === 0 ? "studio" : need !== undefined && p.bedrooms < need ? `${rooms(p.bedrooms, "bedroom")} plus ${p.optionalBedrooms} optional` : rooms(p.bedrooms, "bedroom"));
  if (num(a.minBathrooms) !== undefined && Number.isFinite(p.bathrooms)) facts.push(bathText(p));
  if (num(a.stories) !== undefined && p.stories) facts.push(p.stories === 1 ? "one story" : `${p.stories} stories`);
  if (Number.isFinite(p.heatedSqFt)) facts.push(`${commas(p.heatedSqFt)} heated sq ft`);
  if (num(a.maxWidthFt) !== undefined && Number.isFinite(p.widthFt)) facts.push(`${ft(p.widthFt)} wide`);
  if (num(a.maxDepthFt) !== undefined && Number.isFinite(p.depthFt)) facts.push(`${ft(p.depthFt)} deep`);
  if (num(a.maxPrice) !== undefined && priceOf(p, live)) facts.push(`from ${usd(priceOf(p, live))}`);
  let line = facts.join(", ");
  line = line ? `${line[0].toUpperCase()}${line.slice(1)}.` : "";
  const hit = hasText(text) ? textHit(p, text, live) : null;
  if (hit?.listed && !hit.quote) line += ` Listed as: "${hit.listed}"`;
  if (hit?.quote) line += ` The write-up says: "${hit.quote.length > 180 ? `${hit.quote.slice(0, 180).replace(/\s+\S*$/, "")} ...` : hit.quote}"`;
  return line.trim();
}

// ---------- plan names ----------
const ROMAN = { 1: "i", 2: "ii", 3: "iii", 4: "iv", 5: "v" };
const nameKey = (x) => plain(String(x ?? "").replace(/-/g, " ")).replace(/^the /, "").replace(/ (?:house )?plans?$/, "");
const marks = (x) => x.split(" ").filter((w) => /\d/.test(w) || /^(?:i|ii|iii|iv|v|n)$/.test(w)).join(" ");
const adus = (list) => [...list].sort((a, b) => Number(Boolean(a.garageADU)) - Number(Boolean(b.garageADU)));
// Exact name, then other published name, then a part of a name, then a near spelling whose numbers all agree.
export function lookUpPlan(query, plans) {
  const raw = String(query ?? "").trim();
  const key = nameKey(raw);
  if (!key) return { suggestions: [] };
  const handle = plans.find((p) => p.handle === raw.toLowerCase());
  if (handle) return { plan: handle };
  const tries = [...new Set([key, key.replace(/ ([1-5])$/, (_, d) => ` ${ROMAN[d]}`), key.replace(/ i$/, ""), `${key} i`])];
  for (const k of tries) { const hit = plans.find((p) => p.handle === `the-${k.replace(/ /g, "-")}` || nameKey(p.name) === k); if (hit) return { plan: hit }; }
  for (const k of tries.slice(0, 2)) {
    const hits = adus(plans.filter((p) => (p.alsoKnownAs || []).some((x) => nameKey(x) === k)));
    if (hits.length) return { plan: hits[0], others: hits.slice(1) };
  }
  if (key.length >= 3) {
    const part = plans.filter((p) => nameKey(p.name).includes(key));
    if (part.length) return { plan: part[0], others: part.slice(1) };
    const aka = adus(plans.filter((p) => (p.alsoKnownAs || []).some((x) => nameKey(x).includes(key))));
    if (aka.length) return { plan: aka[0], others: aka.slice(1) };
  }
  const near = planNameIndex(plans).map((e) => ({ handle: e.handle, k: nameKey(e.key) })).map((e) => ({ ...e, d: distance(e.k, key) })).filter((e) => e.d <= (key.length >= 8 ? 2 : 1) && marks(e.k) === marks(key)).sort((a, b) => a.d - b.d);
  if (key.length >= 5 && near.length && new Set(near.filter((e) => e.d === near[0].d).map((e) => e.handle)).size === 1) return { plan: plans.find((p) => p.handle === near[0].handle), readAs: true };
  const words = key.split(" ").filter((w) => w.length > 2);
  const score = (p) => words.filter((w) => nameKey([p.name, ...(p.alsoKnownAs || [])].join(" ")).split(" ").some((n) => n === w || (w.length > 4 && distance(n, w) <= 1))).length;
  return { suggestions: plans.map((p) => ({ p, s: score(p) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 5).map((x) => x.p) };
}

// Other versions of the same design, with what differs on the listing.
export function otherVersions(plan, plans) {
  const family = FAMILIES.find((f) => f.includes(plan.handle));
  if (!family) return [];
  return family.filter((h) => h !== plan.handle).map((h) => plans.find((p) => p.handle === h)).filter(Boolean).map((p) => {
    const d = [];
    if (p.heatedSqFt !== plan.heatedSqFt) d.push(`${commas(p.heatedSqFt)} heated sq ft`);
    if (p.bedrooms !== plan.bedrooms || (p.optionalBedrooms || 0) !== (plan.optionalBedrooms || 0)) d.push(p.bedrooms === 0 ? "studio" : `${rooms(p.bedrooms, "bedroom")}${p.optionalBedrooms ? ` plus ${p.optionalBedrooms} optional` : ""}`);
    if (p.bathrooms !== plan.bathrooms || topBaths(p) !== topBaths(plan)) d.push(bathText(p));
    if (p.widthFt !== plan.widthFt || p.depthFt !== plan.depthFt) d.push(`${ft(p.widthFt)} wide x ${ft(p.depthFt)} deep`);
    if (p.foundation !== plan.foundation) d.push(`${p.foundation} foundation`);
    if (p.elevator !== plan.elevator) d.push(p.elevator ? "elevator" : "no elevator on the listing");
    return { plan: p, differs: d.length ? d.join(", ") : "Same size, rooms and footprint on the listing; compare the floor plans" };
  });
}
