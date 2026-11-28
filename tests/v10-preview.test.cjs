const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");

test("V10 has its own entry and preserves the shared app controls", () => {
  const html = readFileSync(join(__dirname, "../v10-preview/index.html"), "utf8");
  const header = html.match(/<header class="topbar">[\s\S]*?<\/header>/)?.[0];
  assert.match(header, /id="search"/);
  const nav = html.match(/<nav id="navigation"[\s\S]*?<\/nav>/)?.[0];
  assert.deepEqual([...nav.matchAll(/data-view="([^"]+)"/g)].map(match => match[1]),
    ["people", "topics", "recent", "more"]);
  assert.match(html, /id="follow-up-search"/);
  assert.match(html, /id="welcome-settings"/);
});
