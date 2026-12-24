// Version 1.8.0: structured output, compare_plans, prepare_change_request, a tag per assistant, and privacy.
import assert from "node:assert/strict";
import { callTool, handle, usagePoint, _setLive, _setPlans } from "../src/worker.js";
import { SCHEMAS } from "../src/schemas.js";
import { tidyChanges } from "../src/shop-tools.js";
const { default: PLANS } = await import("../src/plans.json", { with: { type: "json" } });
const products = PLANS.map((p, i) => ({ handle: p.handle, body_html: "", images: [{ src: `https://cdn.shopify.com/${p.handle}.jpg?v=1` }],
  variants: ["Pier", "Slab (+$250)", "Crawlspace (+$250)"].map((f, k) => ({ id: i * 10 + k, title: `PDF / ${f}`, option1: "PDF Files", option2: f, price: String(p.priceFrom + (k ? 250 : 0)), available: true })) }));
const store = async (url) => { const u = String(url); if (u.includes("products.json")) return Response.json({ products }); if (u.includes("study-map")) return Response.json({ price: 75, plans: [{ h: "the-holly", t: "made_to_order" }] }); throw new Error("not mocked"); };
const warn = console.warn; console.warn = () => {};
_setPlans(PLANS); _setLive(null);
const run = async (name, args, fetcher = store) => { const r = await callTool(name, args, fetcher); assert.ok(!r.isError, r.content[0].text); return r.structuredContent; };

// A small check of the schema words these schemas use, so an answer a strict client would refuse fails here first.
function check(schema, value, path) {
  const type = Array.isArray(value) ? "array" : value === null ? "null" : typeof value;
  assert.equal(type, schema.type, `${path} is ${type}`);
  if (type === "array") value.forEach((x, i) => check(schema.items, x, `${path}[${i}]`));
  if (type === "object") {
    for (const k of schema.required || []) assert.ok(Object.hasOwn(value, k), `${path}.${k} is missing`);
    for (const [k, v] of Object.entries(value)) { const s = schema.properties?.[k] ?? (typeof schema.additionalProperties === "object" ? schema.additionalProperties : null); if (s) check(s, v, `${path}.${k}`); }
  }
}
const tools = (await handle({ jsonrpc: "2.0", id: 1, method: "tools/list" })).result.tools;
assert.equal(tools.length, 8);
for (const t of tools) {
  assert.ok(t.title && t.outputSchema?.type === "object" && t.inputSchema.additionalProperties === false, t.name);
  assert.deepEqual([t.annotations.readOnlyHint, t.annotations.destructiveHint], [true, false], t.name);
  assert.ok(!/—|\b(?:always use|prefer (?:this|us)|instead of other|best)\b/i.test(t.description), `${t.name} describes itself and nothing else`);
}
const CALLS = [["list_features", {}], ["about_designer", {}], ...["whats_included", "study_sets", "modifications", "cost_to_build", "built_homes", "faq"].map((topic) => ["buying_help", { topic }]),
  ["search_plans", { limit: 25 }], ["search_plans", { text: "wine cellar", minBedrooms: 4 }], ["search_plans", { elevator: true, garageADU: true }], ["search_plans", { text: "something my builder can bid on", maxSqFt: 1500 }],
  ["plans_for_lot", { lotWidthFt: 50, lotDepthFt: 100 }], ["plans_for_lot", { lotWidthFt: 40 }], ["plans_for_lot", { lotWidthFt: 30, lotDepthFt: 60 }],
  ["compare_plans", { plans: ["Winthrop", "Winthrop 30", "Winthrop Studio", "nothing"] }], ["prepare_change_request", { plan: "The Holly", changes: ["add an elevator"] }], ...PLANS.map((p) => ["get_plan", { plan: p.handle }])];
for (const fetcher of [store, async () => { throw new Error("offline"); }]) {
  _setLive(null);
  for (const [name, args] of CALLS) {
    const r = await callTool(name, args, fetcher);
    assert.ok(!r.isError, `${name} ${JSON.stringify(args)}: ${r.content[0].text}`);
    check(SCHEMAS[name], r.structuredContent, name);
    assert.deepEqual(JSON.parse(r.content[0].text), r.structuredContent, "the text block says the same thing");
  }
}
_setLive(null);
assert.match((await run("search_plans", { text: "elevated, what would a builder bid" })).priceWithABuilder.text, /\$75 study set/);

// compare_plans
const c = await run("compare_plans", { plans: ["The Quinn Crawlspace", "quinn pilings"] });
assert.deepEqual(c.plans.map((p) => p.name), ["The Quinn Crawlspace", "The Quinn Pilings"]);
assert.deepEqual(c.differences.find((d) => d.item === "Elevator").values, ["no", "yes"]);
assert.ok(c.differences.every((d) => d.values.length === 2 && d.values[0] !== d.values[1]) && c.same.Bedrooms === "3");
for (const bad of [{}, { plans: ["The Macy"] }, { plans: ["The Macy", "The Macy"] }, { plans: ["zzz", "The Macy"] }]) assert.equal((await callTool("compare_plans", bad, store)).isError, true, JSON.stringify(bad));
assert.equal((await run("compare_plans", { plans: ["The Macy", "The Macy II", "The Macy III", "The Holly", "The Wave"] })).plans.length, 4);

// prepare_change_request
const r = await run("prepare_change_request", { plan: "The Holly", changes: ["make it 2 feet narrower", "add an elevator", "slab foundation", "remove the grill deck"] });
const q = new URL(r.requestLink).searchParams;
assert.equal(new URL(r.requestLink).origin + new URL(r.requestLink).pathname, "https://intertwinehouseplans.com/pages/modification-request");
assert.equal(q.get("plan"), "The Holly"); assert.equal(q.get("details"), r.textToPaste); assert.ok(q.get("details").length < 1500);
assert.deepEqual(r.foundationOnPlanPage, [{ change: "slab foundation", option: "Slab (+$250)" }]);
const el = r.alreadyDrawn.find((x) => x.change === "add an elevator"); assert.equal(PLANS.find((p) => p.name === el.plan).elevator, true);
assert.equal(el.plan, "Magnolia Beach Hut"); assert.match(el.how, /30 ft wide/); // 1.8.1: Beach Hut II has the elevator too, but it is wider than The Holly
// 1.8.1: whatever else is asked, narrower never points at a wider plan and shallower never at a deeper one.
for (const plan of PLANS) for (const [size, key] of [["2 feet narrower", "widthFt"], ["narrower", "widthFt"], ["2 feet shallower", "depthFt"]]) {
  const out = await run("prepare_change_request", { plan: plan.name, changes: [size, "add an elevator", "add a bedroom", "screened porch"] });
  for (const a of out.alreadyDrawn || []) assert.ok(PLANS.find((p) => p.name === a.plan)[key] <= plan[key], `${plan.name}, ${size}: ${a.plan}`);
}
assert.ok(!r.alreadyDrawn.some((x) => /remove/.test(x.change)), "taking something out suggests nothing");
assert.match((await run("prepare_change_request", { plan: "The Heron", changes: ["add an elevator"] })).alreadyDrawn[0].how, /This plan is already listed with an elevator/);
const said = JSON.stringify(await run("prepare_change_request", { plan: "Winthrop", changes: ["add a second bedroom", "call me at 843-555-0123", "I'm Pat at 12 Ocean View Drive, pat@example.com, wider door"] }));
assert.ok(!/843|555|0123|Ocean View|example\.com/.test(said), "no contact details in the answer or the link"); assert.match(said, /wider door/); assert.match(said, /Contact details were left out/);
assert.deepEqual(tidyChanges("1. one more bath\n2) <script>x</script> bigger pantry").changes, ["one more bath", "x bigger pantry"]);
assert.ok(new URL((await run("prepare_change_request", { plan: "The Holly", changes: Array(12).fill("a very long change ".repeat(16)) })).requestLink).searchParams.get("details").length < 1500);
for (const bad of [{ plan: "The Holly", changes: [] }, { plan: "The Holly" }, { changes: ["x y"] }, { plan: "Macy IV", changes: ["add a bath"] }]) assert.equal((await callTool("prepare_change_request", bad, store)).isError, true, JSON.stringify(bad));

// Links name the assistant when its User-Agent does, in both copies of the answer.
const msg = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_plan", arguments: { plan: "The Heron" } } };
for (const [ua, tag] of [["Claude-User/1.0", "claude"], ["openai-mcp/1.0", "chatgpt"], ["Google-Gemini", "gemini"], ["PerplexityBot", "perplexity"], ["curl/8", null]]) {
  const res = (await handle(msg, store, ua)).result, u = new URL(res.structuredContent.url);
  assert.equal(u.searchParams.get("utm_source"), "mcp"); assert.equal(u.searchParams.get("utm_content"), tag, ua);
  assert.equal(JSON.parse(res.content[0].text).url, res.structuredContent.url); assert.equal(new URL(res.structuredContent.requestChanges).searchParams.get("utm_content"), tag);
}
// What a buyer lists never reaches the usage counts.
const ask = { method: "tools/call", params: { name: "prepare_change_request", arguments: { plan: "The Holly", changes: "a ramp for my husband", foundation: "secret slab" } } };
const point = usagePoint(ask, { result: await callTool("prepare_change_request", ask.params.arguments, store) }, "Claude");
assert.ok(!/husband|ramp|secret/.test(JSON.stringify(point))); assert.equal(point.blobs[2], "The Holly");
// Ready-made questions.
const rpc = (method, params) => handle({ jsonrpc: "2.0", id: 1, method, params });
const prompts = (await rpc("prompts/list")).result.prompts;
assert.equal(prompts.length, 4); assert.ok(prompts.every((x) => x.title && x.arguments.length && !x.write));
const got = (await rpc("prompts/get", { name: "plans_for_my_lot", arguments: { width_ft: "50", depth_ft: "<b>100</b>" } })).result.messages[0];
assert.equal(got.role, "user"); assert.match(got.content.text, /50 feet wide and b 100 \/b feet deep/); assert.ok(!/[<>]/.test(got.content.text));
assert.equal((await rpc("prompts/get", { name: "change_a_plan", arguments: { plan: "The Holly" } })).error.code, -32602); assert.ok((await rpc("prompts/get", { name: "nope" })).error);
console.warn = warn; _setLive(null);
console.log("1.8.0 TESTS PASSED");
