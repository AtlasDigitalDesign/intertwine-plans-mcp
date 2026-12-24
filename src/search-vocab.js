// One buyer vocabulary for the storefront search (Dec 21 2026).
// Used by input normalizing, the Haiku prompt, the keyword fallback and the tests, so both
// search paths read buyer words the same way. Meanings approved by Jeff on Dec 21 2026:
// - Bare bedroom count ("4 bedrooms"): exact standard count first, then plans that reach it with an
//   optional bedroom, labeled. "At least 4" includes 5+. The MCP tool's minBedrooms is unchanged.
// - Size: under / over / between / max are hard. A bare or "around" number is +/-15%, labeled approximate.
// - Stories: hard when stated.
// - Elevation, elevator, drive-under, in-law suite, garage ADU, lot fit, width and plan budget: hard, never relaxed.
// - "no pilings", "no elevator": hard negatives.
// - Style words (beach, cottage, Low Country): soft ranking unless the buyer says must. "Coastal" never implies elevated.
// - Build cost is never a plan price. The search shows a study set line instead.
// - Zero matches: name the requirement with no match; nearest plans go in a separate "Close, but" list.

export const APPROX_SIZE = 0.15;
const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, single: 1 };
const NUM = "(\\d+(?:\\.\\d+)?)";

// The table the tuning handoff asked for. `prompt` lines go to the model verbatim.
export const VOCABULARY = [
  { words: "raised, elevated, on pilings, piles, stilts, piers, elevated CMU", meaning: "elevated=true (hard)" },
  { words: "not raised, no pilings, no stilts, slab, slab on grade, crawlspace, ground level, on grade", meaning: "elevated=false (hard)" },
  { words: "elevator, lift (any spelling)", meaning: "elevator=true (hard); no elevator / without an elevator gives elevator=false" },
  { words: "drive-under garage, parking underneath, park under the house", meaning: "driveUnder=true (hard)" },
  { words: "in-law suite, mother-in-law suite, multigenerational, space for parents", meaning: "inLawSuite=true (hard)" },
  { words: "garage apartment, apartment above the garage, garage with an apartment, ADU", meaning: "garageADU=true (hard)" },
  { words: "virtual tour, 3D tour, 360 tour, walkthrough, walk through the house", meaning: "virtualTour=true (hard); a walk-through pantry or closet is not a tour" },
  { words: "carriage house", meaning: "feature=carriage house (hard)" },
  { words: "4 bed, four bedrooms, 4br, 4bd", meaning: "bedroom count; code decides exact vs at least from the wording" },
  { words: "at least 4 bedrooms, 4+ bedrooms, 4 or more bedrooms", meaning: "minBedrooms=4" },
  { words: "2 bath, 2.5ba, two and a half baths", meaning: "minBathrooms" },
  { words: "2,000 sq ft, 2000sqft, 2k sf, around 2000", meaning: "heated area +/-15%, approximate" },
  { words: "under / max / no more than 2000 sq ft", meaning: "maxSqFt (hard)" },
  { words: "over / at least / minimum 2000 sq ft", meaning: "minSqFt (hard)" },
  { words: "between 1800 and 2200 sq ft, 1800-2200 sq ft", meaning: "minSqFt and maxSqFt (hard)" },
  { words: "single story, one story, one level, ranch", meaning: "stories=1 (hard)" },
  { words: "two story, 2-story", meaning: "stories=2 (hard)" },
  { words: "no wider than 40 ft, a 40 ft wide house", meaning: "maxWidthFt=40, house footprint, no setbacks" },
  { words: "40 ft lot, 50 by 100 lot, 10 ft side setback", meaning: "lotWidthFt, lotDepthFt, setbacks (defaults 5 side, 20 front, 15 rear)" },
  { words: "beach, cottage, Low Country", meaning: "style: ranking only unless the buyer says must" },
  { words: "coastal", meaning: "no filter; never implies elevated" },
  { words: "$1,500 for the plans, plan budget", meaning: "maxPrice (plan purchase price, hard)" },
  { words: "build for $400k, construction budget, cost to build", meaning: "build cost: never maxPrice" },
  { words: "a plan name such as Little Oak or The Macy III", meaning: "that plan" },
];
// Read by the MCP text search only (1.7.0), so these stay out of the storefront model's prompt.
// "reverse living" and "narrow lot" are store collections: the collection decides, never a mention in the copy.
export const LISTING_PHRASES = [
  { phrase: "reverse living", re: /\b(?:revers(?:e|ed)[\s-]+(?:living|floor\s?plans?|layout)|upside[\s-]*down(?:\s+(?:house|home|living|floor\s?plan|layout))?|inverted\s+(?:living|floor\s?plan|layout))\b/g },
  { phrase: "narrow lot", re: /\b(?:narrow|skinny)[\s-]+(?:lots?|parcels?)\b/g },
  { phrase: "a frame", re: /\ba[\s-]frames?\b/g },
];
// Different words for the same thing, applied to the buyer's text and to the listing alike.
const SAME = [
  [/\bmasters\b/g, "primary suites"], [/\bmaster\b/g, "primary"], [/\bprimary bed ?rooms?\b/g, "primary suite"],
  [/\bprimary(?: suite)?(?: on| down)?(?: the)? main\b(?! (?:floor|level))/g, "main floor primary suite"], [/\b(?:first|1st|main)[\s-]+(?:floor|level)\b/g, "main floor"],
  [/\b(?:two|dual)\b/g, "2"], [/\bthree\b/g, "3"], [/\bfour\b/g, "4"], [/\bfive\b/g, "5"],
];
const ANY_SAME = /\b(?:masters?|primary|first|1st|main|two|dual|three|four|five)\b/;
const same = (t) => (ANY_SAME.test(t) ? SAME.reduce((x, [re, to]) => x.replace(re, to), t) : t);

export function promptVocabulary() {
  return VOCABULARY.map((row) => `- ${row.words}: ${row.meaning}`).join("\n");
}

const STYLES = [
  { feature: "beach", re: /\bbeach\b/i },
  { feature: "cottage", re: /\bcottages?\b/i },
  { feature: "Low Country", re: /\blow\s*-?\s*country\b/i },
];
// One definition of each house phrase, used by parseQuery and by readText below.
const RAISED = "pilings?|piles|stilts?|raised|elevated|piers?";
const NOT_RAISED = "slab|on grade|crawl\\s*space|crawlspace|ground[- ]level|not elevated";
const ELEVATOR = "elevator|lift";
const DRIVE_UNDER = "\\bdrive[- ]?under\\b|\\bpark(?:ing)?\\s+(?:underneath|under|beneath|below)\\b|\\bcarport (?:under|beneath)";
const IN_LAW = "\\bin[- ]?law\\b|\\bmulti[- ]?gen(?:erational)?\\b|\\bspace for (?:my |our )?parents\\b";
const GARAGE_ADU = "\\bgarage (?:apartment|apt|adu)\\b|\\bapartment (?:above|over) (?:the |a )?garage\\b|\\bgarage with (?:an? )?(?:apartment|apt|adu)\\b|\\badu\\b|\\bgranny flat\\b";
const TOUR = "(?:(?:virtual|interactive|online|3d|360)(?:\\s*(?:°|degrees?))?[\\s-]+){0,2}(?:(?:house|home)\\s+)?(?:tours?\\b|walk[\\s-]?(?:throughs?|thrus?)\\b(?!\\s+(?:pantry|pantries|closets?|showers?|kitchens?|butler|laundry|mud\\s?room|bath|dressing|wardrobe)))";
const HARD_FEATURE_FOR = { "elevated coastal": ["elevated", true], "pilings and stilts": ["elevated", true], "drive-under garage": ["driveUnder", true],
  "in-law suite": ["inLawSuite", true], elevator: ["elevator", true], "garage ADU": ["garageADU", true],
  "virtual tour": ["virtualTour", true] };
export const STYLE_FEATURES = new Set(STYLES.map((s) => s.feature));
export { HARD_FEATURE_FOR };

// Spelling and shorthand fixes, applied before the model and the fallback see the text.
export function normalizeDescription(query) {
  return String(query)
    .replace(/\b(?:elivator|elevater|elavator|elevetor|elevtor|elivater|elevators?)\b/gi, "elevator")
    .replace(/\b(?:bedroms?|bedroooms?|bedrms?|bedromms?|bdrms?|beedrooms?)\b/gi, "bedrooms")
    .replace(/\b(?:bathroms?|bathrms?|bathrooom?s?)\b/gi, "bathrooms")
    .replace(/\b(?:pilling|pillings|pilins?)\b/gi, "pilings")
    .replace(/\blowcountry\b/gi, "Low Country")
    .replace(/\b(\d+(?:\.\d+)?)\s*k\s*(?=sq|square|sf\b)/gi, (_, n) => String(Math.round(Number(n) * 1000)))
    .replace(/(?<![a-z])(?:sq\.?\s*f(?:ee)?t\.?|square\s*f(?:ee|oo)t|sqft)(?![a-z])/gi, " sq ft")
    .replace(/(\d)\s*sf\b/gi, "$1 sq ft")
    .replace(/(\d)\s*sq ft/gi, "$1 sq ft")
    .replace(/\b(\d+)\s*(?:br|bd|bdr)s?\b/gi, "$1 bedrooms")
    .replace(/\b(\d+(?:\.\d+)?)\s*ba\b/gi, "$1 bathrooms")
    .replace(/\b(one|two|three|four|five|six)(?=[\s-]+(?:bed|bath|stor|level))/gi, (w) => String(NUMBER_WORDS[w.toLowerCase()]))
    .replace(/(\d+)\s+and\s+a\s+half\s+(bath)/gi, (_, n, b) => `${n}.5 ${b}`)
    .replace(/\s+/g, " ").trim();
}

const num = (s) => Number(String(s).replace(/,/g, ""));
const negated = (text, word) => new RegExp(`\\b(?:no|not|without|don'?t (?:want|need)(?: an?)?|never)\\s+(?:an?\\s+|the\\s+)?(?:${word})`, "i").test(text);

// Plan names and their other published names, longest first, so "Macy III" wins over "Macy".
export function planNameIndex(plans) {
  const entries = [];
  for (const plan of plans) {
    for (const name of [plan.name, ...(plan.alsoKnownAs || [])]) {
      const key = String(name).toLowerCase().replace(/^the\s+/, "").replace(/[^a-z0-9' ]+/g, " ").trim();
      if (key.length >= 4) entries.push({ key, handle: plan.handle });
    }
  }
  return entries.sort((a, b) => b.key.length - a.key.length);
}
export function findNamedPlans(query, plans) {
  const text = ` ${String(query).toLowerCase().replace(/[^a-z0-9' ]+/g, " ")} `;
  for (const { key } of planNameIndex(plans)) {
    const re = new RegExp(`\\s${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=\\s)(?!\\s+(?:ii|iii|iv|n|enclosed|2700|3000|asmu|all suites|crawlspace|pilings|garage|studio|24x28|30|35)\\b)`);
    if (re.test(text)) {
      const exact = plans.filter((p) => [p.name, ...(p.alsoKnownAs || [])].some((n) => String(n).toLowerCase().replace(/^the\s+/, "").replace(/[^a-z0-9' ]+/g, " ").trim() === key));
      return exact.map((p) => p.handle);
    }
  }
  return [];
}

// Reads the buyer's words into filters plus the meaning decisions the schema can't carry.
export function parseQuery(raw, plans = []) {
  const q = normalizeDescription(raw);
  const t = q.toLowerCase();
  const filters = {};
  const out = { filters, bedroomMode: null, bedroomTarget: null, approximateSize: false, styles: [], mustStyles: [], buildCost: false, named: [] };

  // Foundation and elevation.
  if (negated(t, RAISED) || new RegExp(`\\b(?:${NOT_RAISED})\\b`).test(t)) filters.elevated = false;
  else if (new RegExp(`\\b(?:${RAISED})\\b`).test(t)) filters.elevated = true;
  // Elevator.
  if (new RegExp(`\\b(?:${ELEVATOR})\\b`).test(t)) filters.elevator = !negated(t, ELEVATOR);
  // Drive-under parking.
  if (new RegExp(DRIVE_UNDER).test(t)) filters.driveUnder = !negated(t, "drive[- ]?under|parking under");
  // In-law suite.
  if (new RegExp(IN_LAW).test(t)) filters.inLawSuite = !negated(t, "(?:mother[- ])?in[- ]?law");
  // Garage apartment.
  if (new RegExp(GARAGE_ADU).test(t)) filters.garageADU = true;
  // Virtual tour (the 360 walkthrough on the plan page). "Walk-through pantry" is a room and "video tour" is a different thing.
  const tourText = t.replace(/\b(?:video|youtube)\s+(?:tours?|walk[\s-]?throughs?)\b/g, " ");
  if (new RegExp(`\\b${TOUR}`).test(tourText)) filters.virtualTour = !negated(tourText, TOUR);
  if (/\bcarriage house\b/.test(t)) filters.feature = "carriage house";

  // Bedrooms.
  let m;
  if ((m = t.match(new RegExp(`\\b(?:at least|minimum(?: of)?|min|no fewer than)\\s+${NUM}\\s*bed`))) || (m = t.match(new RegExp(`\\b${NUM}\\s*(?:\\+|or more|plus)\\s*bed`))) || (m = t.match(new RegExp(`\\b${NUM}\\s*bed(?:room)?s?\\s*(?:or more|\\+|minimum|at least)`)))) {
    out.bedroomMode = "atLeast"; out.bedroomTarget = num(m[1]);
  } else if ((m = t.match(new RegExp(`\\b(?:at most|max(?:imum)?|no more than|up to)\\s+${NUM}\\s*bed`)))) {
    filters.maxBedrooms = num(m[1]);
  } else if ((m = t.match(new RegExp(`\\b${NUM}\\s*-?\\s*bed(?:room)?s?\\b`)))) {
    out.bedroomMode = "exact"; out.bedroomTarget = num(m[1]);
  } else if (/\bstudio\b/.test(t)) { out.bedroomMode = "exact"; out.bedroomTarget = 0; }
  if (out.bedroomTarget != null) filters.minBedrooms = out.bedroomTarget;

  // Bathrooms.
  if ((m = t.match(new RegExp(`\\b${NUM}\\s*(?:full\\s+)?bath(?:room)?s?\\b`)))) filters.minBathrooms = num(m[1]);

  // Heated size. Qualifier must sit right before the number.
  const SQ = "(\\d[\\d,]*)\\s*(?:heated\\s+)?sq ft";
  if ((m = t.match(new RegExp(`\\bbetween\\s+(\\d[\\d,]*)(?:\\s*sq ft)?\\s+and\\s+${SQ}`))) || (m = t.match(new RegExp(`\\b(\\d[\\d,]*)\\s*(?:-|to)\\s*${SQ}`)))) {
    filters.minSqFt = Math.min(num(m[1]), num(m[2])); filters.maxSqFt = Math.max(num(m[1]), num(m[2]));
  } else if ((m = t.match(new RegExp(`\\b(?:under|below|less than|at most|max(?:imum)?|no (?:more|bigger|larger) than|up to|smaller than)\\s+${SQ}`))) || (m = t.match(new RegExp(`${SQ}\\s*(?:max(?:imum)?|or (?:less|smaller|under))\\b`)))) {
    filters.maxSqFt = num(m[1]);
  } else if ((m = t.match(new RegExp(`\\b(?:over|above|more than|at least|minimum(?: of)?|min|no (?:less|smaller) than|bigger than|larger than)\\s+${SQ}`))) || (m = t.match(new RegExp(`${SQ}\\s*(?:min(?:imum)?|or (?:more|larger|bigger))\\b`)))) {
    filters.minSqFt = num(m[1]);
  } else if ((m = t.match(new RegExp(`\\b${SQ}`)))) {
    const area = num(m[1]);
    if (area >= 300 && area <= 10000) {
      filters.minSqFt = Math.round(area * (1 - APPROX_SIZE)); filters.maxSqFt = Math.round(area * (1 + APPROX_SIZE)); out.approximateSize = true;
    }
  }

  // Stories.
  if (/\b(?:1|single)[\s-]*(?:stor(?:y|ey|ies)|level)\b|\bone[\s-]level\b|\branch\b/.test(t)) filters.stories = 1;
  else if (/\b2[\s-]*stor(?:y|ey|ies)\b/.test(t)) filters.stories = 2;

  // Footprint width and depth (house, no setbacks).
  if ((m = t.match(/\bno (?:wider|more) than\s+(\d+)\s*(?:ft|feet|foot|')?(?:\s+wide)?\b/)) || (m = t.match(/\b(?:max(?:imum)? width|under|less than)\s+(\d+)\s*(?:ft|feet|foot|')\s+wide\b/)) || (m = t.match(/\b(\d+)\s*(?:ft|feet|foot|')\s+wide\s+(?:house|home|footprint|plan)\b/))) filters.maxWidthFt = num(m[1]);
  if ((m = t.match(/\bno (?:deeper|longer) than\s+(\d+)\s*(?:ft|feet|foot|')?/))) filters.maxDepthFt = num(m[1]);

  // Lot dimensions and setbacks.
  if ((m = t.match(/\b(\d+)\s*(?:ft|feet|foot|')?\s*(?:by|x|×)\s*(\d+)\s*(?:ft|feet|foot|')?\s*(?:lot|parcel)\b/))) { filters.lotWidthFt = num(m[1]); filters.lotDepthFt = num(m[2]); }
  else if ((m = t.match(/\b(\d+)\s*(?:ft|feet|foot|')?\s*(?:wide\s+)?(?:lot|parcel)\b/))) filters.lotWidthFt = num(m[1]);
  if ((m = t.match(/\b(\d+)\s*(?:ft|feet|foot|')?\s*side\s+setbacks?\b/))) filters.sideSetbackFt = num(m[1]);
  if ((m = t.match(/\b(\d+)\s*(?:ft|feet|foot|')?\s*front\s+setbacks?\b/))) filters.frontSetbackFt = num(m[1]);
  if ((m = t.match(/\b(\d+)\s*(?:ft|feet|foot|')?\s*(?:rear|back)\s+setbacks?\b/))) filters.rearSetbackFt = num(m[1]);

  // Money: plan price vs build cost.
  const money = [...t.matchAll(/\$\s?(\d[\d,]*(?:\.\d+)?)\s*(k|thousand)?\b|\b(\d[\d,]*)\s*(k|thousand)?\s*(?:dollars|usd)\b/g)].map((x) => num(x[1] ?? x[3]) * ((x[2] ?? x[4]) ? 1000 : 1));
  const buildWords = /\b(?:build(?:ing)?|construct(?:ion)?|cost to build|build cost|to build)\b/.test(t);
  const planWords = /\b(?:for (?:the )?plans?|plan (?:price|budget|cost)|plans? (?:under|for)|blueprints?)\b/.test(t);
  if (money.length) {
    const amount = money[0];
    if (planWords && amount <= 20000) filters.maxPrice = amount;
    else if (buildWords || amount > 20000) out.buildCost = true;
    else if (/\b(?:under|below|less than|max|budget|up to)\b/.test(t)) filters.maxPrice = amount;
  } else if (/\b(?:cost to build|build cost|construction cost|how much to build)\b/.test(t)) out.buildCost = true;

  // Styles: ranking unless the buyer says must.
  for (const style of STYLES) {
    if (!style.re.test(q)) continue;
    const must = new RegExp(`\\b(?:must|has to|have to|needs? to)\\s+(?:be\\s+)?(?:an?\\s+)?${style.re.source.replace(/\\b/g, "")}|${style.re.source.replace(/\\b/g, "")}\\s+only\\b|\\bonly\\s+${style.re.source.replace(/\\b/g, "")}`, "i").test(q);
    (must ? out.mustStyles : out.styles).push(style.feature);
  }

  out.named = findNamedPlans(q, plans);
  out.understood = Object.keys(filters).length > 0 || out.styles.length > 0 || out.mustStyles.length > 0 || out.named.length > 0 || out.buildCost;
  return out;
}

// Merge the model's validated filters with the deterministic reading. The rule-based reading wins on
// every hard requirement it detects, so a model slip can never drop or flip one.
export function mergeReadings(model, parsed) {
  const filters = { ...model };
  const p = parsed.filters;
  // Yes/no requirements come only from the buyer's own words, so the model can never add one they didn't ask for.
  for (const key of ["elevated", "elevator", "driveUnder", "inLawSuite", "garageADU", "virtualTour"]) delete filters[key];
  for (const key of ["elevated", "elevator", "driveUnder", "inLawSuite", "garageADU", "virtualTour", "stories", "maxWidthFt", "maxDepthFt", "lotWidthFt", "lotDepthFt", "sideSetbackFt", "frontSetbackFt", "rearSetbackFt", "minBathrooms", "maxBedrooms"]) {
    if (Object.hasOwn(p, key)) filters[key] = p[key];
  }
  // Size: the buyer's own wording decides hard limit vs approximate range.
  if (Object.hasOwn(p, "minSqFt") || Object.hasOwn(p, "maxSqFt")) {
    delete filters.minSqFt; delete filters.maxSqFt;
    if (Object.hasOwn(p, "minSqFt")) filters.minSqFt = p.minSqFt;
    if (Object.hasOwn(p, "maxSqFt")) filters.maxSqFt = p.maxSqFt;
  }
  if (Object.hasOwn(p, "minBedrooms")) filters.minBedrooms = p.minBedrooms;
  // Plan price only when the buyer's words say plan price.
  delete filters.maxPrice;
  if (Object.hasOwn(p, "maxPrice")) filters.maxPrice = p.maxPrice;
  // A feature from the model: hard ones become flags, style ones become ranking.
  const styles = new Set(parsed.styles), mustStyles = new Set(parsed.mustStyles);
  // Styles, like yes/no requirements, come only from the buyer's own words.
  delete filters.feature;
  if (p.feature) filters.feature = p.feature;
  // Free text only through a recognized plan name.
  delete filters.text;
  return { filters, styles: [...styles].filter((s) => !mustStyles.has(s)), mustStyles: [...mustStyles] };
}

// ---------- the MCP tools' `text` filter (1.7.0) ----------
// A buyer's words become the same yes/no and number filters the storefront reads, and whatever is left
// becomes words the listing has to contain. Nothing here is used by the storefront route.
const FILLER = new Set(("a an the and or of in on to at by for from with that thats this it its is are be has have having had want wants wanted need needs looking look like find show me my i we our us you your "
  + "please some any one ones something house houses home homes plan plans design designs floorplan blueprint blueprints style styled type kind good great nice best big large small which what where can could would should there do does "
  + "under over around about least most than more less no not without never also just really very plus").split(" "));
const HALF = "(?:at least|at most|minimum(?: of)?|maximum(?: of)?|min|max|no (?:more|fewer|less|wider|deeper|longer|bigger|larger|smaller) than|up to|under|over|above|below|less than|more than|around|about|between)?";
// Number phrases parseQuery has already turned into filters.
const COUNTED = [
  new RegExp(`${HALF}\\s*\\$\\s?\\d[\\d,.]*\\s*(?:k|thousand)?\\b`, "g"),
  new RegExp(`${HALF}\\s*\\d[\\d,.]*(?:\\s*(?:sq ft)?\\s*(?:-|to|and)\\s*\\d[\\d,.]*)?\\s*(?:heated\\s+)?sq ft(?:\\s+or\\s+(?:less|more|smaller|larger|bigger|under))?`, "g"),
  new RegExp(`${HALF}\\s*\\d+(?:\\.\\d+)?\\s*(?:\\+|or more|plus)?\\s*-?\\s*(?:full\\s+)?(?:bed(?:room)?s?|bath(?:room)?s?)\\b(?:\\s*or more)?`, "g"),
  /\b(?:1|2|single)[\s-]*(?:stor(?:y|ey|ies)|level)\b|\bone[\s-]level\b|\branch\b/g,
  /\b\d+\s*(?:ft|feet|foot|')?\s*(?:by|x|×)\s*\d+\s*(?:ft|feet|foot|')?\s*(?:lot|parcel)\b|\b\d+\s*(?:ft|feet|foot|')?\s*(?:wide\s+)?(?:lot|parcel)\b/g,
  /\b\d+\s*(?:ft|feet|foot|')?\s*(?:side|front|rear|back)\s+setbacks?\b/g,
  /\bno (?:wider|deeper|longer) than\s+\d+\s*(?:ft|feet|foot|')?(?:\s+wide)?|\b(?:max(?:imum)? width|under|less than)\s+\d+\s*(?:ft|feet|foot|')\s+wide\b/g,
];
export const plain = (value) => String(value ?? "").toLowerCase().replace(/[’'`]/g, "").replace(/[^a-z0-9.]+/g, " ").replace(/\.(?!\d)/g, " ").replace(/\s+/g, " ").trim();
export const stem = (w) => w.length < 4 ? w : w.replace(/ies$/, "y").replace(/(ch|sh|x|ss|z)es$/, "$1").replace(/([^s])s$/, "$1");
export const listingWords = (value) => same(plain(value)).split(" ").filter(Boolean).map(stem);
export const contentWords = (value) => same(plain(value)).split(" ").filter((w) => w && !FILLER.has(w)).map(stem);
export const VOCABULARY_WORDS = new Set(VOCABULARY.flatMap((row) => plain(row.words).split(" ")).filter((w) => w.length > 4 && !/\d/.test(w)));

export function readText(raw) {
  const parsed = parseQuery(raw);
  let t = normalizeDescription(raw).toLowerCase();
  const phrases = [];
  for (const { phrase, re } of LISTING_PHRASES) t = t.replace(re, () => { if (!phrases.includes(phrase)) phrases.push(phrase); return " "; });
  const strip = (source) => { t = t.replace(new RegExp(`(?:\\b(?:no|not|without)\\s+(?:an?\\s+)?)?(?:${source})`, "g"), " "); };
  const f = parsed.filters;
  if (Object.hasOwn(f, "inLawSuite")) { strip("\\b(?:mother|father|parent)s?[\\s-]+in[\\s-]?laws?(?:\\s+(?:suites?|apartments?|quarters?))?"); strip(`(?:${IN_LAW})(?:\\s+suites?)?`); }
  if (Object.hasOwn(f, "garageADU")) strip(GARAGE_ADU);
  if (Object.hasOwn(f, "driveUnder")) strip(`(?:${DRIVE_UNDER})(?:\\s+(?:garages?|the house))?`);
  if (Object.hasOwn(f, "virtualTour")) strip(`\\b${TOUR}`);
  if (Object.hasOwn(f, "elevator")) strip(`\\b(?:${ELEVATOR})s?\\b`);
  if (Object.hasOwn(f, "elevated")) strip(`\\b(?:${RAISED})\\b${f.elevated ? "(?:\\s+foundations?)?" : ""}`);
  if (f.feature === "carriage house") strip("\\bcarriage houses?\\b");
  for (const re of COUNTED) t = t.replace(re, " ");
  // "no garage", "without a loft": the listing must not mention it.
  const excluded = [];
  t = t.replace(/\b(?:no|without)\s+(?:an?\s+|any\s+)?([a-z]{4,})\b/g, (all, w) => { if (FILLER.has(w)) return all; excluded.push(stem(w)); return " "; });
  // A number belongs to the word after it: "3-car garage" is not any listing with a 3 in it.
  const words = contentWords(t);
  for (let i = 0; i < words.length - 1; i++) if (/^\d+$/.test(words[i]) && !/\d/.test(words[i + 1])) { const span = words[i + 1] === "primary" && words[i + 2] ? 3 : 2; phrases.push(words.slice(i, i + span).join(" ")); words.splice(i, span); i--; }
  return { parsed, filters: f, phrases, words: [...new Set(words)], excluded };
}
