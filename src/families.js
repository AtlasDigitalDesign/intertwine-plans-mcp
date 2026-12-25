// Plans that are versions of one design (1.7.0). Every pair shares a name in the store's own catalog; nothing
// here is inferred from drawings. get_plan lists the others under `otherVersions` with what differs on the listing.
// A new version of a design has to be added by hand; an unknown handle is ignored.
export const FAMILIES = [
  ["winthrop-garage-adu-plan-1-bedroom", "576-sq-ft-winthrop-studio-garage-adu", "winthrop30-garage-adu", "winthrop35-garage-adu", "winthrop35-garage-enclosed"],
  ["650-sq-ft-wilbury-garage-adu", "672-sq-ft-wilbury-24x28-garage-adu"],
  ["haddies-hideaway", "haddies-hideaway-2700r", "haddies-hideaway-2700rflg", "haddies-hideaway-3000", "haddies-hideaway-asmu", "haddies-hideaway-all-suites"],
  ["little-oak", "little-oak-enclosed"],
  ["magnolia-cottage", "magnolia-cottage-ii"],
  ["1430-sq-ft-magnolia-beach-hut", "1547-sq-ft-magnolia-beach-hut-ii"],
  ["2532-sq-ft-the-macy", "2532-sq-ft-the-macy-2", "the-macy-iii"],
  ["the-quinn", "the-quinn-crawlspace", "2409-sq-ft-the-quinn-pilings"],
  ["the-upland-1", "the-upland-2"],
  ["the-wave", "1596-sq-ft-the-wave-2"],
  ["sandy-dune", "sandy-dune-n"],
];

// Plans whose garage doors are on the side only (1.8.8). A plan like that can fit a lot and still leave no way in, so
// plans_for_lot says how much room the lot leaves beside the house. The rule is the one the plan page uses: the garage line
// reads "Side Entry", and not "or Side Entry" or "Optional Side Entry". Tilbury Lane and The Quinn say it in their text and not
// on a garage line, so those two phrases are read too. The list was read from the plan pages on Dec 25, 2026 and is used only
// when a plan's page text cannot be read.
export const sideEntryOnly = (html) => { const t = String(html ?? ""); return (t.includes("Side Entry") || t.includes("side-entry, drive-under garage") || t.includes("garage on the side")) && !t.includes("or Side Entry") && !t.includes("Optional Side Entry"); };
export const SIDE_GARAGE = new Set([
  "baileys-bay", "3699-blue-isle", "casa-azul", "2299-sq-ft-ellies-hideaway", "haddies-hideaway", "haddies-hideaway-2700r", "haddies-hideaway-3000",
  "2805-sq-ft-islabella", "little-torch", "oak-leaf", "sandy-dune", "the-chestnut", "the-curtis", "the-cypress", "1784-sq-ft-the-ellie", "the-heron",
  "the-lowell", "3492-sq-ft-the-molly", "palm-house", "the-wren", "the-upland-1", "1585-sq-ft-tilbury-lane", "the-quinn",
]);
