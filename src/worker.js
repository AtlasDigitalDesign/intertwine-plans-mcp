// Intertwine House Plans: Plan Finder, a read-only MCP server (Streamable HTTP, stateless).
// Lets AI assistants search Angela Kamer's house plans by the specs buyers ask about,
// and always answers with the plan's own page on intertwinehouseplans.com.
// MCP tools need no account or key. Storefront search has its own restricted route.
// Specs are baked in (plans.json). Photos, package prices, sale prices, the full write-up,
// study sets and the FAQ are read live from the store's public pages, cached for 30 minutes.
// If the store can't be reached, every tool still answers from the baked specs.
import BAKED_PLANS from "./plans.json" with { type: "json" };
import OPENAPI from "../openapi.json" with { type: "json" };
import { siteSearch, SearchBudget } from "./site-search.js";
import { contentWords, stem, plain } from "./search-vocab.js";
import { prepareChange, comparePlans } from "./shop-tools.js";
import { SCHEMAS } from "./schemas.js";
import { listPrompts, getPrompt } from "./prompts.js";
import { SIDE_GARAGE, sideEntryOnly } from "./families.js";
import { findTownRule, sideFromRule, rearFromRule, heightNote, coverageNote, setbackNote, smallNote, largeNote, maxHouseSqFt, sizeSetbacks, townReport, regionLabel, forArea, gv } from "./towns.js";
import { readTextFilter, textHit, hasText, requirements, closestPlans, whatBlocks, whyPlan, lookUpPlan, otherVersions, wordsUnknown, ft, topBaths } from "./match.js";
export { SearchBudget };

const SITE = "https://intertwinehouseplans.com";
const SERVER = { name: "intertwine-house-plans", title: "Intertwine House Plans: Plan Finder", version: "1.8.13",
  icons: [{ src: "https://agents.intertwinehouseplans.com/icon.png", mimeType: "image/png", sizes: ["256x256"] }] };
const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, GET, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version", "Access-Control-Expose-Headers": "Mcp-Session-Id" };
const UTM = "utm_source=mcp&utm_medium=agent&utm_campaign=plan_finder";
const LIVE_TTL_MS = 30 * 60 * 1000;
const MAX_IMAGES = 8;
const ICON_PNG = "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";
const INDEXNOW_KEY = "1bbbc00c3b0cf2cdf00c266ab54c3695";
// OpenAI plugin domain check: paste the token from platform.openai.com/plugins here, then deploy.
const OPENAI_APPS_CHALLENGE = "";
const GLAMA_CLAIM = "glama_claim_FedZeY2NDZq66_6CNoDKVam8Q3bKL0rr";

const FEATURES = ["elevated coastal", "pilings and stilts", "drive-under garage", "beach", "in-law suite", "elevator", "cottage", "carriage house", "garage ADU", "Low Country", "virtual tour", "reverse living", "narrow lot"];

const DESIGNER = {
  designer: "Angela Kamer, residential designer",
  store: SITE,
  background: "A professional spatial designer with a degree in Computer Graphics Technology from Purdue University and studies in interior architecture, with 16+ years of custom home design including a decade in custom construction in Charleston, SC. She specializes in resilient coastal homes for flood and hurricane zones and works remotely with owners and builders on the Gulf Coast and up the Atlantic coast.",
  sells: "Coastal and Southern house plans and garage ADU plans, sold direct from the designer.",
  formats: "Plan sets come as PDF, PDF plus Engineering CAD for an engineer or surveyor working from the design as drawn, PDF plus CAD for Design Modifications for the buyer's own designer to change the plan, or Chief Architect files. The CAD files are 2D .dwg exports from Chief Architect X18, not native AutoCAD drawings or a 3D model. Foundation can be chosen per plan; some foundations add a fee. get_plan lists the packages and prices for each plan.",
  studySets: "Most plans offer a $75 study set (dimensioned floor plans and elevations) so you can review the drawings and get builder pricing first. The full $75 is credited toward the construction set of the same plan for 12 months.",
  modifications: "Any plan can be changed. Modification quotes are free; most requests get an answer within 1 to 2 business days.",
  modificationRequest: `${SITE}/pages/modification-request`,
  note: "Buying direct from the designer means the plan, the changes and the questions all go to the person who drew it.",
};

// Help topics. Text is from the store's own pages; the FAQ is read live.
const HELP = {
  whats_included: { title: "What's in a plan set", url: `${SITE}/pages/whats-included`, text:
    "PDF set: cover sheet with general notes, foundation plan, floor plans with dimensions, exterior elevations, cross section, door and window schedules, roof plan, electrical plans, and cabinetry elevations on most plans (ask to confirm). Not included: architectural or engineering stamp, site plan, mechanical drawings, plumbing drawings and energy calculations; those are handled locally when required. PDF plus Engineering CAD: .dwg files for a structural engineer or surveyor to work from the design as drawn, not intended for design changes, plus the PDF set. PDF plus CAD for Design Modifications: .dwg files the buyer's own designer can use to change the plan, plus the PDF set; they are 2D exports from Chief Architect X18, not native AutoCAD drawings or a 3D model, so the designer should confirm they can work from them before purchase (CAD export disclaimer: https://intertwinehouseplans.com/pages/cad-export-disclaimer). Chief Architect purchase: .plan and .layout files for the current Chief Architect (X18) or Home Designer 2027, all materials and textures for 3D viewing, and the PDF set. Readable Reverse add-on: a right-reading mirror image of the plan with all dimensions and text still readable." },
  study_sets: { title: "Study sets, $75", url: `${SITE}/collections/study-sets`, text:
    "A study set is a reduced-size PDF of one plan's fully dimensioned floor plans and exterior elevations: every level of living space, all four sides, door and window schedules, and a specification sheet (heated area by floor, porches, garage, footprint, ceiling heights, foundation type, roof pitch). It is enough to get two or three builders to price the house and to check the house on your lot. The full $75 is credited against the construction set for that plan for twelve months. It is not buildable: no usable scale, foundation plan, framing, sections or electrical, and no license to build. get_plan shows whether a plan has one and links it." },
  modifications: { title: "Changing a plan", url: `${SITE}/pages/modification-request`, text:
    "Every plan can be changed to fit the lot and the way the buyer lives: adjusting the footprint, swapping a foundation type, adding a bedroom, redesigning an outdoor space. Quotes are free. Submit the modification request form and the designer reviews it; most requests get an answer within 1 to 2 business days." },
  cost_to_build: { title: "Cost to build", url: `${SITE}/pages/cost-to-build`, text:
    "The store deliberately does not publish a cost-to-build calculator. Calculators apply a national cost database to square footage, but most of the budget depends on things they cannot see: the lot (slope, soil, clearing, utility runs, access), the foundation the site and flood zone require, the finish level, local labor and current material prices, and local engineering, elevation and energy requirements. The advice: get a range, not a bid, from two or three local builders using a dimensioned floor plan, elevations and the lot address; the spread between them is the useful number. A $75 study set gives builders enough to price from and is credited toward the plan." },
  built_homes: { title: "Plans that have been built", url: `${SITE}/pages/explore-our-built-house-plans`, text:
    "Photographs of finished houses built from the catalog, as builders and owners completed them. Built examples include Magnolia Cottage (elevated coastal cottage), the Winthrop garage ADU and Little Maple. The page also features the garage ADU family (Winthrop, Wilbury, Perry, Cliffwood, Meyer) and the Magnolia and Palmetto Beach Huts.",
    plans: ["magnolia-cottage", "winthrop-garage-adu-plan-1-bedroom", "little-maple"] },
  faq: { title: "Frequently asked questions", url: `${SITE}/pages/faq`, text: "Read live from the store's FAQ page." },
};

const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const TOOLS = [
  { name: "search_plans", title: "Search house plans",
    description: "Find house plans in the Intertwine House Plans catalog (70 plan sets by residential designer Angela Kamer) that match a buyer's requirements. Use this first when someone describes the house they want: bedrooms, baths, size, width, an elevated or pilings foundation, an elevator, a drive-under garage, an in-law suite, a garage apartment, a virtual tour, a style or a budget. All filters are optional and combine with AND; leave out any the buyer didn't mention. Returns { count, plans[] } where count is the total number of matches and plans holds up to `limit` of them, plans with exactly the requested bedrooms first, each with name, why it matches, subtitle, bedrooms (and optional bedrooms), baths (and an optional bath), heated sq ft, stories, footprint, foundation, features, starting price (plus the regular price when a sale is on), one photo URL and the plan's page URL. When nothing meets every requirement, count is 0 and closest[] holds up to three near plans, each with missesOn (what it misses, in plain words), and whatToLoosen names the requirements that rule plans out; present those as near matches, not matches. Use get_plan for everything about one plan, plans_for_lot when the buyer gives lot dimensions, and list_features to see which style and feature values exist. Read-only; it never buys or changes anything.",
    inputSchema: { type: "object", additionalProperties: false, properties: {
      minBedrooms: { type: "number", minimum: 0, description: "Fewest bedrooms. Counts optional bedrooms, so a 3-bedroom plan with an optional 4th matches minBedrooms 4." },
      maxBedrooms: { type: "number", minimum: 0, description: "Most bedrooms, counting only standard bedrooms." },
      minBathrooms: { type: "number", minimum: 0, description: "Fewest bathrooms; half baths count as 0.5 (for example 2.5). Counts an optional bath, so a 3.5 to 4.5 bath plan matches minBathrooms 4." },
      minSqFt: { type: "number", minimum: 0, description: "Smallest heated (living) area in square feet. Garages, porches and ground-level storage aren't included." },
      maxSqFt: { type: "number", minimum: 0, description: "Largest heated (living) area in square feet." },
      stories: { type: "integer", minimum: 1, maximum: 3, description: "Exact number of stories as the plan lists them (the catalog has 1- and 2-story plans)." },
      maxWidthFt: { type: "number", minimum: 0, description: "Widest the house footprint can be, in feet. For a full lot check with setbacks, use plans_for_lot instead." },
      maxDepthFt: { type: "number", minimum: 0, description: "Deepest the house footprint can be, in feet." },
      elevated: { type: "boolean", description: "true for plans built on a raised foundation (pilings, piers or an elevated base) for flood zones and coastal lots; false for plans that are not raised." },
      elevator: { type: "boolean", description: "true for plans with an elevator." },
      driveUnder: { type: "boolean", description: "true for plans with a drive-under garage beneath the living floors." },
      inLawSuite: { type: "boolean", description: "true for plans with a bedroom and full bath set apart for a guest or relative." },
      garageADU: { type: "boolean", description: "true for detached garage plans that include an apartment or ADU above or beside the garage." },
      virtualTour: { type: "boolean", description: "true for plans with a 360-degree virtual tour (an interactive walkthrough) on the plan page." },
      feature: { type: "string", enum: FEATURES, description: "One style or feature to filter by, case-insensitive. Use pilings and stilts or elevated coastal for raised coastal homes, reverse living for the kitchen and living room on the top floor, and narrow lot for houses 35 feet wide or less. list_features shows how many plans carry each value." },
      text: { type: "string", description: "Anything the other filters don't cover, in the buyer's words: a room or detail (screened porch, bunk room, golf cart garage, walkout basement), or a plan name. Every word has to appear in the plan's listing or write-up, in any order; spelling, plurals and hyphens don't matter. House words such as stilts or mother-in-law suite are read as the matching filter, and readTextAs shows how the text was read." },
      maxPrice: { type: "number", minimum: 0, description: "Highest starting price in US dollars, using the current price (sale price when a sale is on)." },
      limit: { type: "integer", minimum: 1, maximum: 25, default: 10, description: "How many plans to return (1 to 25). count still reports every match." } } },
    annotations: { title: "Search house plans", ...RO } },
  { name: "get_plan", title: "Get one plan",
    description: "Get the complete record for one house plan. Use this after search_plans or plans_for_lot, or when the buyer names a plan. Accepts the plan's name, any other name it is published under, or its URL handle (for example The Heron, Lambert's Cottage or the-heron); matching is case-insensitive, ignores a leading \"The\", allows a small misspelling and falls back to part of a name. Returns specs (bedrooms, baths, heated and total sq ft, stories, width, depth, max ridge height, ceilings, roof pitch, framing, garage, ground level), yes/no flags for elevated, elevator, drive-under, in-law suite and garage ADU, the narrowest lot it suits, foundation options with any added fee, every package (PDF, PDF plus Engineering CAD, PDF plus CAD for Design Modifications, Chief Architect) with current and regular price, image URLs, the full design write-up, the $75 study set link, the change request link with the plan filled in, other versions of the same design and how they differ (otherVersions), a built-home link when one exists, other published names and the plan page URL. If no plan matches, it returns an error with the closest plan names. Read-only.",
    inputSchema: { type: "object", additionalProperties: false, properties: { plan: { type: "string", minLength: 1, description: "Plan name, other published name, or URL handle, for example \"The Heron\", \"Lambert's Cottage\" or \"the-heron\"." } }, required: ["plan"] },
    annotations: { title: "Get one plan", ...RO } },
  { name: "plans_for_lot", title: "Plans that fit a lot",
    description: "Find the plans whose house footprint fits a specific lot. Use this when the buyer gives a lot width, with or without the depth; use search_plans when they only describe the house. Subtracts the setbacks from the lot (side setback from each side, plus front and rear), then returns { buildableArea, setbacksUsed, matches, plans[], nearMisses[], townRules, ifTheBuildableAreaChanges, lotFitPage, note }: the buildable rectangle, the setbacks used with the assumed ones named, the number of plans that fit, up to `limit` of them with the same fields as search_plans (plans with nothing to check first, then the largest), plans over by 2 feet or less with how far over, and the store's lot fit page opened on the same lot. Give town, state and district for one of the NC and SC beach towns on file: the town's published setbacks then fill in wherever the buyer gave none, and townRules carries those setbacks, the height limit and how the town measures it, coverage, the flood height rule, any foundation rule, a link to that section of the town's own code, the date it was read and how current the online code is. The district is always needed: without it, or if the state does not match the town on file or cannot be read, no town setbacks are applied and townRules says why and lists the districts on file so you can ask the buyer. A plan whose listed ridge height is over that limit as drawn gets a heightNote. With a lot depth, a plan whose width times depth is more ground than the town's coverage limit gives on that lot gets a coverageNote. A plan with garage doors on the side only gets a garageNote with the room the lot leaves beside the house. ifTheBuildableAreaChanges shows how many plans fit, and which are added or lost, with a foot or two more or less buildable width or depth; use it to compare two lots or to say which measurement to confirm, never to suggest a setback can be changed. Tell the buyer which setbacks were assumed and which came from the town. This is a first screen only. Setbacks, flood zone, height limits and local codes must be confirmed with the jurisdiction and the designer. Read-only.",
    inputSchema: { type: "object", additionalProperties: false, properties: {
      lotWidthFt: { type: "number", exclusiveMinimum: 0, description: "Lot width along the street, in feet." },
      lotDepthFt: { type: "number", exclusiveMinimum: 0, description: "Lot depth from street to rear line, in feet. Leave it out if the buyer doesn't know; only the width is checked then." },
      sideSetbackFt: { type: "number", minimum: 0, default: 5, description: "Required setback on each side, in feet. Defaults to 5 if the buyer doesn't know." },
      frontSetbackFt: { type: "number", minimum: 0, default: 20, description: "Required front setback, in feet. Defaults to 20." },
      rearSetbackFt: { type: "number", minimum: 0, default: 15, description: "Required rear setback, in feet. Defaults to 15." },
      town: { type: "string", maxLength: 80, description: "Town the lot is in, for example Oak Island, NC. Published zoning numbers are on file for 25 NC and SC beach towns, each read from the town's own code, and for the Outer Banks outside the towns: Dare County (Hatteras Island villages such as Avon, Buxton and Rodanthe, and Colington) and the Currituck Outer Banks (Corolla), read from each county's code. Give the town name; put the state in state. For any other town the answer says none are on file and uses the buyer's setbacks or the defaults." },
      district: { type: "string", maxLength: 40, description: "Zoning district in that town, for example R-7. It is on the town's zoning map or the tax record. Always give it when a town is given: without it no town setbacks are applied and the answer lists the districts on file to ask about." },
      state: { type: "string", maxLength: 20, description: "State the lot is in, for example NC. If it does not match the town on file, no town numbers are applied and the answer says so." },
      cornerLot: { type: "boolean", description: "true if the lot is on a corner. The street side then uses the town's corner number where it has one, or streetSideSetbackFt." },
      streetSideSetbackFt: { type: "number", minimum: 0, description: "Setback on the street side of a corner lot, in feet. Only used with cornerLot." },
      elevated: { type: "boolean", description: "true to return only raised-foundation plans (pilings, piers or elevated CMU)." },
      minBedrooms: { type: "number", minimum: 0, description: "Fewest bedrooms, counting optional bedrooms." },
      limit: { type: "integer", minimum: 1, maximum: 25, default: 10, description: "How many fitting plans to return (1 to 25): plans with nothing to check first, then by heated area, largest first." } },
      required: ["lotWidthFt"] },
    annotations: { title: "Plans that fit a lot", ...RO } },
  { name: "compare_plans", title: "Compare plans side by side",
    description: "Compare two to four house plans from this catalog. Use this when the buyer is deciding between named plans, or between versions of one design. Takes plan names as get_plan does. Returns { plans[], differences[], same, note }: differences lists only the specs that are not the same (price, size, rooms, width, depth, height, foundation, garage, elevator and so on), with values in the same order as plans, and same lists what they share. A value the listing doesn't give reads \"not listed\". Read-only.",
    inputSchema: { type: "object", additionalProperties: false, properties: {
      plans: { type: "array", minItems: 2, maxItems: 4, items: { type: "string", minLength: 1 }, description: "Two to four plan names, for example [\"The Macy\", \"The Macy II\"]." } }, required: ["plans"] },
    annotations: { title: "Compare plans side by side", ...RO } },
  { name: "prepare_change_request", title: "Prepare a change request",
    description: "Get a buyer's changes ready to send to the designer. Use this when the buyer likes a plan but wants something different: a narrower footprint, another bedroom, a different foundation, an elevator. Takes the plan and the changes in the buyer's own words. Returns { requestLink, changes[], textToPaste, alreadyDrawn[], foundationOnPlanPage[], whatHappensNext[], note }: a link to the store's free quote form with the plan and the list filled in, the same list as text, any plan that already has what was asked for, and any foundation the plan page already offers. It sends nothing: the buyer opens the link, adds a name and email, and submits. It gives no price and can't say whether a change will work; the designer does both in a free quote. Leave names, emails, phone numbers and street addresses out of the changes. Read-only.",
    inputSchema: { type: "object", additionalProperties: false, properties: {
      plan: { type: "string", minLength: 1, description: "Plan name, other published name, or URL handle." },
      changes: { type: "array", minItems: 1, maxItems: 12, items: { type: "string", minLength: 2, maxLength: 300 }, description: "Each change the buyer wants, one per item, in their words, for example [\"make it 2 feet narrower\", \"add a fourth bedroom\"]." },
      foundation: { type: "string", maxLength: 100, description: "The foundation the buyer wants, if they named one, for example crawlspace." } }, required: ["plan", "changes"] },
    annotations: { title: "Prepare a change request", ...RO } },
  { name: "list_features", title: "List styles and features",
    description: "List every style and feature value the catalog uses, with how many plans carry each. Takes no arguments. Returns { totalPlans, features } where features maps each value (for example \"elevated coastal\": 41, \"elevator\": 24) to its count across all 70 plan sets; a plan can carry several. Use this to see what the catalog offers before searching, or to pick a valid `feature` value for search_plans. It returns counts only; use search_plans to get the plans themselves. Read-only.",
    inputSchema: { type: "object", additionalProperties: false, properties: {} },
    annotations: { title: "List styles and features", ...RO } },
  { name: "about_designer", title: "About the designer",
    description: "Get background on the designer and how buying from her works. Takes no arguments. Returns a fixed summary: designer (Angela Kamer, residential designer), background (training and coastal experience), what the store sells, plan set formats, how $75 study sets work and are credited, how modifications are quoted, the modification request link, the number of plans and the list of buying_help topics. Use this when the buyer asks who drew the plans or how ordering works in general; use buying_help for a specific pre-purchase question and get_plan for a specific plan. Read-only.",
    inputSchema: { type: "object", additionalProperties: false, properties: {} },
    annotations: { title: "About the designer", ...RO } },
  { name: "buying_help", title: "Buying help",
    description: "Answer a buyer's question before purchase using the store's own help pages. Pick one topic: whats_included (what a plan set contains and doesn't), study_sets (the $75 preview set and its credit), modifications (how changes are quoted and requested), cost_to_build (why there is no calculator and how to get a real number), built_homes (plans that have been built, with photos) or faq (the store's live FAQ). For faq, pass `question` to get the five closest entries. Returns { topic, title, page } with the answer text; faq adds questions[] (question and answer pairs) and built_homes adds plans[] in search_plans form. Use get_plan for questions about one plan's specs or price. Read-only.",
    inputSchema: { type: "object", additionalProperties: false, properties: {
      topic: { type: "string", enum: Object.keys(HELP), description: "Which help topic to return; see the description for what each covers." },
      question: { type: "string", description: "Only used with topic faq: the buyer's question or a few words from it, for example license, permit or engineer. Returns the five closest entries." } }, required: ["topic"] },
    annotations: { title: "Buying help", ...RO } },
];

for (const t of TOOLS) t.outputSchema = SCHEMAS[t.name];

// ---------- helpers ----------
const link = (u) => `${u}${u.includes("?") ? "&" : "?"}${UTM}`;
// Objects go out twice: as structuredContent for clients that read it, and as the same JSON in a text block for the rest.
const text = (obj) => {
  if (typeof obj === "string") return { content: [{ type: "text", text: obj }] };
  const body = JSON.stringify(obj, (k, v) => (v === null ? undefined : v), 1); // a blank stays out, never null
  return { content: [{ type: "text", text: body }], structuredContent: JSON.parse(body) };
};
const ok = (id, result) => ({ jsonrpc: "2.0", id, result });
const fail = (id, code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
const json = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...CORS, ...extra } });
const n = (x) => (x === undefined || x === null || x === "" ? undefined : Number(x));
const lim = (x, d = 10) => Math.min(25, Math.max(1, Number(x) || d));
const money = (x) => (x === undefined || x === null || x === "" ? undefined : Math.round(Number(x) * 100) / 100);

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—", hellip: "…" };
export function htmlToText(html = "") {
  return String(html)
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/(p|h[1-6]|li|div|ul)>/gi, "\n").replace(/<br\s*\/?>/gi, "\n").replace(/<li[^>]*>/gi, "- ")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#?\w+);/g, (m, e) => (e[0] === "#" && /^#\d+$/.test(e) ? String.fromCharCode(Number(e.slice(1))) : ENTITIES[e] ?? m))
    .replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
}

// Drop the CTA and the boilerplate designer bio from a product write-up.
export function writeUp(html) {
  let t = htmlToText(html);
  const cut = t.search(/\n\s*Meet the Designer\b/i);
  if (cut > 0) t = t.slice(0, cut);
  t = t.replace(/^(Would you like to customize this plan\?[^\n]*\n)?(Modify This Plan\n)?/i, "");
  return t.length > 3000 ? `${t.slice(0, 3000).replace(/\s+\S*$/, "")} …` : t;
}

// ---------- live store data ----------
let LIVE = null; // { at, byHandle, faq }

// Plan specs. src/plans.json is the fallback; the store is the source. The theme view
// /collections/all?view=plan-specs (templates/collection.plan-specs.liquid, Dec 21 2026) returns every plan's
// plan_specs metafields and collection handles in one request. Each field the store provides replaces the
// baked value; any field it lacks, or a failed read, keeps the baked value. A plan that exists only in the store
// is added with the fields the store gives. PLANS always holds the current merged list.
let PLANS = BAKED_PLANS;
let SPECS = { source: "file" };
const FEATURE_COLLECTIONS = { "elevated-coastal-house-plans": "elevated coastal", "house-plans-on-pilings-and-stilts": "pilings and stilts",
  "drive-under-house-plans": "drive-under garage", "beach-house-plans": "beach", "house-plans-with-in-law-suite": "in-law suite",
  "house-plans-with-elevator": "elevator", "beach-cottage-house-plans": "cottage", "carriage-house-plans": "carriage house",
  "garage-adu-plans": "garage ADU", "low-country-house-plans": "Low Country",
  "house-plans-with-virtual-tours": "virtual tour", "reverse-living-house-plans": "reverse living", "narrow-lot-house-plans": "narrow lot" };
const FLAG_COLLECTIONS = { elevator: "house-plans-with-elevator", inLawSuite: "house-plans-with-in-law-suite",
  driveUnder: "drive-under-house-plans", garageADU: "garage-adu-plans", virtualTour: "house-plans-with-virtual-tours" };
const specNum = (v) => { const m = String(v ?? "").replace(/,/g, "").match(/-?\d+(?:\.\d+)?/); return m ? Number(m[0]) : undefined; };
const specText = (v) => { const t = typeof v === "string" ? v.trim() : ""; return t && t.length <= 120 ? t : undefined; };
function specList(v) {
  if (Array.isArray(v)) return v.map(specText).filter(Boolean);
  if (typeof v === "string") { try { const a = JSON.parse(v); if (Array.isArray(a)) return a.map(specText).filter(Boolean); } catch { /* plain text */ } }
  return undefined;
}
// One store record to plan fields. Only fields with a usable value are returned.
export function specsFromStore(r) {
  const out = {};
  const put = (k, v) => { if (v !== undefined && !(typeof v === "number" && !Number.isFinite(v))) out[k] = v; };
  // The store title is "Name | What it is | 1,784 Sq Ft | 3BR 2BA"; the middle part is the subtitle.
  const says = String(r.t ?? "").split("|").slice(1).map((x) => x.trim()).filter((x) => x && !/\bsq\.? ?ft\b|^\d[\d.-]*\s*(?:br|ba)\b|^studio \d/i.test(x)).join(" | ");
  put("subtitle", specText(says));
  put("heatedSqFt", specNum(r.sq)); put("totalSqFt", specNum(r.tsq));
  put("bedrooms", specNum(r.bd)); put("optionalBedrooms", specNum(r.obd)); put("bathrooms", specNum(r.ba));
  // 1.8.8: an optional bath, from its own field once the theme view sends one (oba), or from a bath range in the title ("3.5-4.5BA").
  const bathRange = String(r.t ?? "").match(/(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)\s*BA\b/i);
  put("optionalBathrooms", specNum(r.oba) ?? (bathRange && Number(bathRange[1]) === specNum(r.ba) && Number(bathRange[2]) > Number(bathRange[1]) ? Number(bathRange[2]) - Number(bathRange[1]) : undefined));
  put("stories", specNum(r.st)); put("widthFt", specNum(r.w)); put("depthFt", specNum(r.d));
  put("foundation", specText(r.fd)); put("groundLevel", specText(r.gl)); put("maxRidgeHeight", specText(r.rh));
  put("garage", specText(r.ga)); put("ceilings", specText(r.ce)); put("roofPitch", specText(r.rp)); put("framing", specText(r.fr));
  const aka = specList(r.aka); if (aka && aka.length) out.alsoKnownAs = aka;
  const ev = specText(r.ev);
  if (ev) out.elevated = /^elevated$/i.test(ev);
  else if (r.ef === true || r.ef === false) out.elevated = r.ef;
  else if (r.ef === "true" || r.ef === "false") out.elevated = r.ef === "true";
  if (Array.isArray(r.c)) {
    const c = new Set(r.c.map(String));
    for (const [flag, handle] of Object.entries(FLAG_COLLECTIONS)) out[flag] = c.has(handle);
    out.features = Object.entries(FEATURE_COLLECTIONS).filter(([handle]) => c.has(handle)).map(([, f]) => f);
  }
  return out;
}
const SPEC_FIELDS = ["heatedSqFt", "totalSqFt", "bedrooms", "optionalBedrooms", "bathrooms", "stories", "widthFt", "depthFt", "foundation",
  "elevated", "elevator", "inLawSuite", "driveUnder", "garageADU", "virtualTour", "features"];
// Merge the store's records over the baked list. Returns { plans, report } where report counts, without any buyer data,
// how many plans came from the store, which baked fields were kept for lack of a store value, and store-only plans.
export function mergeSpecs(baked, records) {
  const byHandle = new Map();
  for (const r of records || []) if (r && typeof r.h === "string" && /^[a-z0-9-]+$/.test(r.h)) byHandle.set(r.h, r);
  const report = { fromStore: 0, kept: {}, changed: {}, storeOnly: [], notInStore: [] };
  const plans = baked.map((p) => {
    const r = byHandle.get(p.handle);
    if (!r) { report.notInStore.push(p.handle); return p; }
    byHandle.delete(p.handle);
    report.fromStore++;
    const live = specsFromStore(r);
    for (const k of SPEC_FIELDS) {
      if (!Object.hasOwn(live, k)) report.kept[k] = (report.kept[k] || 0) + 1;
      else if (JSON.stringify(k === "features" ? [...live[k]].sort() : live[k]) !== JSON.stringify(k === "features" ? [...(p[k] || [])].sort() : p[k])) report.changed[k] = (report.changed[k] || 0) + 1;
    }
    return { ...p, ...live };
  });
  for (const [handle, r] of byHandle) {
    const live = specsFromStore(r);
    const title = specText(r.t) || handle;
    const [name, subtitle] = title.split(" | ");
    plans.push({ handle, name: name.trim(), subtitle: subtitle?.trim(), url: `${SITE}/products/${handle}`,
      planType: specText(r.ty), features: [], ...live, liveOnly: true });
    report.storeOnly.push(handle);
  }
  return { plans, report };
}
async function loadSpecs(fetcher, opts) {
  const records = [];
  for (let page = 1; page <= 3; page++) {
    const res = await fetcher(`${SITE}/collections/all?view=plan-specs${page > 1 ? `&page=${page}` : ""}`, opts);
    if (!res.ok) throw new Error(`plan specs ${res.status}`);
    const data = JSON.parse(await res.text());
    if (!data || data.v !== 1 || !Array.isArray(data.plans)) throw new Error("plan specs shape");
    records.push(...data.plans);
    if (!data.next) break;
  }
  // A short or empty read means the view is broken or missing; keep the baked list rather than lose plans.
  if (records.length < Math.floor(BAKED_PLANS.length * 0.8)) throw new Error("plan specs short");
  return records;
}
export function _setPlans(v) { PLANS = v; }

// studyMap: the theme's /collections/all?view=study-map (theme 1.67, Nov 16 2026), the store's own
// plan-to-study-set link: { price, plans: [{ h: plan handle, t: "own" | "made_to_order", v: variant id }] }.
// Same rule as the plan page: a plan's own set; the $75 made-to-order set for other house plans;
// none for garage and ADU plans. Without it, fall back to guessing "<plan handle>-study-set".
export function buildLive(products = [], faq = [], studyMap = null) {
  const byHandle = {};
  const all = new Map(products.map((p) => [p.handle, p]));
  const byVariant = new Map();
  for (const p of products) for (const v of p.variants || []) if (v.id != null) byVariant.set(String(v.id), p);
  const mapByHandle = studyMap ? new Map(studyMap.plans.map((e) => [e.h, e])) : null;
  const setPrice = (sp) => { const xs = (sp.variants || []).map((v) => Number(v.price)).filter((x) => x > 0); return xs.length ? money(Math.min(...xs)) : undefined; };
  for (const p of products) {
    const variants = (p.variants || []).filter((v) => v.available !== false);
    const vs = variants.length ? variants : (p.variants || []);
    const prices = vs.map((v) => Number(v.price)).filter((x) => x > 0);
    const regs = vs.map((v) => Number(v.compare_at_price || v.price)).filter((x) => x > 0);
    const packages = {};
    const foundations = new Set();
    for (const v of vs) {
      const pkg = (v.option1 || v.title || "").replace(/\s*\(\$[\d,.]+\)\s*$/, "").trim();
      if (v.option2) foundations.add(v.option2);
      const price = Number(v.price), reg = Number(v.compare_at_price || v.price);
      if (!packages[pkg] || price < packages[pkg].price) packages[pkg] = { name: pkg, price: money(price), regularPrice: reg > price ? money(reg) : undefined };
    }
    let studySet, noStudySet = false;
    const entry = mapByHandle ? mapByHandle.get(p.handle) : undefined;
    if (entry && entry.t === "own" && byVariant.get(String(entry.v))) {
      const sp = byVariant.get(String(entry.v));
      studySet = { url: link(`${SITE}/products/${sp.handle}`), price: setPrice(sp), creditedTowardPlan: true };
    } else if (entry && entry.t === "made_to_order") {
      studySet = { url: link(`${SITE}/products/${p.handle}`), price: Number(studyMap.price) || 75, creditedTowardPlan: true, madeToOrder: true,
        howToOrder: "Requested from the study set button on the plan page; made for this plan and emailed within 2 to 4 business days." };
    } else if (mapByHandle && !entry) {
      noStudySet = true; // garage and ADU plans: no study set is offered
    } else {
      const ss = all.get(`${p.handle}-study-set`);
      if (ss) studySet = { url: link(`${SITE}/products/${ss.handle}`), price: setPrice(ss), creditedTowardPlan: true };
    }
    byHandle[p.handle] = {
      images: (p.images || []).slice(0, MAX_IMAGES).map((i) => ({ url: i.src, alt: i.alt || undefined })),
      priceFrom: prices.length ? money(Math.min(...prices)) : undefined,
      regularFrom: regs.length ? money(Math.min(...regs)) : undefined,
      onSale: prices.length && regs.length ? Math.min(...regs) > Math.min(...prices) : false,
      packages: Object.values(packages),
      foundationOptions: [...foundations],
      description: writeUp(p.body_html),
      sideGarage: p.body_html ? sideEntryOnly(p.body_html) : undefined,
      studySet,
      noStudySet,
    };
  }
  return { at: Date.now(), byHandle, faq, studyMap };
}

export function parseFaq(html = "") {
  const out = [];
  for (const m of String(html).matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(m[1]);
      for (const d of [].concat(data, data["@graph"] || [])) {
        if (d && d["@type"] === "FAQPage") for (const q of d.mainEntity || []) {
          const a = q.acceptedAnswer && (q.acceptedAnswer.text || "");
          if (q.name && !out.some((x) => x.question === q.name)) out.push({ question: q.name, answer: htmlToText(a) });
        }
      }
    } catch { /* skip a bad block */ }
  }
  return out;
}

async function loadLive(fetcher = fetch) {
  if (LIVE && Date.now() - LIVE.at < LIVE_TTL_MS) return LIVE;
  try {
    const opts = { cf: { cacheTtl: 1800, cacheEverything: true }, headers: { "User-Agent": "IntertwinePlanFinder/1.2 (+https://agents.intertwinehouseplans.com)" } };
    const [pr, fr, mr, sr] = await Promise.all([fetcher(`${SITE}/products.json?limit=250`, opts), fetcher(`${SITE}/pages/faq`, opts).catch(() => null),
      fetcher(`${SITE}/collections/all?view=study-map`, opts).catch(() => null), loadSpecs(fetcher, opts).catch((e) => e)]);
    if (Array.isArray(sr)) {
      const { plans, report } = mergeSpecs(BAKED_PLANS, sr);
      PLANS = plans;
      SPECS = { source: "store", at: Date.now(), ...report };
      // Counts and handles only; never buyer text.
      const kept = Object.values(report.kept).reduce((a, b) => a + b, 0);
      if (kept || report.storeOnly.length || report.notInStore.length) console.warn("plan_specs_partial", JSON.stringify({ kept: report.kept, storeOnly: report.storeOnly, notInStore: report.notInStore }));
    } else {
      SPECS = { source: SPECS?.source === "store" ? "store (previous read)" : "file", at: Date.now(), error: String(sr?.message || sr).slice(0, 80) };
      console.warn("plan_specs_fallback", SPECS.error);
    }
    if (!pr.ok) throw new Error(`products ${pr.status}`);
    const { products } = await pr.json();
    const faq = fr && fr.ok ? parseFaq(await fr.text()) : (LIVE ? LIVE.faq : []);
    let studyMap = null;
    if (mr && mr.ok) { try { const m = JSON.parse(await mr.text()); if (m && Array.isArray(m.plans) && m.plans.length) studyMap = m; } catch { /* not the map */ } }
    if (!studyMap && LIVE && LIVE.studyMap) studyMap = LIVE.studyMap;
    LIVE = buildLive(products, faq, studyMap);
  } catch (e) {
    if (!LIVE) LIVE = { at: Date.now() - LIVE_TTL_MS + 60000, byHandle: {}, faq: [], error: String(e.message || e) };
  }
  return LIVE;
}
export function _setLive(v) { LIVE = v; }

// ---------- shaping ----------
function photo(live, p) { const l = live?.byHandle?.[p.handle]; return l && l.images[0] ? l.images[0].url : undefined; }
function price(live, p) {
  const l = live?.byHandle?.[p.handle];
  if (!l || l.priceFrom === undefined) return { priceFrom: p.priceFrom };
  return { priceFrom: l.priceFrom, regularPrice: l.onSale ? l.regularFrom : undefined, onSale: l.onSale || undefined };
}
// 1.8.8: garage doors on the side only, from the plan page's own text, or from the list when that text is missing.
// The 24 ft: three city codes read on Dec 25, 2026 set it for side garages: Murrieta CA 16.34.080(C)(1)(a), Danville CA 32-22.13(b),
// University Park TX Article 7. No town on file was checked for a rule of its own.
const TURN_IN_FT = 24, TURN_IN = `Where city codes set a number for this, ${TURN_IN_FT} ft is common.`;
const sideGarage = (p, live) => live?.byHandle?.[p.handle]?.sideGarage ?? SIDE_GARAGE.has(p.handle);
const brief = (p, live, why) => ({ name: p.name, why: why || undefined, subtitle: p.subtitle, bedrooms: p.bedrooms, optionalBedrooms: p.optionalBedrooms || undefined, bathrooms: p.bathrooms, optionalBathrooms: p.optionalBathrooms || undefined, heatedSqFt: p.heatedSqFt,
  stories: p.stories, footprint: `${p.widthFt} ft wide x ${p.depthFt} ft deep`, foundation: p.foundation, features: p.features, ...price(live, p), image: photo(live, p),
  virtualTourUrl: p.virtualTour ? `${link(p.url)}#tour-360` : undefined, url: link(p.url) });
const full = (p, live) => {
  const l = live?.byHandle?.[p.handle] || {};
  const builtExample = HELP.built_homes.plans.includes(p.handle) ? link(HELP.built_homes.url) : undefined;
  return { ...brief(p, live), totalSqFt: p.totalSqFt, widthFt: p.widthFt, depthFt: p.depthFt, maxRidgeHeight: p.maxRidgeHeight,
    elevated: p.elevated, elevator: p.elevator, driveUnder: p.driveUnder, inLawSuite: p.inLawSuite, garageADU: p.garageADU, virtualTour: p.virtualTour,
    garage: p.garage, garageNote: sideGarage(p, live) ? `The garage doors are on the side, so allow extra width there for cars to turn in. ${TURN_IN}` : undefined, groundLevel: p.groundLevel, ceilings: p.ceilings, roofPitch: p.roofPitch, framing: p.framing,
    fitsLotsFromFt: p.fitsLotsFromFt, foundationOptions: l.foundationOptions?.length ? l.foundationOptions : undefined,
    packages: l.packages?.length ? l.packages : undefined,
    images: l.images?.length ? l.images : undefined,
    studySet: l.studySet || (l.noStudySet ? undefined : (p.studySetAvailable ? { url: link(`${SITE}/collections/study-sets`), price: 75, creditedTowardPlan: true } : undefined)),
    requestChanges: changeLink(p, live), builtExample,
    otherVersions: versions(p),
    alsoKnownAs: p.alsoKnownAs, summary: p.summary, description: l.description || undefined,
    designer: DESIGNER.designer, pricesAsOf: live?.at && !live.error ? new Date(live.at).toISOString() : undefined };
};

function versions(p) {
  const list = otherVersions(p, PLANS).map((v) => ({ name: v.plan.name, differs: v.differs, url: link(v.plan.url) }));
  return list.length ? list : undefined;
}

// ---------- search ----------
export function search(a = {}, live = LIVE) {
  let r = PLANS;
  const f = (cond) => { r = r.filter(cond); };
  if (n(a.minBedrooms) !== undefined) f((p) => p.bedrooms + (p.optionalBedrooms || 0) >= n(a.minBedrooms));
  if (n(a.maxBedrooms) !== undefined) f((p) => p.bedrooms <= n(a.maxBedrooms));
  if (n(a.minBathrooms) !== undefined) f((p) => topBaths(p) >= n(a.minBathrooms));
  if (n(a.minSqFt) !== undefined) f((p) => p.heatedSqFt >= n(a.minSqFt));
  if (n(a.maxSqFt) !== undefined) f((p) => p.heatedSqFt <= n(a.maxSqFt));
  if (n(a.stories) !== undefined) f((p) => p.stories === n(a.stories));
  if (n(a.maxWidthFt) !== undefined) f((p) => p.widthFt <= n(a.maxWidthFt));
  if (n(a.maxDepthFt) !== undefined) f((p) => p.depthFt <= n(a.maxDepthFt));
  if (n(a.maxPrice) !== undefined) f((p) => (live?.byHandle?.[p.handle]?.priceFrom ?? p.priceFrom) <= n(a.maxPrice));
  for (const k of ["elevated", "elevator", "driveUnder", "inLawSuite", "garageADU", "virtualTour"]) if (typeof a[k] === "boolean") f((p) => p[k] === a[k]);
  if (a.feature) f((p) => p.features.map((x) => x.toLowerCase()).includes(String(a.feature).toLowerCase()));
  if (a.text) { const t = readTextFilter(a.text, PLANS, live); const read = withText(a, t); if (read !== a) return search(read, live); if (hasText(t)) f((p) => textHit(p, t, live) !== null); }
  return r;
}

export const findPlan = (q) => lookUpPlan(q, PLANS).plan;

// Filters read out of `text` fill in only what the assistant didn't set itself.
function withText(a, t) {
  const add = {};
  const f = t.filters || {};
  for (const [k, v] of Object.entries(f)) if (a[k] === undefined && !/^lot|Setback/.test(k)) add[k] = v;
  if (t.exactBedrooms && a.minBedrooms === undefined && a.maxBedrooms === undefined) add.maxBedrooms = f.minBedrooms;
  if (f.lotWidthFt !== undefined || f.lotDepthFt !== undefined) {
    const b = lotBounds(f);
    for (const k of ["maxWidthFt", "maxDepthFt"]) if (a[k] === undefined && Number.isFinite(b[k]) && b[k] > 0) add[k] = Math.round((b[k] + FIT_TOL) * 1000) / 1000;   // the same half inch plans_for_lot allows
  }
  return Object.keys(add).length ? { ...a, ...add } : a;
}

// search_plans: matches with a reason each, or the nearest plans with what each one misses.
export function searchAnswer(a = {}, live) {
  const t = a.text ? readTextFilter(a.text, PLANS, live) : null;
  const read = t ? withText(a, t) : a;
  const { text: _, ...filters } = read;
  let r = search(filters, live);
  if (hasText(t)) r = r.map((p) => ({ p, hit: textHit(p, t, live) })).filter((x) => x.hit).sort((x, y) => y.hit.rank - x.hit.rank).map((x) => x.p);
  // Plans with exactly the bedrooms asked for come before bigger ones; ties keep the order above.
  const beds = n(read.minBedrooms);
  if (beds !== undefined) { const tier = (p) => (p.bedrooms === beds ? 0 : p.bedrooms < beds ? 1 : 1 + p.bedrooms - beds); r = [...r].sort((x, y) => tier(x) - tier(y)); }
  const out = { count: r.length, plans: r.slice(0, lim(a.limit)).map((p) => brief(p, live, whyPlan(p, read, t, live))) };
  if (t) {
    const added = Object.fromEntries(Object.entries(read).filter(([k]) => a[k] === undefined));
    const readAs = { ...(Object.keys(added).length ? { filters: added } : {}), ...(t.name ? { planName: t.name } : {}), ...(t.words.length || t.phrases.length ? { wordsInListing: [...t.phrases, ...t.words] } : {}),
      ...(t.excluded.length ? { wordsNotInListing: t.excluded } : {}), ...(Object.keys(t.corrected).length ? { spelling: t.corrected } : {}) };
    if (Object.keys(readAs).length) out.readTextAs = readAs;
  }
  if (t && /\b(?:builders?|bids?|cost to build|build(?:ing)? (?:cost|budget)|construction (?:cost|budget))\b/i.test(a.text)) out.priceWithABuilder = { text: "No plan here has a cost to build. A $75 study set has the dimensioned floor plans and elevations a local builder needs to price the house, and the $75 comes off the full plan set for 12 months.", url: link(`${SITE}/collections/study-sets`) };
  if (!r.length) {
    const all = requirements(filters, t, live);
    const unknown = t && wordsUnknown(PLANS, t, live);
    // Words no listing uses say nothing about which plan is near, so the rest of the search decides.
    const reqs = unknown ? all.filter((x) => x.key !== "text") : all;
    const near = reqs.length ? closestPlans(PLANS, reqs) : [];
    const meetRest = unknown && reqs.length ? PLANS.filter((p) => reqs.every((x) => x.test(p))) : [];
    const word = unknown ? [...t.phrases, ...t.words].join(" ") : "";
    out.closest = meetRest.length ? meetRest.slice(0, 3).map((p) => ({ ...brief(p, live), missesOn: [`the listing doesn't mention ${word}`] }))
      : near.map(({ plan, missesOn }) => ({ ...brief(plan, live), missesOn: unknown ? [...missesOn, `the listing doesn't mention ${word}`] : missesOn }));
    const blocks = whatBlocks(PLANS, all);
    if (blocks.length) out.whatToLoosen = blocks;
    out.note = [unknown ? `No plan's listing mentions ${word}.${meetRest.length ? ` ${meetRest.length} meet the rest of the search; closest lists the first ${Math.min(3, meetRest.length)}.` : reqs.length ? "" : " Ask the buyer about size, bedrooms, foundation or lot instead."}`
      : "No plan meets every requirement. `closest` lists the nearest ones and what each misses.",
      near.some((x) => x.missesPhysical) && !meetRest.length ? "No plan combines all the physical features asked for, so each of these lacks at least one." : null,
      "Changes to a plan are quoted free by the designer."].filter(Boolean).join(" ");
    out.requestChanges = link(DESIGNER.modificationRequest);
  }
  return out;
}

// The change request form fills these fields from its address (snippets/modification-request-autofill.liquid).
function changeLink(p, live) {
  const q = new URLSearchParams({ plan: p.name, plan_url: p.url });
  const img = photo(live, p);
  if (img) q.set("plan_image", img);
  return link(`${DESIGNER.modificationRequest}?${q}`);
}

function lotBounds(a) {
  return {
    maxWidthFt: a.lotWidthFt == null ? Infinity : a.lotWidthFt - 2 * (n(a.sideSetbackFt) ?? 5),
    maxDepthFt: a.lotDepthFt == null ? Infinity : a.lotDepthFt - (n(a.frontSetbackFt) ?? 20) - (n(a.rearSetbackFt) ?? 15),
  };
}
export function matchSitePlans(filters, live) {
  const bounds = lotBounds(filters);
  const args = { ...filters };
  for (const key of ["maxWidthFt", "maxDepthFt"]) {
    if (Number.isFinite(bounds[key])) args[key] = Math.min(args[key] ?? Infinity, bounds[key] + FIT_TOL);
  }
  const matches = search(args, live);
  return filters.maxPrice == null ? matches : matches.filter((p) => live?.byHandle?.[p.handle]?.priceFrom != null);
}

const NEAR_MISS_FT = 2;
// Listed plan dimensions are rounded, and buyers type 40 ft 5 in as 40.4, so a plan within half an inch of the buildable
// width or depth fits. Half an inch is also what the feet-and-inches display rounds to.
const FIT_TOL = 1 / 24;
export function forLot(a, live) {
  const W = n(a.lotWidthFt), D = n(a.lotDepthFt);
  if (!(W > 0) || (D !== undefined && !(D > 0))) return { error: "Give lotWidthFt in feet as a positive number. lotDepthFt is optional; without it only the width is checked." };
  const deep = D !== undefined;
  // 1.8.3: a town on file fills the setbacks the buyer did not give. The buyer's own numbers always win.
  // 1.8.4: only with the district known. A town with several districts and none given applies nothing.
  // 1.8.6: a setback must be a number of feet, zero or more.
  const badSetback = ["sideSetbackFt", "frontSetbackFt", "rearSetbackFt", "streetSideSetbackFt"].find((k) => a[k] !== undefined && a[k] !== null && a[k] !== "" && !(Number.isFinite(n(a[k])) && n(a[k]) >= 0));
  if (badSetback) return { error: `${badSetback} must be a number of feet, zero or more.` };
  const town = a.town ? findTownRule(a.town, a.district, a.state, W) : null;
  const applied = town?.found && town.entry ? town : null;
  const tm = applied ? forArea(applied.entry.main_house, W, D) : null;   // 1.8.8: some districts give smaller lots their own setbacks
  const fromRules = tm ? { sideFt: sideFromRule(tm, W), frontFt: tm.front_ft ?? undefined, rearFt: rearFromRule(tm, D) } : {};
  // 1.8.7: a corner lot uses the town's street-side number on one side, or the buyer's own.
  const corner = a.cornerLot === true || a.cornerLot === "true";
  if (corner && tm) fromRules.streetSideFt = tm.corner_side_ft ?? undefined;
  const given = { sideFt: n(a.sideSetbackFt), frontFt: n(a.frontSetbackFt), rearFt: n(a.rearSetbackFt), streetSideFt: corner ? n(a.streetSideSetbackFt) : undefined };
  const pick = (k, fallback) => given[k] ?? fromRules[k] ?? fallback;
  const used = { sideFt: pick("sideFt", 5), ...(deep ? { frontFt: pick("frontFt", 20), rearFt: pick("rearFt", 15) } : {}) };
  // 1.8.9: in a town on file that gives no street-side number, 15 ft stands in, or the side setback where that is more. The lot fit page does the same.
  if (corner) used.streetSideFt = pick("streetSideFt", tm ? Math.max(15, used.sideFt) : used.sideFt);   // with no number from the buyer or the town, the side setback stands in and is listed as assumed
  const label = (k) => (k === "streetSideFt" ? "street side" : k.replace("Ft", ""));
  const assumed = Object.keys(used).filter((k) => given[k] === undefined && fromRules[k] === undefined).map(label);
  const fromTown = Object.keys(used).filter((k) => given[k] === undefined && fromRules[k] !== undefined).map(label);
  const setbacksUsed = { ...used, assumed, ...(fromTown.length ? { fromTown } : {}) };
  const { maxDepthFt: bd } = lotBounds({ lotWidthFt: W, lotDepthFt: D, sideSetbackFt: used.sideFt, frontSetbackFt: used.frontFt, rearSetbackFt: used.rearFt });
  const bw = W - used.sideFt - (corner ? used.streetSideFt : used.sideFt);
  // 1.8.10: a front or rear setback the buyer gave goes in the link even with no depth, and raised plans are asked for by foundation (fd=raised).
  // A request for a raised house says nothing about the flood zone, so the link no longer sets one.
  const front = deep ? used.frontFt : given.frontFt, rear = deep ? used.rearFt : given.rearFt;
  const page = new URLSearchParams({ w: String(W), ...(deep ? { d: String(D) } : {}), ...(front !== undefined ? { f: String(front) } : {}), ...(rear !== undefined ? { r: String(rear) } : {}), s: String(used.sideFt), ...(corner ? { c: "1", ss: String(used.streetSideFt) } : {}), ...(a.elevated === true ? { fd: "raised" } : {}), ...(applied ? { tn: applied.entry.id } : town?.found ? { tn: town.all[0].id.split(".")[0] } : {}),
    // 1.8.9: which setbacks the buyer gave, so the page can fill the others from the town picked there. The rest are the town's or assumed.
    ty: [["f", "frontFt"], ["r", "rearFt"], ["s", "sideFt"], ["ss", "streetSideFt"]].filter(([, u]) => given[u] !== undefined).map(([k]) => k).join(".") || "0" });
  const lotFitPage = link(`${SITE}/pages/lot-fit?${page}`);
  if (bw <= 0 || bd <= 0) return { error: `The setbacks (${corner ? `side ${used.sideFt} ft, street side ${used.streetSideFt} ft` : `side ${used.sideFt} ft each`}${deep ? `, front ${used.frontFt} ft, rear ${used.rearFt} ft` : ""}) leave nothing to build on for that lot. Check the lot size and setbacks. ${lotFitPage}` };
  const site = { elevated: a.elevated === true ? true : undefined, minBedrooms: a.minBedrooms };
  const bySize = (x, y) => y.heatedSqFt - x.heatedSqFt;
  // 1.8.9: some towns ask for more setback on a larger house. need(p) has the setbacks a plan is checked with, never less than the lot's,
  // and never in place of one the buyer gave; bwOf and bdOf are the buildable width and depth that leaves.
  const more = (p) => (tm ? Object.fromEntries(Object.entries(sizeSetbacks(tm, p, W)).filter(([k, v]) => given[k] === undefined && used[k] !== undefined && v > used[k])) : {});
  const need = (p) => { const x = more(p); return { ...used, ...x, ...(corner && x.sideFt !== undefined && given.streetSideFt === undefined ? { streetSideFt: Math.max(used.streetSideFt, x.sideFt) } : {}) }; };
  const bwOf = (p) => { const x = need(p); return W - x.sideFt - (corner ? x.streetSideFt : x.sideFt); };
  const bdOf = (p) => { const x = need(p); return deep ? D - x.frontFt - x.rearFt : bd; };
  const fit = (w, d) => search({ maxWidthFt: w + FIT_TOL, maxDepthFt: deep ? d + FIT_TOL : undefined, ...site }, live).filter((p) => p.widthFt <= bwOf(p) + (w - bw) + FIT_TOL && (!deep || p.depthFt <= bdOf(p) + (d - bd) + FIT_TOL));
  const lacks = (p) => (tm ? Object.fromEntries(Object.entries(sizeSetbacks(tm, p, W)).filter(([k, v]) => given[k] !== undefined && used[k] !== undefined && v > given[k] + 0.01).map(([k, v]) => [k, { asks: v, gave: given[k] }])) : {});
  const streetShort = (p) => { const v = corner && tm && given.streetSideFt !== undefined ? sizeSetbacks(tm, p, W).sideFt : undefined; return v !== undefined && given.streetSideFt < v - 0.01 ? { asks: v, gave: given.streetSideFt } : null; };
  const size = (p) => { const x = applied ? setbackNote(p, applied.entry, more(p), lacks(p), streetShort(p)) : undefined, y = applied ? largeNote(p, applied.entry, W, D) || smallNote(p, applied.entry) : undefined; return { ...(x ? { setbackNote: x } : {}), ...(y ? { houseSizeNote: y } : {}) }; };
  const r = fit(bw, bd).sort(bySize);
  const spare = (x) => (x < 1 / 24 ? "no" : `${ft(x)} of`);
  const why = (p) => `${ft(p.widthFt)} wide${deep ? ` x ${ft(p.depthFt)} deep` : ""}, with ${spare(bwOf(p) - p.widthFt)} width${deep ? ` and ${spare(bdOf(p) - p.depthFt)} depth` : ""} to spare inside the setbacks.`;
  const over = (x) => (x < 1 ? `${Math.max(1, Math.round(x * 12))} in` : ft(x));
  const misses = (p) => [p.widthFt > bwOf(p) + FIT_TOL ? `${ft(p.widthFt)} wide, ${over(p.widthFt - bwOf(p))} over the buildable width` : null, deep && p.depthFt > bdOf(p) + FIT_TOL ? `${ft(p.depthFt)} deep, ${over(p.depthFt - bdOf(p))} over the buildable depth` : null].filter(Boolean);
  const near = fit(bw + NEAR_MISS_FT, bd + NEAR_MISS_FT).filter((p) => misses(p).length).sort(bySize);
  // 1.8.8: the fit is the footprint only. With side garage doors the buyer also needs room to drive in, so say what the lot leaves.
  // On a corner lot the doors can face the side street, so the room is worked out for the neighbor's side, with the house at the street-side setback.
  const beside = (p) => { const x = need(p); return W - p.widthFt - (corner ? x.streetSideFt : x.sideFt); };
  const garage = (p) => (sideGarage(p, live) ? { garageNote: `The garage doors are on the side. ${corner ? "On a corner lot they can face the side street. If they face the neighbor instead, this lot leaves" : "With the house at the setback on the other side, this lot leaves"} ${ft(Math.max(0, beside(p)))} there for cars to turn in. ${TURN_IN}` } : {});
  // 1.8.8: on small lots the coverage limit is often tighter than the setbacks, so each plan is compared with it too.
  const cover = (p) => { const x = applied && deep ? coverageNote(p, applied.entry, W, D) : undefined; return x ? { coverageNote: x } : {}; };
  const covers = applied && deep ? r.filter((p) => cover(p).coverageNote).length : 0;
  const large = applied ? r.filter((p) => largeNote(p, applied.entry, W, D)).length : 0;
  const small = applied ? r.filter((p) => smallNote(p, applied.entry)).length : 0;
  const tight = corner ? [] : r.filter((p) => sideGarage(p, live) && beside(p) < TURN_IN_FT);
  // 1.8.8: plans with nothing to check come first, so a short list is not all plans with a height, coverage or garage question.
  const marked = (p) => ((applied && heightNote(p, applied.entry)) || cover(p).coverageNote || size(p).setbackNote || size(p).houseSizeNote || (!corner && sideGarage(p, live) && beside(p) < TURN_IN_FT) ? 1 : 0);
  const clear = r.filter((p) => !marked(p)).length;
  const listed = [...r].sort((x, y) => marked(x) - marked(y) || bySize(x, y));
  const out = { buildableArea: deep ? `${ft(bw)} wide x ${ft(bd)} deep` : `${ft(bw)} wide (depth not checked)`, setbacksUsed, matches: r.length, plans: listed.slice(0, lim(a.limit)).map((p) => { const tall = applied ? heightNote(p, applied.entry) : undefined; return { ...brief(p, live, why(p)), ...size(p), ...(tall ? { heightNote: tall } : {}), ...cover(p), ...garage(p) }; }) };
  if (near.length) { out.nearMisses = near.slice(0, 5).map((p) => { const tall = applied ? heightNote(p, applied.entry) : undefined; return { ...brief(p, live), missesOn: misses(p), ...size(p), ...(tall ? { heightNote: tall } : {}), ...cover(p), ...garage(p), requestChanges: changeLink(p, live) }; }); out.nearMissCount = near.length; }
  else if (!r.length) out.closest = closestPlans(PLANS, requirements({ maxWidthFt: bw, maxDepthFt: deep ? bd : undefined, ...site }, null, live)).map(({ plan }) => ({ ...brief(plan, live), missesOn: [...misses(plan), ...(site.elevated && !plan.elevated ? ["not on a raised foundation"] : []), ...(n(a.minBedrooms) > plan.bedrooms + (plan.optionalBedrooms || 0) ? [`${plan.bedrooms} bedrooms, you asked for at least ${a.minBedrooms}`] : [])] }));
  if (town) out.townRules = townReport(town, W, D);
  // 1.8.5: what a little more or less buildable room changes, so the buyer knows which measurement to pin down.
  const have = new Set(r.map((p) => p.name)), steps = [["1 ft more width", 1, 0], ["2 ft more width", 2, 0], ["5 ft more width", 5, 0], ...(deep ? [["1 ft more depth", 0, 1], ["2 ft more depth", 0, 2], ["5 ft more depth", 0, 5]] : []), ["1 ft less width", -1, 0], ["2 ft less width", -2, 0], ...(deep ? [["1 ft less depth", 0, -1], ["2 ft less depth", 0, -2]] : [])];
  const lifts = (list) => list.filter((p) => p.elevator).length;
  out.ifTheBuildableAreaChanges = { now: { plansThatFit: r.length, withElevator: lifts(r) },
    changes: steps.filter(([, dw, dd]) => bw + dw > 0 && (!deep || bd + dd > 0)).map(([change, dw, dd]) => { const got = fit(bw + dw, bd + dd), names = new Set(got.map((p) => p.name)), adds = got.filter((p) => !have.has(p.name)).map((p) => p.name), loses = r.filter((p) => !names.has(p.name)).map((p) => p.name);
      return { change, plansThatFit: got.length, withElevator: lifts(got), ...(adds.length ? { adds: adds.slice(0, 10), ...(adds.length > 10 ? { addsNotListed: adds.length - 10 } : {}) } : {}), ...(loses.length ? { loses: loses.slice(0, 10), ...(loses.length > 10 ? { losesNotListed: loses.length - 10 } : {}) } : {}) }; }),
    note: "How the answer moves if the buildable width or depth turns out a little different, with the same filters. Use it to see which measurement to confirm with a survey. It does not mean a setback can be changed." };
  out.lotFitPage = lotFitPage;
  if (n(a.minBedrooms) !== undefined) out.lotFitPageNote = "The lot fit page link carries the lot, the setbacks, the town" + (a.elevated === true ? " and the raised-foundation filter" : "") + ", but not the bedroom filter, so the page can show more plans than this answer.";
  // 1.8.8: a county entry says county in these lines too.
  const on = applied ? town.entry : town?.found ? town.all[0] : null;
  out.note = [fromTown.length ? gv(`The ${fromTown.join(", ").replace(/, (?=[^,]*$)/, " and ")} setback${fromTown.length > 1 ? "s are" : " is"} ${town.entry.town}'s published number${fromTown.length > 1 ? "s" : ""} for the ${town.entry.district} district, read in the town's code on ${town.entry.read_date}; confirm with the town.`, on) : null,
    town?.found && !town.entry ? gv(town.widthMismatch ? out.townRules.note : town.districtNotOnFile ? `${town.all[0].town} is on file, but not the ${town.districtNotOnFile} district, so no town setbacks were applied; districts on file: ${town.districts.join(", ")}.` : (town.all.length === 1 ? `Only the ${town.districts[0]} district is on file for ${town.all[0].town}, and the town may have others, so no town setbacks were applied. Ask the buyer to confirm the lot is in ${town.districts[0]}.` : `${town.all[0].town} has ${town.all.length} districts on file (${town.districts.join(", ")}) with different setbacks, so no town setbacks were applied. Ask the buyer which district the lot is in.`), on) : null,
    town && !town.found && town.stateMismatch ? `${town.townName} is on file for ${town.onFileIn.join(" and ")}, not ${town.askedState}, so no town numbers were applied.` : null,
    town && !town.found && (town.stateUnread || town.stateConflict) ? out.townRules.note : null,
    town && !town.found && !town.stateMismatch && !town.stateUnread && !town.stateConflict ? `No rules are on file for ${town.asked}.` : null,
    applied && town.stateAssumed ? `No state was given; these are the numbers for ${town.entry.town}, ${town.stateAssumed}.` : null,
    applied && out.townRules.lotAreaRule ? out.townRules.lotAreaRule : null,
    applied && tm.size_rule ? gv(`In ${town.entry.town} ${town.entry.district} the setbacks grow with the size of the house, and the town's numbers above are for the smallest size. ${["sideFt", "frontFt", "rearFt", "streetSideFt"].some((k) => given[k] !== undefined) ? "The setbacks the buyer gave were used for every plan as given, and setbackNote marks each plan whose size asks for more" : "Each larger plan was checked at the ones for its size, and setbackNote has them"}. Tell the buyer.`, on) : null,
    applied && tm.side_step_rule && W >= tm.side_step_rule.from_width_ft + tm.side_step_rule.every_ft && given.sideFt === undefined ? `${town.entry.town} adds ${tm.side_step_rule.add_ft} ft to each side for each additional ${tm.side_step_rule.every_ft} ft of frontage and does not say where the count starts; this check counted from the ${tm.side_step_rule.from_width_ft} ft minimum lot width. Ask the town.` : null,
    applied && tm.side_total_rule && given.sideFt === undefined ? `${town.entry.town} sets a combined total for the two side setbacks; this check split it evenly, ${used.sideFt} ft each side.` : null,
    applied && !corner && tm.corner_side_ft != null ? `On a corner lot ${town.entry.town} asks for ${tm.corner_side_ft} ft on the street side; this check used ${used.sideFt} ft on both sides. Set cornerLot if this is a corner lot.` : null,
    corner ? `Corner lot: ${used.streetSideFt} ft on the street side and ${used.sideFt} ft on the other side.` : null,
    !deep && (given.frontFt !== undefined || given.rearFt !== undefined) ? "Only the width was checked. The front and rear setbacks given need lotDepthFt; the lot fit page link carries them." : null,
    !corner && n(a.streetSideSetbackFt) !== undefined ? "streetSideSetbackFt was not used, because cornerLot is not set." : null,
    assumed.length ? `The ${assumed.join(", ").replace(/, (?=[^,]*$)/, " and ")} setback${assumed.length > 1 ? "s are" : " is"} assumed, not the buyer's; ask for the real ones from the zoning office.` : null,
    covers ? gv(`${covers} of the ${r.length} plan${r.length === 1 ? "" : "s"} that fit the setbacks could cover more of this lot than the town allows${tm.coverage_condition ? ", if the limit applies here" : ""}, by width times depth (coverageNote has the numbers). Tell the buyer to check coverage before choosing one.`, on) : null,
    large ? gv(`${large} of the ${r.length} plan${r.length === 1 ? "" : "s"} that fit the setbacks ${large === 1 ? "is" : "are"} larger than the largest house the town allows on a lot this size, ${maxHouseSqFt(tm, W, D).toLocaleString("en-US")} sq ft (houseSizeNote). Tell the buyer to ask the town before choosing one.`, on) : null,
    small ? gv(`${small} of the ${r.length} plan${r.length === 1 ? "" : "s"} that fit the setbacks ${small === 1 ? "is" : "are"} smaller than the smallest house the town's code lists, ${tm.min_house_sqft.toLocaleString("en-US")} sq ft (houseSizeNote). Tell the buyer to ask the town whether that applies to the lot.`, on) : null,
    tight.length ? `${tight.length} of the ${r.length} plan${r.length === 1 ? "" : "s"} that fit ${tight.length === 1 ? "has" : "have"} garage doors on the side and less than ${TURN_IN_FT} ft beside the house on this lot for cars to turn in; tell the buyer (garageNote has the room for each).` : null,
    clear < r.length ? (clear ? `${clear} of the ${r.length} ha${clear === 1 ? "s" : "ve"} no setback, house size, height, coverage or garage note and come${clear === 1 ? "s" : ""} first in the list; that is not a pass.` : "Every plan that fits has at least one of these notes.") : null,
    "Footprint check only. Porches and stairs can extend past the footprint; confirm setbacks, flood zone, height limits and local rules before buying.",
    near.length ? `nearMisses are over by ${NEAR_MISS_FT} ft or less. The designer quotes footprint changes free and decides whether each one works.` : null].filter(Boolean).join(" ");
  return out;
}

export function help(topic, question, live) {
  const h = HELP[topic];
  if (!h) return null;
  const out = { topic, title: h.title, page: link(h.url) };
  if (topic === "faq") {
    let qs = live?.faq || [];
    if (question) {
      // Best matches first, five at most: a word in the question counts double.
      const words = [...new Set(contentWords(question))];
      const hits = (value) => { const tokens = plain(value).split(" ").map(stem); return words.filter((w) => tokens.some((x) => x === w || (w.length > 3 && x.startsWith(w)) || (x.length > 4 && w.startsWith(x)))).length; };
      if (words.length) {
        const ranked = qs.map((q) => ({ q, s: 2 * hits(q.question) + hits(q.answer) })).filter((x) => x.s > 0).sort((x, y) => y.s - x.s);
        qs = ranked.filter((x) => x.s * 2 >= ranked[0].s).slice(0, 5).map((x) => x.q);
      }
    }
    out.questions = qs;
    if (!qs.length) out.text = live?.faq?.length ? "No FAQ entry matched; see the FAQ page." : "The FAQ could not be read just now; see the FAQ page.";
    return out;
  }
  out.text = h.text;
  if (h.plans) out.plans = h.plans.map((handle) => PLANS.find((p) => p.handle === handle)).filter(Boolean).map((p) => brief(p, live));
  return out;
}

export async function callTool(name, a = {}, fetcher) {
  const live = await loadLive(fetcher);
  if (name === "search_plans") return text({ ...searchAnswer(a, live), designer: DESIGNER.designer, store: SITE });
  if (name === "get_plan") {
    // Some assistants send the plan under another key; the usage report shows `name`.
    const asked = [a.plan, a.name, a.handle, a.title].find((x) => typeof x === "string" && x.trim());
    if (!asked) return { ...text("Give the plan's name in `plan`, for example The Heron. search_plans lists plans."), isError: true };
    const { plan: p, others = [], readAs, suggestions = [] } = lookUpPlan(asked, PLANS);
    if (p) return text({ ...(readAs ? { readNameAs: p.name } : {}), ...full(p, live), ...(others.length ? { alsoMatches: others.slice(0, 6).map((x) => x.name) } : {}) });
    return { ...text(`No plan named "${String(asked).slice(0, 80)}".${suggestions.length ? ` Close names: ${suggestions.map((x) => x.name).join(", ")}.` : ""} Use search_plans to find plans by what the buyer wants.`), isError: true };
  }
  if (name === "compare_plans") { const r = comparePlans(a.plans, PLANS, live, { link }); return r.error ? { ...text(r.error), isError: true } : text(r); }
  if (name === "prepare_change_request") {
    const asked = [a.plan, a.name].find((x) => typeof x === "string" && x.trim());
    const { plan: p, suggestions = [] } = asked ? lookUpPlan(asked, PLANS) : {};
    if (!p) return { ...text(`${asked ? `No plan named "${String(asked).slice(0, 80)}".` : "Give the plan's name in `plan`."}${suggestions.length ? ` Close names: ${suggestions.map((x) => x.name).join(", ")}.` : ""}`), isError: true };
    const r = prepareChange({ plan: p, changes: a.changes, foundation: a.foundation }, PLANS, live, { link, form: DESIGNER.modificationRequest });
    return r.error ? { ...text(r.error), isError: true } : text(r);
  }
  if (name === "plans_for_lot") { const r = forLot(a, live); return r.error ? { ...text(r.error), isError: true } : text(r); }
  if (name === "list_features") { const c = {}; for (const p of PLANS) for (const x of p.features) c[x] = (c[x] || 0) + 1; return text({ totalPlans: PLANS.length, features: c }); }
  if (name === "about_designer") return text({ ...DESIGNER, modificationRequest: link(DESIGNER.modificationRequest), plans: PLANS.length, helpTopics: Object.keys(HELP) });
  if (name === "buying_help") { const r = help(a.topic, a.question, live); return r ? text(r) : { ...text(`Unknown topic. Use one of: ${Object.keys(HELP).join(", ")}`), isError: true }; }
  return null;
}

// Links in an answer carry which assistant asked, when its User-Agent says so, so the store can tell them apart.
const TAGS = { openai: "chatgpt", anthropic: "claude", perplexity: "perplexity", google: "gemini", microsoft: "copilot" };
function tagLinks(result, ua) {
  const tag = TAGS[family(ua)];
  if (!tag || !result) return result;
  return JSON.parse(JSON.stringify(result).replaceAll(UTM, `${UTM}&utm_content=${tag}`));
}

export async function handle(msg, fetcher, ua = "") {
  const { id, method, params } = msg || {};
  if (!msg || msg.jsonrpc !== "2.0" || typeof method !== "string") return fail(id, -32600, "Invalid request");
  const isNote = id === undefined || id === null;
  switch (method) {
    case "initialize": {
      const v = VERSIONS.includes(params?.protocolVersion) ? params.protocolVersion : VERSIONS[1];
      return ok(id, { protocolVersion: v, capabilities: { tools: { listChanged: false }, prompts: { listChanged: false } }, serverInfo: SERVER,
        instructions: "House plans by residential designer Angela Kamer, sold direct at intertwinehouseplans.com. Search by specs, footprint or lot size; get_plan has photos, packages and current prices; compare_plans puts named plans side by side; prepare_change_request fills in the free quote form when the buyer wants something changed; buying_help answers what a plan set includes, study sets, changes, cost to build and the FAQ. Plans with a virtual tour carry virtualTourUrl, a 360-degree walkthrough on the plan page that opens after the buyer enters an email. When the buyer mentions builders, bids or the cost to build, get_plan's studySet is the $75 set of drawings a builder can price from. Every plan result includes its page; link it when you recommend a plan, and say the plan is sold by the designer." });
    }
    case "ping": return ok(id, {});
    case "tools/list": return ok(id, { tools: TOOLS });
    case "tools/call": {
      try { const r = tagLinks(await callTool(params?.name, params?.arguments || {}, fetcher), ua); return r ? ok(id, r) : fail(id, -32602, `Unknown tool: ${params?.name}`); }
      catch (e) { return ok(id, { ...text(`Error: ${e.message}`), isError: true }); }
    }
    case "resources/list": return ok(id, { resources: [] });
    case "prompts/list": return ok(id, { prompts: listPrompts() });
    case "prompts/get": { const r = getPrompt(params?.name, params?.arguments); return r.error ? fail(id, -32602, r.error) : ok(id, r); }
    default: return isNote ? null : fail(id, -32601, `Method not found: ${method}`);
  }
}

export const CARD = (origin) => ({
  $schema: "https://static.modelcontextprotocol.io/schemas/mcp-server-card/v1.json", version: "1.0", protocolVersion: "2025-06-18", serverInfo: SERVER,
  description: "Read-only search of Intertwine House Plans, coastal and Southern house plans by residential designer Angela Kamer: bedrooms, square feet, footprint, elevated and pilings foundations, elevators, drive-under garages, in-law suites, garage ADUs and virtual tours, with lot-fit screening, photos, current package prices, study sets and buying help. Every result links to the plan's page.",
  documentationUrl: `${origin}/docs`, privacyPolicyUrl: `${origin}/privacy`, endpoint: `${origin}/mcp`, transport: { type: "streamable-http", endpoint: `${origin}/mcp` },
  capabilities: { tools: { listChanged: false }, resources: {}, prompts: { listChanged: false } }, authentication: { required: false },
  tools: TOOLS.map((t) => ({ name: t.name, description: t.title })),
});

// Public pages for directory listings: documentation and privacy policy.
const CONTACT = "jeff@atlasdigital.design";
const page = (title, body) => new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" type="image/png" href="/icon.png"><title>${title}</title><style>:root{--ink:#2b2b2b;--muted:#5f5f5f;--line:#e4e1da;--bg:#fbfaf7;--link:#7a5c1e}@media (prefers-color-scheme:dark){:root{--ink:#e9e6df;--muted:#aaa59b;--line:#3a3833;--bg:#1d1c1a;--link:#d4b06a}}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 Georgia,"Times New Roman",serif}main{max-width:720px;margin:0 auto;padding:40px 20px 64px}h1{font-size:28px;line-height:1.25;margin:0 0 6px}h2{font-size:19px;margin:32px 0 8px;padding-top:16px;border-top:1px solid var(--line)}h3{font-size:16px;margin:20px 0 4px}h3+p{margin-top:0}p,li{color:var(--ink)}.muted{color:var(--muted);font-size:14px}a{color:var(--link)}code{font:14px/1.4 Menlo,Consolas,monospace;background:rgba(127,127,127,.12);padding:2px 5px;border-radius:3px;word-break:break-all}ul{padding-left:20px}</style></head><body><main>${body}</main></body></html>`,
  { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=3600", ...CORS } });

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const CLAUDE_INSTALL = (origin) => `https://claude.ai/customize/connectors?modal=add-custom-connector&amp;connectorName=${encodeURIComponent("Intertwine House Plans")}&amp;connectorUrl=${encodeURIComponent(`${origin}/mcp`)}`;

const DOCS = (origin) => page("Plan Finder documentation | Intertwine House Plans", `
<h1>Intertwine House Plans: Plan Finder</h1>
<p class="muted">MCP server, version ${SERVER.version}. Read-only. No sign-in.</p>
<p>Plan Finder lets an AI assistant search the coastal and Southern house plans that residential designer Angela Kamer sells at <a href="${SITE}">intertwinehouseplans.com</a>. It answers questions buyers actually ask (bedrooms, square feet, lot width, elevated and pilings foundations, elevators, drive-under garages, in-law suites, garage apartments, virtual tours) and every answer links to the plan's own page on the store.</p>
<h2>Connect</h2>
<p>Endpoint: <code>${origin}/mcp</code></p>
<p>Transport is Streamable HTTP. There is no account, key or login, so if an assistant asks about sign-in, choose none. The steps below were checked on December 24, 2026. Menus move, so if yours looks different, search the assistant's help pages for "custom MCP".</p>
<h3>Claude</h3>
<p><a href="${CLAUDE_INSTALL(origin)}">Add Plan Finder to Claude</a>. The link opens Claude's own dialog with the name and address filled in, and you confirm. To add it by hand, open Customize, then Connectors, add a custom connector and paste the address above.</p>
<h3>ChatGPT</h3>
<p>On accounts that offer it, open chatgpt.com/plugins, choose Add, then the custom MCP option, and paste the address. OpenAI is still changing which plans show it. ChatGPT also reads the store's own pages, so you can ask it about a plan by name without adding anything.</p>
<h3>Gemini</h3>
<p>For adults in the US with a personal Google account. On a computer, go to gemini.google.com, open Settings, then Connected Apps (it may sit under Personal Intelligence). Under Custom apps, add a custom app and paste the address. It then works in the phone app too.</p>
<h3>Perplexity</h3>
<p>On a paid plan, open Settings, then Connectors, add a custom connector, choose Remote and paste the address.</p>
<h3>Grok</h3>
<p>Go to grok.com/connectors, choose New Connector, then Custom, and paste the address.</p>
<h3>Le Chat</h3>
<p>Open Connectors, choose Add Connector, then Custom MCP Connector, and paste the address.</p>
<h2>Tools</h2>
<ul>${TOOLS.map((t) => `<li><strong>${esc(t.title)}</strong> (<code>${t.name}</code>). ${esc(t.description)}</li>`).join("")}</ul>
<p>All eight tools are marked read-only. None of them write, buy, sign in or contact anyone. The change request tool fills in the store's form and leaves sending it to you.</p>
<h2>Ready-made questions</h2>
<p>Assistants that support MCP prompts, Claude among them, also list four questions to pick from: which plans fit my lot, find a plan from my wish list, compare plans side by side, and ask for changes to a plan.</p>
<h2>Things to try</h2>
<ul>
<li>Find a 3 bedroom elevated beach house under 2,000 square feet with an elevator.</li>
<li>Which house plans have a virtual tour I can walk through?</li>
<li>Which plans fit a 50 by 100 foot lot with 5 foot side setbacks, and which ones just miss?</li>
<li>I want the living room on the top floor. Which plans do that?</li>
<li>Show me The Heron with photos and package prices.</li>
<li>Compare The Macy and The Macy II.</li>
<li>I like The Holly, but I want it 2 feet narrower with an elevator. How do I ask for that?</li>
<li>What comes in a plan set, and can I see the drawings before I buy?</li>
</ul>
<h2>Plain HTTP, no MCP client</h2>
<p>The same catalog is one GET away at <code>${origin}/plans.json</code>: every plan with specs, photos, packages and current prices. An OpenAPI 3.0 description of that endpoint, the server card and <code>/mcp</code> is at <code>${origin}/openapi.json</code>.</p>
<h2>Where the data comes from</h2>
<p>Plan specifications are the public specs published on the store. Photos, package prices, sale prices, the full design write-up, study sets and the FAQ are read from the store's public pages and refreshed about every 30 minutes. If the store can't be reached, the tools still answer from the stored specs. The full data set is at <a href="${origin}/plans.json">${origin}/plans.json</a>.</p>
<h2>Limits</h2>
<p>Lot-fit results are a first screen. Setbacks, flood zones, height limits and local codes have to be confirmed with the jurisdiction and the designer. Buying happens on the store, never inside the assistant.</p>
<h2>Support</h2>
<p>Questions or problems: <a href="mailto:${CONTACT}">${CONTACT}</a>. Source code: <a href="https://github.com/AtlasDigitalDesign/intertwine-plans-mcp">github.com/AtlasDigitalDesign/intertwine-plans-mcp</a>. Privacy: <a href="${origin}/privacy">${origin}/privacy</a>. Terms: <a href="${origin}/terms">${origin}/terms</a>.</p>
<p class="muted">Built and maintained by Atlas Digital Design LLC for Intertwine House Plans.</p>`);

const PRIVACY = (origin) => page("Plan Finder privacy policy | Intertwine House Plans", `
<h1>Plan Finder privacy policy</h1>
<p class="muted">Effective December 24, 2026. Applies to the Plan Finder server and storefront search at ${origin}.</p>
<p>Plan Finder is a read-only search service for the house plans sold at <a href="${SITE}">intertwinehouseplans.com</a>. It is built and maintained by Atlas Digital Design LLC for Intertwine House Plans. This policy covers the server only. When you visit or buy from the store, the store's own <a href="${SITE}/policies/privacy-policy">privacy policy</a> applies.</p>
<h2>What we collect</h2>
<p>The service does not ask for your name, email, address or payment details. The server receives a request from your AI assistant or a house description from the storefront search box. Please leave contact information and addresses out of the search box. The storefront uses Cloudflare Turnstile to verify each search.</p>
<h2>How it is used and stored</h2>
<p>For each MCP tool call the server records an anonymous count: which tool was used, the structured filters it was given (for example bedrooms, lot width or a feature such as elevator), which plans came back, and the general kind of assistant that asked (for example ChatGPT or Claude, read from the user agent of the request). For a lot search it also records the town when the town is on a fixed list of coastal towns, and otherwise only the state; the town, district and state are never kept as typed. MCP analytics omit free-text search terms, the changes a buyer lists for a change request, and IP addresses. The change request tool puts that list into a link to the store's form and returns it to your assistant; the server doesn't keep it or send it to anyone. The counts show which plans and features assistants ask about, and are kept for up to three months. Storefront search analytics record catalog-related search terms after privacy filtering, validated non-text filters, match counts and whether keyword fallback was used. Rejected and unrelated searches are counted without the query text. The rate limiter uses a temporary salted hash of the connection IP and a minute-based count. The server builds no profile of anyone. To answer, it reads the store's public product and FAQ pages and keeps a copy of that public catalog data for about 30 minutes.</p>
<h2>Hosting</h2>
<p>The server runs on Cloudflare Workers. Like any web host, Cloudflare may process standard request information such as IP address, time and user agent to deliver and protect the service, under <a href="https://www.cloudflare.com/privacypolicy/">Cloudflare's privacy policy</a>.</p>
<h2>Sharing</h2>
<p>For storefront searches, the server sends the cleaned description to Anthropic to extract house-plan filters. Cloudflare verifies Turnstile challenges. The search uses catalog facts to build result cards. The server does not sell request data. Links carry channel tags (<code>utm_source=mcp</code> or <code>utm_source=site_search</code>) so the store can count visits by source. When the request says which assistant asked, the link carries that name too, for example <code>utm_content=claude</code>.</p>
<h2>Retention</h2>
<p>Anonymous usage records are kept for up to three months. Rate-limit counters rotate each minute on the next verified request, and the model-call counter resets each UTC day. Any request logs kept by the host are kept only as long as the host's own policy allows for security and operations.</p>
<h2>Children</h2>
<p>The service is meant for adults shopping for house plans and does not knowingly collect anything from children.</p>
<h2>Changes and contact</h2>
<p>If this policy changes, the effective date above will change with it. Questions: <a href="mailto:${CONTACT}">${CONTACT}</a>.</p>`);


const TERMS = (origin) => page("Plan Finder terms of service | Intertwine House Plans", `
<h1>Plan Finder terms of service</h1>
<p class="muted">Effective November 7, 2026. Applies to the Plan Finder MCP server at ${origin}.</p>
<p>Plan Finder is a free, read-only search service for the house plans sold at <a href="${SITE}">intertwinehouseplans.com</a>. It is built and maintained by Atlas Digital Design LLC for Intertwine House Plans. By connecting to it or using answers it returns, you agree to these terms.</p>
<h2>What the service does</h2>
<p>Plan Finder returns public information about the plans in the store: specifications, photos, package prices, study sets and answers from the store's help pages. It does not sell anything, take payments, create accounts or change any data. Every purchase happens on the store, under the store's own <a href="${SITE}/policies/terms-of-service">terms of service</a>.</p>
<h2>Accuracy</h2>
<p>We keep the data current, and prices and photos are refreshed from the store about every 30 minutes. Even so, the plan page on the store is the final word on a plan's details, price and availability. If an answer and the plan page disagree, the plan page wins.</p>
<h2>Lot fit and building decisions</h2>
<p>Lot-fit results compare a plan's footprint with the lot size and setbacks you give. They are a first screen only. Setbacks, flood zones, height limits, engineering and local codes must be confirmed with your jurisdiction, a licensed professional and the designer before you buy or build. Nothing the service returns is engineering, legal or construction advice.</p>
<h2>Plans and copyright</h2>
<p>The house plans, drawings, photos and descriptions belong to their designer and are protected by copyright. Using the service gives you no license to build from or reproduce a plan. A license comes only with a purchase on the store.</p>
<h2>Fair use of the service</h2>
<p>Please don't overload the service, try to break it, or use it to copy the catalog in bulk for another site. We may limit or block traffic that does.</p>
<h2>No warranty</h2>
<p>The service is provided as is, without warranties of any kind. To the extent the law allows, Atlas Digital Design LLC and Intertwine House Plans are not liable for losses arising from use of the service. The service may change or stop at any time.</p>
<h2>Contact</h2>
<p>Questions about these terms: <a href="mailto:${CONTACT}">${CONTACT}</a>. Privacy: <a href="${origin}/privacy">${origin}/privacy</a>.</p>`);

const SUPPORT = (origin) => page("Plan Finder support | Intertwine House Plans", `
<h1>Plan Finder support</h1>
<p>For help with the Plan Finder connector, a wrong or missing answer, or anything that isn't working, email <a href="mailto:${CONTACT}">${CONTACT}</a>. Most messages get an answer within one business day.</p>
<h2>Questions about a plan or an order</h2>
<p>For questions about a specific plan, a modification, or an order you've placed, contact the designer through the store: <a href="${SITE}/pages/contact">intertwinehouseplans.com/pages/contact</a>. Modification quotes are free: <a href="${SITE}/pages/modification-request">request one here</a>.</p>
<h2>More</h2>
<p><a href="${origin}/docs">How Plan Finder works</a> · <a href="${origin}/privacy">Privacy</a> · <a href="${origin}/terms">Terms</a></p>`);

// ---------- anonymous usage counts ----------
// One data point per tool call in Cloudflare Analytics Engine (binding USAGE). Records the tool, the structured
// filters (numbers, yes/no, feature, topic, plan name), which plans came back, and the assistant family from the
// User-Agent. Never records free-text fields (text, question), IP addresses or anything else about the person.
const FREE_TEXT = new Set(["text", "question", "changes", "foundation"]);
function family(ua = "") {
  const u = ua.toLowerCase();
  if (/openai|chatgpt|gpt/.test(u)) return "openai";
  if (/claude|anthropic/.test(u)) return "anthropic";
  if (/perplexity/.test(u)) return "perplexity";
  if (/gemini|google/.test(u)) return "google";
  if (/microsoft|copilot|bing/.test(u)) return "microsoft";
  if (/glama|smithery|inspector|lobehub|pulsemcp|registry/.test(u)) return "directory";
  if (/curl|python|node|axios|go-http|undici|okhttp/.test(u)) return "script";
  return ua ? "other" : "none";
}
// 1.8.6: an allowlist. Only arguments in the tool's own input schema are kept, and only as values that cannot carry typed
// text: a finite number, yes or no, a value from the schema's own list, a plan name from the catalog, or a town from the
// fixed list in towns.js. Anything else is left out or recorded as "other".
const ARG_SCHEMA = Object.fromEntries(TOOLS.map((t) => [t.name, t.inputSchema?.properties || {}]));
function safeArg(tool, k, v) {
  const p = ARG_SCHEMA[tool]?.[k];
  if (!p || FREE_TEXT.has(k) || v === undefined || v === null || v === "") return undefined;
  if (k === "town" || k === "district" || k === "state") return undefined;
  if (p.type === "number" || p.type === "integer") { const x = typeof v === "number" ? v : typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : NaN; return Number.isFinite(x) ? String(x) : undefined; }
  if (p.type === "boolean") return v === true || v === "true" ? "true" : v === false || v === "false" ? "false" : undefined;
  const planName = (x) => (typeof x === "string" && findPlan(x)?.name) || "other";
  if (p.type === "array") return Array.isArray(v) && p.items?.type === "string" && /^plans?$/.test(k) ? v.slice(0, 4).map(planName).join("|") : undefined;
  if (p.type === "string") {
    if (Array.isArray(p.enum)) return p.enum.find((e) => String(e).toLowerCase() === String(v).toLowerCase().trim()) ?? "other";
    if (/^plan$|^name$/.test(k)) return planName(v);
  }
  return undefined;
}
export function usagePoint(msg, res, ua) {
  if (msg?.method !== "tools/call") return null;
  const asked = String(msg.params?.name || ""), name = ARG_SCHEMA[asked] ? asked : "unknown";
  const args = msg.params?.arguments && typeof msg.params.arguments === "object" ? msg.params.arguments : {};
  const region = name === "plans_for_lot" && typeof args.town === "string" ? regionLabel(args.town, typeof args.state === "string" ? args.state : undefined) : undefined;
  const filters = [...Object.keys(args).map((k) => [k, safeArg(name, k, args[k])]).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}=${String(v).slice(0, 60)}`), ...(region ? [`town=${region}`] : [])].sort().join(";").slice(0, 400);
  const usedText = Object.keys(args).some((k) => FREE_TEXT.has(k) && args[k]);
  let plans = [], count = 0, error = 0;
  try {
    error = res?.error || res?.result?.isError ? 1 : 0;
    const body = JSON.parse(res?.result?.content?.[0]?.text || "{}");
    const list = body.plans || (body.name ? [body] : typeof body.plan === "string" ? [{ name: body.plan }] : []);
    plans = list.map((x) => x.name).filter(Boolean).slice(0, 10);
    count = body.count ?? body.matches ?? plans.length;
  } catch { /* text answer, nothing to parse */ }
  return { indexes: [name], blobs: [name, filters, plans.join("|").slice(0, 500), family(ua), usedText ? "text" : ""], doubles: [Number(count) || 0, error] };
}
function record(env, ctx, msgs, results, ua) {
  if (!env?.USAGE) return;
  msgs.forEach((m, i) => {
    const pt = usagePoint(m, results[i], ua);
    if (pt) try { env.USAGE.writeDataPoint(pt); } catch { /* counting never breaks an answer */ }
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url); const origin = url.origin;
    if (url.pathname === "/search") {
      if (request.method === "POST") await loadLive();
      return siteSearch(request, env, { plans: PLANS, searchSchema: TOOLS[0].inputSchema, lotSchema: TOOLS[2].inputSchema, loadLive, match: matchSitePlans });
    }
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    // Server card at the well-known path, plus <endpoint>/server-card as in the MCP Server Card proposal (SEP-2127).
    if (url.pathname === "/.well-known/mcp/server-card.json" || url.pathname === "/mcp/server-card") return json(CARD(origin));
    // OpenAPI description of /plans.json, the server card and /mcp, for API directories (APIs.guru).
    if (url.pathname === "/openapi.json") return json(OPENAPI);
    // Glama ownership claim for this endpoint; keep published to stay verified.
    if (url.pathname === "/mcp/.well-known/glama.json" || url.pathname === "/.well-known/glama.json")
      return json({ $schema: "https://glama.ai/mcp/schemas/connector.json", claim: GLAMA_CLAIM });
    if (url.pathname === "/plans.json") { const live = await loadLive(); return json({ source: SITE, designer: DESIGNER.designer, count: PLANS.length, specsFrom: SPECS.source, specsAt: SPECS.at ? new Date(SPECS.at).toISOString() : undefined, plans: PLANS.map((p) => full(p, live)) }); }
    if (url.pathname === "/.well-known/openai-apps-challenge" && OPENAI_APPS_CHALLENGE)
      return new Response(OPENAI_APPS_CHALLENGE, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
    if (url.pathname === `/${INDEXNOW_KEY}.txt`) return new Response(INDEXNOW_KEY, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
    if (url.pathname === "/sitemap.xml") {
      const urls = ["/docs", "/privacy", "/terms", "/support"].map((p) => `<url><loc>${origin}${p}</loc><lastmod>2026-11-07</lastmod></url>`).join("");
      return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
    }
    if (url.pathname === "/favicon.ico" || url.pathname === "/icon.png" || url.pathname === "/favicon.png")
      return new Response(Uint8Array.from(atob(ICON_PNG), (c) => c.charCodeAt(0)), { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400", ...CORS } });
    if ((url.pathname === "/docs" || url.pathname === "/docs/") && request.method === "GET") return DOCS(origin);
    if ((url.pathname === "/privacy" || url.pathname === "/privacy/") && request.method === "GET") return PRIVACY(origin);
    if ((url.pathname === "/terms" || url.pathname === "/terms/") && request.method === "GET") return TERMS(origin);
    if ((url.pathname === "/support" || url.pathname === "/support/") && request.method === "GET") return SUPPORT(origin);
    if (url.pathname === "/" && request.method === "GET") {
      if ((request.headers.get("Accept") || "").includes("text/html")) return DOCS(origin);
      return json({ ...SERVER, about: "MCP server for searching Intertwine House Plans by spec. POST JSON-RPC to /mcp.", mcp: `${origin}/mcp`, card: `${origin}/.well-known/mcp/server-card.json`, data: `${origin}/plans.json`, openapi: `${origin}/openapi.json`, docs: `${origin}/docs`, privacy: `${origin}/privacy`, store: SITE });
    }
    if (url.pathname !== "/mcp") return json({ error: "Not found" }, 404);
    if (request.method === "GET") return json({ ...SERVER, transport: "streamable-http", post: `${origin}/mcp` }, 405, { Allow: "POST, OPTIONS" });
    if (request.method !== "POST") return json(fail(null, -32600, "Use POST"), 405, { Allow: "POST, OPTIONS" });
    let body; try { body = await request.json(); } catch { return json(fail(null, -32700, "Parse error"), 400); }
    const ua = request.headers.get("User-Agent") || "";
    if (Array.isArray(body)) { const all = await Promise.all(body.map((m) => handle(m, undefined, ua))); record(env, ctx, body, all, ua); const out = all.filter(Boolean); return out.length ? json(out) : new Response(null, { status: 202, headers: CORS }); }
    const res = await handle(body, undefined, ua); record(env, ctx, [body], [res], ua); return res ? json(res) : new Response(null, { status: 202, headers: CORS });
  },
};
