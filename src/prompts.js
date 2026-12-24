// Ready-made questions a buyer can pick from the assistant's own menu (MCP prompts, 1.8.0). Each one only writes
// the buyer's message; the assistant then uses the tools as it would for a typed question.
const clean = (x, max = 300) => String(x ?? "").replace(/[<>{}`\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const PROMPTS = [
  { name: "plans_for_my_lot", title: "Which plans fit my lot?", description: "Give your lot's width, and the depth and setbacks if you know them.",
    arguments: [{ name: "width_ft", description: "Lot width in feet", required: true }, { name: "depth_ft", description: "Lot depth in feet, if you know it", required: false }, { name: "setbacks", description: "Side, front and rear setbacks, if you know them", required: false }],
    write: (a) => `Which Intertwine house plans fit my lot? It is ${a.width_ft} feet wide${a.depth_ft ? ` and ${a.depth_ft} feet deep` : ""}.${a.setbacks ? ` The setbacks are ${a.setbacks}.` : ""} Tell me which setbacks you assumed, show the plans that fit with their pictures and links, and list any that just miss.` },
  { name: "find_my_house", title: "Find a plan from my wish list", description: "Say what you want in your own words.",
    arguments: [{ name: "wishes", description: "For example: 3 bedrooms on pilings, elevator, screened porch, under 2,000 sq ft", required: true }],
    write: (a) => `Find Intertwine house plans for this wish list: ${a.wishes}. Show the best three with pictures, size, price and a link, and say why each one fits. If nothing has all of it, show the closest plans and what each one is missing.` },
  { name: "compare_plans_for_me", title: "Compare plans side by side", description: "Name two to four plans.",
    arguments: [{ name: "plans", description: "For example: The Macy, The Macy II", required: true }],
    write: (a) => `Compare these Intertwine house plans side by side: ${a.plans}. Show only what is different, then tell me what each one suits.` },
  { name: "change_a_plan", title: "Ask for changes to a plan", description: "Name the plan and what you'd change. You send the request yourself.",
    arguments: [{ name: "plan", description: "The plan's name", required: true }, { name: "changes", description: "For example: 2 feet narrower, add an elevator", required: true }],
    write: (a) => `I like the Intertwine plan ${a.plan}, but I want these changes: ${a.changes}. Check whether another plan already has them, then give me the change request link with my list filled in. Don't guess at a price or whether it can be done.` },
];
export const listPrompts = () => PROMPTS.map(({ write, ...p }) => p);
export function getPrompt(name, args = {}) {
  const p = PROMPTS.find((x) => x.name === name);
  if (!p) return { error: `Unknown prompt: ${clean(name, 60)}` };
  const a = Object.fromEntries(p.arguments.map((x) => [x.name, clean(args?.[x.name])]));
  const missing = p.arguments.filter((x) => x.required && !a[x.name]).map((x) => x.name);
  if (missing.length) return { error: `Missing: ${missing.join(", ")}` };
  return { description: p.title, messages: [{ role: "user", content: { type: "text", text: p.write(a) } }] };
}
