// Output shapes for the MCP tools (1.8.0). Clients check answers against these, so they name the fields an
// assistant relies on and leave room for the rest: nothing is required that a plan's listing could lack.
const S = { type: "string" }, N = { type: "number" }, B = { type: "boolean" };
const list = (items, description) => ({ type: "array", items, ...(description ? { description } : {}) });
const obj = (properties, required = [], description) => ({ type: "object", properties, ...(required.length ? { required } : {}), ...(description ? { description } : {}) });
const plan = {
  name: S, why: { ...S, description: "Why the plan is in the list, from its own listing" }, subtitle: S, bedrooms: N, optionalBedrooms: N, bathrooms: N, heatedSqFt: N, stories: N,
  footprint: S, foundation: S, features: list(S), priceFrom: { ...N, description: "US dollars, current price" }, regularPrice: N, onSale: B, image: S, virtualTourUrl: S, url: { ...S, description: "The plan's page on the store" },
};
const planItem = obj({ ...plan, heightNote: { ...S, description: "Only from plans_for_lot with a town: the listed ridge height is over the town's limit as drawn" } }, ["name", "url"]);
// 1.8.3: the town's published numbers behind a plans_for_lot answer, with their source and the date they were read.
const townRules = obj({ found: B, asked: S, townsOnFile: list(S), town: S, county: S, district: S, districtName: S, districtAssumed: B, districtNotOnFile: S, otherDistricts: list(S),
  setbacks: obj({ frontFt: N, sideFt: N, rearFt: N, cornerSideFt: N }), sideRule: S, maxHeightFt: N, maxHeightVeZoneFt: N, maxHeightXZoneFt: N, heightMeasuredFrom: S, heightBasis: S,
  maxCoveragePct: N, coverageBasis: S, maxImperviousPct: N, minLotWidthFt: N, minLotSqFt: N, freeboardFt: N, floodNotes: S, notes: S, sourceUrl: S, sourceNote: S, readDate: S, confirm: S, note: S }, ["found"],
  "The town's published zoning numbers, never a zoning decision");
const nearItem = obj({ ...plan, missesOn: list(S, "What this plan misses, in plain words"), requestChanges: S }, ["name", "url", "missesOn"]);
const loosen = list(obj({ requirement: S, plansWithoutIt: N }), "Requirements that rule plans out, with how many plans come back without each");
export const SCHEMAS = {
  search_plans: obj({ count: { ...N, description: "Plans that meet every requirement" }, plans: list(planItem), closest: list(nearItem, "Near plans, only when count is 0"), whatToLoosen: loosen, note: S,
    readTextAs: obj({}, [], "How the text filter was read"), priceWithABuilder: obj({ text: S, url: S }), requestChanges: S, designer: S, store: S }, ["count", "plans"]),
  get_plan: obj({ ...plan, readNameAs: S, alsoMatches: list(S), totalSqFt: N, widthFt: N, depthFt: N, maxRidgeHeight: S, elevated: B, elevator: B, driveUnder: B, inLawSuite: B, garageADU: B, virtualTour: B,
    garage: S, groundLevel: S, ceilings: S, roofPitch: S, framing: S, fitsLotsFromFt: N, foundationOptions: list(S), packages: list(obj({ name: S, price: N, regularPrice: N })), images: list(obj({ url: S, alt: S })),
    studySet: obj({ url: S, price: N, creditedTowardPlan: B, madeToOrder: B, howToOrder: S }), requestChanges: S, builtExample: S, otherVersions: list(obj({ name: S, differs: S, url: S })), alsoKnownAs: list(S), summary: S, description: S, designer: S, pricesAsOf: S }, ["name", "url"]),
  plans_for_lot: obj({ buildableArea: S, setbacksUsed: obj({ sideFt: N, frontFt: N, rearFt: N, assumed: list(S, "Setbacks the buyer didn't give"), fromTown: list(S, "Setbacks filled from the town's published numbers") }), matches: N, plans: list(planItem), nearMisses: list(nearItem, "Over by 2 feet or less"), nearMissCount: N, closest: list(nearItem), townRules, lotFitPage: S, note: S }, ["buildableArea", "setbacksUsed", "matches", "plans"]),
  compare_plans: obj({ plans: list(obj({ name: S, subtitle: S, image: S, virtualTourUrl: S, url: S }, ["name", "url"])), differences: list(obj({ item: S, values: list(S, "Same order as plans") }, ["item", "values"])), same: obj({}, [], "Specs the plans share"), notFound: list(obj({ asked: S, closeNames: list(S) })), note: S }, ["plans", "differences"]),
  prepare_change_request: obj({ plan: S, planPage: S, changes: list(S), requestLink: { ...S, description: "The store's form with the plan and the list filled in; the buyer sends it" }, textToPaste: S,
    alreadyDrawn: list(obj({ change: S, plan: S, how: S, url: S }), "Plans that already have what was asked for"), foundationOnPlanPage: list(obj({ change: S, option: S }), "Foundations the plan page already sells"), whatHappensNext: list(S), note: S }, ["plan", "changes", "requestLink"]),
  list_features: obj({ totalPlans: N, features: { type: "object", additionalProperties: N } }, ["totalPlans", "features"]),
  about_designer: obj({ designer: S, store: S, background: S, sells: S, formats: S, studySets: S, modifications: S, modificationRequest: S, note: S, plans: N, helpTopics: list(S) }, ["designer", "store"]),
  buying_help: obj({ topic: S, title: S, page: S, text: S, questions: list(obj({ question: S, answer: S })), plans: list(planItem) }, ["topic", "title", "page"]),
};
