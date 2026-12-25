// Runs every test: test.mjs at the repo root (tools, live prices, the FAQ parser, the server card and the storefront
// search), then the 1.7.0, 1.8.0 and 1.8.3/1.8.4 town tests, then the 40 buyer questions.
await import("../test.mjs");
await import("./plan-finder-1.7.test.mjs");
await import("./plan-finder-1.8.test.mjs");
await import("./plan-finder-1.8.3.test.mjs");
await import("./buyer-questions.test.mjs");
