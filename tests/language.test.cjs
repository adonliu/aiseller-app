const { test, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const locale = require("../shared/locale.mjs");
const { tr, diagnostic, setLanguage, unit } = locale;
const {
  writingIntent,
  deliveryIntent,
  interfaceCommand,
} = require("../src/intent.mjs");
const { campaignIntent, dates } = require("../src/campaign.mjs");
const { quickIntent, localQuick } = require("../src/quick.mjs");
const { contentTitle, initial, markets, prompt } = require("../src/data.js");
const now = new Date(2026, 11, 31, 17, 0);
afterEach(() => setLanguage("zh"));

test("Application strings, interpolation, numbers and diagnostics follow the UI locale", () => {
  assert.equal(tr("推广需求"), "推广需求");
  setLanguage("en");
  assert.equal(locale.dateLocale, "en-US");
  assert.equal(tr("推广需求"), "Campaign request");
  assert.equal(
    tr("请先打开 {0} 登录，然后重新检测。", "Codex"),
    "Open Codex and sign in, then scan again.",
  );
  assert.equal(unit("条", 1), "post");
  assert.equal(unit("条", 2), "posts");
  assert.equal(
    diagnostic("平台 HTTP 403 · 请检查授权与发布权限"),
    "Platform HTTP 403 · Check authorization and posting permissions.",
  );
  assert.equal(diagnostic("用户的项目"), "用户的项目");
  setLanguage("zh");
  assert.equal(locale.dateLocale, "zh-CN");
  assert.equal(unit("条", 1), "条");
});

test("Only demo titles change. Product copy and stored target market stay intact", () => {
  const data = initial();
  const original = structuredClone(data);
  const product = { name: "产品", desc: "整理会议记录。", market: markets[7] };
  const drafts = localQuick(product);
  setLanguage("en");
  assert.equal(
    contentTitle(data.items[0], data.projects[0]),
    "LumaNote on Product Hunt",
  );
  assert.equal(contentTitle(data.items[0], product), original.items[0].title);
  assert.equal(
    contentTitle({ title: "推广需求" }, data.projects[0]),
    "推广需求",
  );
  assert.deepEqual(localQuick(product), drafts);
  assert.equal(product.market, "中国 · 中文");
  const text = prompt(product, 0, 1, product.market, "测试写作");
  assert.match(text, /Market: China · Chinese/);
  assert.match(text, /Request: 测试写作/);
  assert.deepEqual(data, original);
});

test("Navigation aliases match full commands and leave user copy alone", () => {
  assert.equal(interfaceCommand("Open calendar"), "日历");
  assert.equal(
    interfaceCommand("Market research: Mac apps"),
    "市场调研 Mac apps",
  );
  assert.equal(interfaceCommand("Connect LinkedIn"), "连接 LinkedIn");
  const text = "Write an article about how to open calendar";
  assert.equal(interfaceCommand(text), text);
  assert.equal(
    writingIntent("Rewrite for LinkedIn in British English").index,
    1,
  );
  assert.equal(quickIntent("Promote my product").current, true);
  assert.equal(quickIntent("Do not promote https://example.com"), null);
  assert.equal(campaignIntent("Don't publish this launch tomorrow"), null);
  assert.equal(campaignIntent("Write a 7-day launch plan for X"), null);
});

test("English post commands recognize AM/PM, separate captions and flag ambiguous times", () => {
  const cmd = deliveryIntent(
    "Post this on X tomorrow at 9:30pm caption: LinkedIn at 8 am",
    now,
  );
  assert.equal(cmd.type, "schedule");
  assert.equal(cmd.date, "2027-01-01T21:30");
  assert.deepEqual(cmd.platforms, ["x"]);
  assert.equal(cmd.caption, "LinkedIn at 8 am");
  assert.equal(
    deliveryIntent("Publish to X tomorrow at 12am", now).date,
    "2027-01-01T00:00",
  );
  assert.equal(
    deliveryIntent("Publish to X tomorrow at 12 pm", now).date,
    "2027-01-01T12:00",
  );
  assert.equal(deliveryIntent("Don't post this to X", now).type, "draft");
  for (const time of [
    "tomorrow at 14 pm",
    "Monday at 9 am",
    "today at 9 AM PST",
    "in two hours",
    "at 9",
  ]) {
    const plan = deliveryIntent("Post to X " + time, now);
    assert.equal(plan.type, "schedule");
    assert.equal(plan.date, "");
  }
});

test("English campaigns preserve channel IDs, cadence and local calendar dates", () => {
  const plan = campaignIntent(
    "Plan a 7-day campaign for https://example.com on X and LinkedIn tomorrow at 9 AM",
    now,
  );
  assert.equal(plan.url, "https://example.com/");
  assert.deepEqual(plan.requested, ["x", "linkedin"]);
  assert.equal(plan.start, "2027-01-01T09:00");
  assert.equal(dates(plan).length, 7);
  const other = campaignIntent(
    "Promote my product for one month every 2 days at 10am",
    now,
  );
  assert.equal(other.days, 30);
  assert.equal(other.step, 2);
  assert.equal(dates(other).length, 15);
  assert.equal(
    campaignIntent("Plan a 7-day campaign at 9 AM", now).start,
    "2027-01-01T09:00",
  );
  assert.equal(
    campaignIntent("Promote this app weekly for one month", now).step,
    7,
  );
  assert.equal(
    campaignIntent("Plan a campaign tomorrow at 9 am EST", now).start,
    "",
  );
});
