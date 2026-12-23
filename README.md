# Intertwine House Plans: Plan Finder MCP server

[![Listed on mcpservers.org](https://mcpservers.org/badge.svg)](https://mcpservers.org/servers/atlasdigitaldesign/intertwine-plans-mcp) [![Intertwine House Plans MCP connector](https://glama.ai/mcp/connectors/com.intertwinehouseplans.agents/intertwine-house-plans-plan-finder/badges/score.svg)](https://glama.ai/mcp/connectors/com.intertwinehouseplans.agents/intertwine-house-plans-plan-finder) [![M8ven Score](https://m8ven.ai/badge/mcp/atlasdigitaldesign-intertwine-plans-mcp-ip9p16?v=b18177c1e5b622f61176b2dadcb23d9a)](https://m8ven.ai/mcp/atlasdigitaldesign-intertwine-plans-mcp-ip9p16?s=readme) [![mcprush](https://img.shields.io/badge/listed%20on-mcprush-brightgreen)](https://mcprush.com/to/intertwine-plans-mcp?ref=badge) [![mcptry](https://mcptry.com/badge/io.github.AtlasDigitalDesign/intertwine-plans)](https://mcptry.com/servers/io.github.AtlasDigitalDesign/intertwine-plans)

A read-only MCP server that lets AI assistants search the house plans of residential designer Angela Kamer, sold direct at [intertwinehouseplans.com](https://intertwinehouseplans.com). Buyers ask for things like an elevated coastal plan with an elevator under 2,000 square feet, or a plan that fits a 50 by 100 foot lot. The server answers with matching plans, their specs, photos, current prices and a link to each plan's own page.

Endpoint: https://agents.intertwinehouseplans.com/mcp (Streamable HTTP, stateless, no auth)
Server card: https://agents.intertwinehouseplans.com/.well-known/mcp/server-card.json
Same data as JSON: https://agents.intertwinehouseplans.com/plans.json

## Tools

- `search_plans`: bedrooms, bathrooms, heated square feet, stories, maximum width and depth, elevated or pilings foundation, elevator, drive-under garage, in-law suite, garage ADU, virtual tour, style (beach, cottage, Low Country, carriage house), words in the description, starting price. Each result has a photo and the current price, with the regular price when a sale is running.
- `get_plan`: everything about one plan by name, for example The Heron: specs, garage, ceilings, roof pitch, framing, the smallest lot it suits, foundation options, every package with its price, photos and floor plans, the full write-up, the study set and how to request changes
- `plans_for_lot`: plans whose footprint fits a lot after setbacks (a first screen, not a zoning check)
- `list_features`: the styles and features, with plan counts
- `about_designer`: who draws the plans, file formats, study sets and modifications
- `buying_help`: what a plan set includes, study sets, changing a plan, cost to build, plans that have been built, and the store's FAQ

## Try it

```
curl -X POST https://agents.intertwinehouseplans.com/mcp \
  -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"search_plans","arguments":{"elevated":true,"elevator":true,"minBedrooms":3}}}'
```

## How it runs

`src/worker.js` is a Cloudflare Worker. Plan specs are in `src/plans.json`. Photos, package prices, sale prices, the write-ups, study sets and the FAQ are read from the store's public pages and kept for 30 minutes, so prices are never more than half an hour old. If the store can't be reached, every tool still answers from the specs. The MCP tools are read-only and require no account or key. `node test.mjs` runs the MCP and storefront tests with external calls mocked.

## Storefront plan search (1.3.2)

`POST /search` accepts JSON with `query` and a one-use Turnstile `token` from the storefront. The Worker verifies the requested origin, the Turnstile hostname and action (`plan_search`), and the input length before reserving a model call. The `SEARCH_BUDGET` Durable Object enforces ten verified requests per IP per UTC minute and a global daily maximum of 500 Haiku calls. After the cap or if Haiku is unavailable, the endpoint uses keyword search. Prices are omitted when current store data is unavailable. The endpoint returns at most six results and only deterministic explanations based on catalog facts.

Set `TURNSTILE_SECRET` in the Worker secret store, alongside the existing `ANTHROPIC_API_KEY`. Set `SHOPIFY_PREVIEW_ORIGIN` to the exact approved preview origin in `wrangler.toml`; only that origin and the public storefront are accepted. The theme must use the matching public Turnstile site key. Review the Durable Object migration before deploying. No model or secret is used by local tests.

See the site-search monthly readout script beside `usage_report.sh` in the Atlas Drive Plan Finder folder. Analytics records catalog-related phrasing and validated non-text filters; blocked or unrelated requests have empty query text.

## Data

70 plan sets (59 house plans and 11 garage ADU plans) by Angela Kamer, residential designer. The plan page is always the source of truth.

Built by [Atlas Digital Design](https://atlasdigital.design).
