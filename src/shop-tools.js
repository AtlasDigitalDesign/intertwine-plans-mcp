// Two buyer tools added in 1.8.0: prepare_change_request and compare_plans. Both only read.
// prepare_change_request never sends anything, never gives a price and never says a change will work;
// it hands back the store's own form with the plan and the buyer's list filled in.
import { plain } from "./search-vocab.js";
import { CONTACT } from "./site-search.js";
import { readTextFilter, textHit, hasText, otherVersions, lookUpPlan, FLAGS, ft, topBaths } from "./match.js";

const MAX_CHANGES = 12, MAX_EACH = 300, MAX_DETAILS = 1400; // the form keeps the first 1,500 characters
const REMOVES = /^(?:please\s+)?(?:remove|delete|drop|lose|take out|get rid of|eliminate|omit|skip|no|without)\b/i;
const ORDINAL = { second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, "2nd": 2, "3rd": 3, "4th": 4, "5th": 5, "6th": 6 };
const commas = (x) => String(x).replace(/\B(?=(\d{3})+(?!\d))/, ",");
const beds = (p) => p.bedrooms + (p.optionalBedrooms || 0);

// The buyer's list, tidied: no markup, no contact details (the form asks for those itself), no empty lines.
export function tidyChanges(value) {
  const list = (Array.isArray(value) ? value : String(value ?? "").split(/\n|;/)).filter((x) => typeof x === "string");
  let leftOut = false;
  const contact = new RegExp(CONTACT.source, "gi");
  const changes = list.map((x) => {
    const clean = x.replace(/<[^>]*>/g, " ").replace(/[<>{}\\`]/g, " ").replace(/https?:\/\/\S+/gi, " ").replace(contact, () => { leftOut = true; return " "; })
      .replace(/\b(?:please\s+)?(?:call|text|e-?mail|reach|contact)\s+(?:me|us)\b[^,.;]*/gi, () => { leftOut = true; return " "; });
    return clean.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").replace(/\s+/g, " ").trim().slice(0, MAX_EACH);
  }).filter((x) => /[a-z]{2}/i.test(x)).slice(0, MAX_CHANGES);
  return { changes, leftOut };
}

// What one change asks for, in terms the catalog can answer: a test on a plan, and how to say it. Null when it can't.
function wanted(change, plan, plans, live) {
  if (REMOVES.test(change)) return null;
  const t = change.toLowerCase();
  let m;
  const size = (m = t.match(/(\d+(?:\.\d+)?)\s*(?:ft|feet|foot|')\s*(narrower|less wide|shallower|shorter)/)) || (m = t.match(/(narrower|shallower|shorter)\s+by\s+(\d+(?:\.\d+)?)/));
  if (size) {
    const by = Number(/\d/.test(m[1]) ? m[1] : m[2]), word = /\d/.test(m[1]) ? m[2] : m[1], wide = /narrower|wide/.test(word);
    const key = wide ? "widthFt" : "depthFt", limit = plan[key] - by;
    return limit > 0 ? { test: (p) => p[key] <= limit + 1e-6 && beds(p) >= beds(plan), say: (p) => `${ft(p[key])} ${wide ? "wide" : "deep"} as drawn` } : null;
  }
  if (/\bbed ?rooms?\b/.test(t) && /\b(?:add|another|extra|additional|more|need|want|with|plus|\d|second|third|fourth|fifth|sixth)\b/.test(t) && !/\b(?:bigger|larger|move|swap|closet|wall)\b/.test(t)) {
    const asked = (m = t.match(/\b(\d)\s*(?:-\s*)?bed/)) ? Number(m[1]) : (m = t.match(/\b(second|third|fourth|fifth|sixth|2nd|3rd|4th|5th|6th)\s+bed/)) ? ORDINAL[m[1]] : plan.bedrooms + 1;
    const need = asked > plan.bedrooms ? asked : plan.bedrooms + asked;
    if (need > plan.bedrooms && need <= 8) return { test: (p) => beds(p) >= need, say: (p) => (p.bedrooms >= need ? `${p.bedrooms} bedrooms as drawn` : `${p.bedrooms} bedrooms plus ${p.optionalBedrooms} optional`) };
  }
  // Only house features the catalog tracks as yes or no, or collections; loose words in a sentence are not enough to match on.
  const text = readTextFilter(change, plans, live);
  const flags = Object.keys(FLAGS).filter((k) => text.filters[k] === true);
  if (flags.length) return { test: (p) => flags.every((k) => p[k]), say: () => `listed with ${flags.map((k) => (/^[aeiou]/.test(FLAGS[k][0]) ? "an " : "a ") + FLAGS[k][0]).join(" and ")}` };
  const words = plain(change).match(/\b(?:screened (?:in )?porch|wraparound porch|bunk room|golf cart|loft|butlers? pantry|outdoor (?:shower|kitchen)|plunge pool|fireplace|reverse living|(?:2|two|3|three) car garage|carport|walk ?out basement)\b/g);
  if (!words) return null;
  const read = readTextFilter(words.join(" "), plans, live);
  return hasText(read) ? { test: (p) => textHit(p, read, live) !== null, say: () => `listed with: ${words.join(", ")}` } : null;
}

export function prepareChange({ plan, changes: raw, foundation }, plans, live, h) {
  const { changes, leftOut } = tidyChanges(raw);
  if (!changes.length && !foundation) return { error: "List the changes in `changes`, one per item, in the buyer's words." };
  const store = live?.byHandle?.[plan.handle];
  const offered = (store?.foundationOptions || []).map((name) => name.replace(/\s+/g, " ").trim());
  const near = (p) => Math.abs(p.heatedSqFt - plan.heatedSqFt) / plan.heatedSqFt + 0.15 * Math.abs(beds(p) - beds(plan)) + (p.elevated === plan.elevated ? 0 : 0.5);
  const family = new Set(otherVersions(plan, plans).map((v) => v.plan.handle));
  // Someone who asked for narrower is never shown a wider plan, whichever change it answers (1.8.1).
  const narrower = changes.some((c) => !REMOVES.test(c) && /\b(?:narrower|less wide|skinnier)\b/i.test(c));
  const shallower = changes.some((c) => !REMOVES.test(c) && (/\b(?:shallower|less deep)\b/i.test(c) || /\d\s*(?:ft|feet|foot|')\s*shorter\b/i.test(c)));
  const rightWay = (p) => (!narrower || p.widthFt <= plan.widthFt) && (!shallower || p.depthFt <= plan.depthFt);
  const sizes = (p) => [narrower && p.widthFt ? `${ft(p.widthFt)} wide` : "", shallower && p.depthFt ? `${ft(p.depthFt)} deep` : ""].filter(Boolean);
  const alreadyDrawn = [], pickFoundation = [];
  for (const change of [...changes, ...(foundation ? [String(foundation).slice(0, 100)] : [])]) {
    // A foundation the plan page already sells needs no quote.
    const kinds = REMOVES.test(change) ? [] : ["slab", "crawl", "piling", "pier", "basement", "cmu"].filter((k) => new RegExp(`\\b${k}`, "i").test(change));
    const option = kinds.length ? offered.find((o) => kinds.some((k) => o.toLowerCase().includes(k))) : null;
    if (option) { pickFoundation.push({ change, option }); continue; }
    const want = wanted(change, plan, plans, live);
    if (!want) continue;
    if (want.test(plan)) { alreadyDrawn.push({ change, plan: plan.name, how: `This plan is ${want.say(plan)}`.replace("is listed", "is already listed"), url: h.link(plan.url) }); continue; }
    const hit = plans.filter((p) => p.handle !== plan.handle && p.garageADU === plan.garageADU && want.test(p) && rightWay(p))
      .sort((a, b) => Number(family.has(b.handle)) - Number(family.has(a.handle)) || near(a) - near(b))[0];
    // A plan of a very different size is no help to someone who picked this one.
    if (hit && (family.has(hit.handle) || near(hit) <= (plan.garageADU ? 1 : 0.5))) alreadyDrawn.push({ change, plan: hit.name, how: [want.say(hit), `${commas(hit.heatedSqFt)} heated sq ft`, ...sizes(hit).filter((x) => !want.say(hit).startsWith(x))].join(", ").replace(/^./, (c) => c.toUpperCase()), url: h.link(hit.url) });
  }
  const list = [...changes, ...(foundation ? [`Foundation: ${tidyChanges([foundation]).changes[0] || ""}`.trim()] : [])].filter((x) => x !== "Foundation:");
  let details = `Changes to ${plan.name}:\n${list.map((x, i) => `${i + 1}. ${x}`).join("\n")}`;
  if (details.length > MAX_DETAILS) details = `${details.slice(0, MAX_DETAILS).replace(/\s+\S*$/, "")} ...`;
  const query = new URLSearchParams({ plan: plan.name, plan_url: plan.url, details });
  if (store?.images?.[0]?.url) query.set("plan_image", store.images[0].url);
  return {
    plan: plan.name, planPage: h.link(plan.url), changes: list,
    requestLink: h.link(`${h.form}?${query}`), textToPaste: details,
    alreadyDrawn: alreadyDrawn.length ? alreadyDrawn : undefined,
    foundationOnPlanPage: pickFoundation.length ? pickFoundation : undefined,
    whatHappensNext: [
      "The link opens the store's change request form with the plan and this list filled in. If the list is missing, paste textToPaste.",
      "Nothing is sent until the buyer adds a name and email and submits the form.",
      "The designer replies with a free written quote. Most requests get an answer within 1 to 2 business days.",
      "Nothing is owed until the buyer approves the quote.",
    ],
    note: `Only the designer can say whether a change works and what it costs.${leftOut ? " Contact details were left out of the link; the form asks for them." : ""}`,
  };
}

// Two to four plans side by side: the rows that differ, then what they share.
export function comparePlans(names, plans, live, h) {
  const asked = [...new Set((Array.isArray(names) ? names : String(names ?? "").split(/,|\bvs\.?\b|\band\b/i)).map((x) => String(x).trim()).filter(Boolean))];
  if (asked.length < 2) return { error: "Name two to four plans in `plans`, for example [\"The Macy\", \"The Macy II\"]." };
  const found = [], notFound = [];
  for (const name of asked.slice(0, 4)) {
    const { plan, suggestions = [] } = lookUpPlan(name, plans);
    if (!plan) notFound.push({ asked: name.slice(0, 80), closeNames: suggestions.slice(0, 3).map((p) => p.name) });
    else if (!found.includes(plan)) found.push(plan);
  }
  if (found.length < 2) return { error: `Found ${found.length ? `only ${found[0].name}` : "none of those plans"}.${notFound.map((x) => ` No plan named "${x.asked}"${x.closeNames.length ? `; close names: ${x.closeNames.join(", ")}` : ""}.`).join("")}` };
  const yes = (k) => (p) => (typeof p[k] === "boolean" ? (p[k] ? "yes" : "no") : null);
  const money = (x) => (x == null ? null : `$${commas(Number.isInteger(x) ? x : x.toFixed(2))}`);
  const rows = [
    ["Starting price", (p) => money(live?.byHandle?.[p.handle]?.priceFrom ?? p.priceFrom)],
    ["Heated square feet", (p) => (p.heatedSqFt ? commas(p.heatedSqFt) : null)],
    ["Total square feet", (p) => (p.totalSqFt ? commas(p.totalSqFt) : null)],
    ["Bedrooms", (p) => (p.bedrooms == null ? null : `${p.bedrooms === 0 ? "studio" : p.bedrooms}${p.optionalBedrooms ? ` plus ${p.optionalBedrooms} optional` : ""}`)],
    ["Bathrooms", (p) => (p.bathrooms == null ? null : p.optionalBathrooms ? `${p.bathrooms} to ${topBaths(p)}` : String(p.bathrooms))],
    ["Stories", (p) => (p.stories == null ? null : String(p.stories))],
    ["Width", (p) => ft(p.widthFt) || null], ["Depth", (p) => ft(p.depthFt) || null],
    ["Height to the ridge", (p) => p.maxRidgeHeight ?? null],
    ["Foundation", (p) => p.foundation ?? null], ["Garage", (p) => p.garage ?? null],
    ["Ceilings", (p) => p.ceilings ?? null], ["Roof pitch", (p) => p.roofPitch ?? null],
    ["Raised foundation", yes("elevated")], ["Elevator", yes("elevator")], ["Drive-under garage", yes("driveUnder")],
    ["In-law suite", yes("inLawSuite")], ["Virtual tour", yes("virtualTour")],
    ["Styles", (p) => (p.features || []).filter((f) => ["beach", "cottage", "Low Country", "carriage house", "reverse living", "narrow lot"].includes(f)).join(", ") || "none listed"],
    ["$75 study set", (p) => { const l = live?.byHandle?.[p.handle]; return l?.studySet ? (l.studySet.madeToOrder ? "yes, made on request" : "yes") : l?.noStudySet ? "no" : null; }],
  ];
  const differences = [], same = {};
  for (const [item, read] of rows) {
    const values = found.map((p) => read(p) ?? "not listed");
    if (new Set(values).size > 1) differences.push({ item, values });
    else if (values[0] !== "not listed") same[item] = values[0];
  }
  return { plans: found.map((p) => ({ name: p.name, subtitle: p.subtitle, image: live?.byHandle?.[p.handle]?.images?.[0]?.url, virtualTourUrl: p.virtualTour ? `${h.link(p.url)}#tour-360` : undefined, url: h.link(p.url) })),
    differences, same, notFound: notFound.length ? notFound : undefined,
    note: `Values are in the same order as plans.${differences.length ? "" : " The listings show no difference in these specs; compare the floor plans on each page."} get_plan has the photos and the full write-up.` };
}
