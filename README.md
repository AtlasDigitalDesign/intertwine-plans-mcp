# Intertwine House Plans: Plan Finder MCP server

[![Listed on mcpservers.org](https://mcpservers.org/badge.svg)](https://mcpservers.org/servers/atlasdigitaldesign/intertwine-plans-mcp) [![Intertwine House Plans MCP connector](https://glama.ai/mcp/connectors/com.intertwinehouseplans.agents/intertwine-house-plans-plan-finder/badges/score.svg)](https://glama.ai/mcp/connectors/com.intertwinehouseplans.agents/intertwine-house-plans-plan-finder) [![M8ven Score](https://m8ven.ai/badge/mcp/atlasdigitaldesign-intertwine-plans-mcp-ip9p16?v=b18177c1e5b622f61176b2dadcb23d9a)](https://m8ven.ai/mcp/atlasdigitaldesign-intertwine-plans-mcp-ip9p16?s=readme) [![mcprush](https://img.shields.io/badge/listed%20on-mcprush-brightgreen)](https://mcprush.com/to/intertwine-plans-mcp?ref=badge) [![mcptry](https://mcptry.com/badge/io.github.AtlasDigitalDesign/intertwine-plans)](https://mcptry.com/servers/io.github.AtlasDigitalDesign/intertwine-plans)

A read-only MCP server that lets AI assistants search the house plans of residential designer Angela Kamer, sold direct at [intertwinehouseplans.com](https://intertwinehouseplans.com). Buyers ask for things like an elevated coastal plan with an elevator under 2,000 square feet, or a plan that fits a 50 by 100 foot lot. The server answers with matching plans, their specs, photos, current prices and a link to each plan's own page.

Endpoint: https://agents.intertwinehouseplans.com/mcp (Streamable HTTP, stateless, no auth)
Server card: https://agents.intertwinehouseplans.com/.well-known/mcp/server-card.json
Same data as JSON: https://agents.intertwinehouseplans.com/plans.json

## Tools

- `search_plans`: bedrooms, bathrooms, heated square feet, stories, maximum width and depth, elevated or pilings foundation, elevator, drive-under garage, in-law suite, garage ADU, virtual tour, style (beach, cottage, Low Country, carriage house, reverse living, narrow lot), a buyer's own words (upside down house, bunk room, golf cart garage), starting price. An optional bedroom or bath on the plan counts toward the number asked for, and the answer says it is optional or gives the range. Each result says why it matches and has a photo and the current price, with the regular price when a sale is running. When nothing matches, it returns the nearest plans and what each one misses.
- `get_plan`: everything about one plan by name, for example The Heron: specs, garage, ceilings, roof pitch, framing, the smallest lot it suits, foundation options, every package with its price, photos and floor plans, the full write-up, the study set, other versions of the same design, and a change request link with the plan filled in. Small misspellings are fine
- `plans_for_lot`: plans whose footprint fits a lot after setbacks (a first screen, not a zoning check). It names the setbacks it assumed, lists plans that miss by 2 feet or less, and links the store's lot fit page for the same lot. Depth is optional. With a town (25 NC and SC beach towns are on file in `src/town-rules.json`; the state must match) and the zoning district (always needed; without it nothing is applied and the districts on file are listed) it fills the setbacks the buyer did not give from the numbers in the town's own published code and returns them with the height limit, flood notes, a link to that section of the code and the date they were read. `ifTheBuildableAreaChanges` shows how many plans fit, and which are added or lost, with a foot or two more or less buildable width or depth. The state must match the town on file, and a state that cannot be read applies nothing. Usage analytics are an allowlist: finite numbers, yes or no, values from each tool's own lists, catalog plan names, and a town from a fixed list; nothing typed is kept. Version 1.8.7 adds `cornerLot` and `streetSideSetbackFt` for corner lots, and a village name on the Outer Banks (Avon, Buxton, Corolla and others) finds its county's entry. Version 1.8.8 returns the fixed flood heights some towns set, foundation rules, the height limit for flood areas, how current each town's online code is, the smaller-lot setbacks Isle of Palms and Kill Devil Hills set by lot area, how much ground the town's coverage limit gives on that lot and which plans could cover more, and, for plans with garage doors on the side only, how much room the lot leaves beside the house for cars to turn in.
- `compare_plans`: two to four plans side by side, showing only what differs
- `prepare_change_request`: the buyer's changes, in their words, put into a link to the store's free quote form. It names any plan that already has what was asked for. It sends nothing and gives no price
- `list_features`: the styles and features, with plan counts
- `about_designer`: who draws the plans, file formats, study sets and modifications
- `buying_help`: what a plan set includes, study sets, changing a plan, cost to build, plans that have been built, and the store's FAQ

Every tool returns structured output with a schema, plus the same JSON as text. Four ready-made prompts cover the common questions: lot fit, a wish list, a comparison and a change request. Links carry `utm_source=mcp`, and `utm_content` with the assistant's name when its User-Agent gives one.

## Add it to Claude

[Add Plan Finder to Claude](https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Intertwine%20House%20Plans&connectorUrl=https%3A%2F%2Fagents.intertwinehouseplans.com%2Fmcp). Steps for ChatGPT, Gemini, Perplexity, Grok and Le Chat are on the [docs page](https://agents.intertwinehouseplans.com/docs).

## Try it

```
curl -X POST https://agents.intertwinehouseplans.com/mcp \
  -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"search_plans","arguments":{"elevated":true,"elevator":true,"minBedrooms":3}}}'
```

## How it runs

`src/worker.js` is a Cloudflare Worker. Plan specs are in `src/plans.json`. Photos, package prices, sale prices, the write-ups, study sets and the FAQ are read from the store's public pages and kept for 30 minutes, so prices are never more than half an hour old. If the store can't be reached, every tool still answers from the specs. The MCP tools are read-only and require no account or key. `npm test` runs every test with external calls mocked: `test.mjs` (tools, storefront search, live specs), then the 1.7 and 1.8 tool tests, then `tests/buyer_questions.json`: 40 questions buyers ask, with a pass mark of 38.

How a search is read: `src/search-vocab.js` holds the one buyer vocabulary, shared with the storefront search. `src/match.js` finds words in the listings, explains matches, picks the nearest plans and looks up names. `src/shop-tools.js` holds the comparison and the change request, `src/schemas.js` the output shapes, `src/prompts.js` the ready-made questions. `src/families.js` lists the designs that come in more than one version; add a new version there by hand.

## Storefront plan search (1.3.2)

`POST /search` accepts JSON with `query` and a one-use Turnstile `token` from the storefront. The Worker verifies the requested origin, the Turnstile hostname and action (`plan_search`), and the input length before reserving a model call. The `SEARCH_BUDGET` Durable Object enforces ten verified requests per IP per UTC minute and a global daily maximum of 500 Haiku calls. After the cap or if Haiku is unavailable, the endpoint uses keyword search. Prices are omitted when current store data is unavailable. The endpoint returns at most six results and only deterministic explanations based on catalog facts.

Set `TURNSTILE_SECRET` in the Worker secret store, alongside the existing `ANTHROPIC_API_KEY`. Set `SHOPIFY_PREVIEW_ORIGIN` to the exact approved preview origin in `wrangler.toml`; only that origin and the public storefront are accepted. The theme must use the matching public Turnstile site key. Review the Durable Object migration before deploying. No model or secret is used by local tests.

See the site-search monthly readout script beside `usage_report.sh` in the Atlas Drive Plan Finder folder. Analytics records catalog-related phrasing and validated non-text filters; blocked or unrelated requests have empty query text.

## Data

70 plan sets (59 house plans and 11 garage ADU plans) by Angela Kamer, residential designer. The plan page is always the source of truth.

Built by [Atlas Digital Design](https://atlasdigital.design).
