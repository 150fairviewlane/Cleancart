import { test } from "node:test";
import assert from "node:assert/strict";
import { validateFindRequest } from "../services/pipeline.js";

test("find-another requests are cleaned and bounded", () => {
  const { value } = validateFindRequest({
    item: { key: "i3", name: "marinara sauce", search_query: "marinara sauce", kind: "weird" },
    query: "  organic marinara  ",
    excludeIds: ["123", "456", "bad id!", ...Array.from({ length: 100 }, (_, i) => String(i))],
    bans: ["hfcs", "not-a-ban"],
  });
  assert.equal(value.query, "organic marinara");
  assert.equal(value.item.kind, "packaged");
  assert.ok(!value.excludeIds.includes("bad id!"));
  assert.ok(value.excludeIds.length <= 60);
  assert.deepEqual(value.prefs.bans, ["hfcs"]);
});

test("find-another needs something to search for", () => {
  assert.ok(validateFindRequest({ item: {} }).error);
});
