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
    ["people", "topics", "more"]);
  const listTabs = html.match(/<div id="people-tabs"[\s\S]*?<\/div>/)?.[0];
  assert.deepEqual([...listTabs.matchAll(/data-view="([^"]+)"/g)].map(match => match[1]), ["people", "recent"]);
  assert.match(html, /id="follow-up-search"/);
  assert.match(html, /id="welcome-settings"/);
});

test("every hobby and tag icon has a file in the V10 set", async () => {
  const { interestIcons } = await import("../v9-preview/interest-icons.js");
  const { tagChoices, tagIconForTag } = await import("../v9-preview/tag-library.js");
  const ids = [...interestIcons, ...tagChoices().map(item => tagIconForTag(item.label)).filter(Boolean)].map(icon => icon.id);
  assert.ok(new Set(ids).size > 70);
  for (const id of new Set(ids)) assert.match(readFileSync(join(__dirname, `../v10-preview/icons/${id}.svg`), "utf8"), /^<svg /, id);
});
