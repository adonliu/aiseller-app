const { test } = require("node:test");
const assert = require("node:assert/strict");
const { selectNews } = require("../desktop/news.cjs");
test("news respects version, dismissal and language fallback", () => {
  const base = { popup: true, content: { zh: { title: "公告" } } };
  const news = selectNews(
    {
      version: "0.10.0",
      items: [
        { ...base, id: "old", maxAppVersion: "0.7.0" },
        { ...base, id: "new", minAppVersion: "0.9.0" },
        { ...base, id: "now", minAppVersion: "0.8.0" },
      ],
    },
    "0.8.0",
    "en",
    ["now"],
  );
  assert.equal(news.latest, "0.10.0");
  assert.deepEqual(news.notices, [{ id: "now", popup: false, title: "公告" }]);
});
