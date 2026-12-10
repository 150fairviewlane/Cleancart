import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRssTitles } from "../jobs/reformulationMonitor.js";

test("parses Google News RSS titles", () => {
  const xml = `<rss><channel><title>feed</title>
    <item><title><![CDATA[Brand X drops high-fructose corn syrup &amp; dyes - News]]></title><link>a</link></item>
    <item><title>Brand Y&#39;s new recipe</title></item></channel></rss>`;
  assert.deepEqual(parseRssTitles(xml), ["Brand X drops high-fructose corn syrup & dyes - News", "Brand Y's new recipe"]);
});
