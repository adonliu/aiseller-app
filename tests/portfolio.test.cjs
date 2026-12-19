const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { makeMedia, checkTargets, agenda } = require("../desktop/portfolio.cjs");
const intents = import("../src/intent.mjs");
test("batch work keeps scopes distinct even with overlapping names", async () => {
  const { requestedProducts, scopedRequest } = await intents;
  const list = [
    { id: "demo", name: "Example", demo: true },
    { id: "a", name: "Orbit" },
    { id: "b", name: "Orbit+" },
  ];
  assert.deepEqual(
    requestedProducts("所有产品制定推广计划", list, []),
    list.slice(1),
  );
  assert.deepEqual(requestedProducts("@orbit+ 写一条推文", list, []), [
    list[2],
  ]);
  assert.equal(
    scopedRequest("@ORBIT @Orbit+ 写推文", list, list[1]),
    "当前产品  写推文",
  );
  assert.deepEqual(
    requestedProducts("发到默认账号，文案：Contact @Orbit+", list, [list[1]]),
    [list[1]],
  );
});
test("chat revisions retain prior channels and pick a new market", async () => {
  const { writingIntent } = await intents;
  const first = writingIntent("同时写 X 和 LinkedIn 的帖子");
  const next = writingIntent("再短一点，改成日语", first.jobs);
  assert.deepEqual(next.jobs, [
    { ch: 1, t: 0 },
    { ch: 3, t: 0 },
  ]);
  assert.equal(next.follow, true);
  assert.equal(next.index, 2);
  assert.equal(writingIntent("怎么接触更多用户？").jobs[0].t, 5);
});
test("local schedule, draft and export parse separately from the caption", async () => {
  const { deliveryIntent } = await intents;
  const now = new Date(2026, 11, 31, 18);
  const scheduled = deliveryIntent(
    "明早九点半发到默认账号，文案：Post X tomorrow.",
    now,
  );
  assert.deepEqual(scheduled, {
    route: "direct",
    type: "schedule",
    date: "2027-01-01T09:30",
    platforms: [],
    caption: "Post X tomorrow.",
  });
  assert.equal(deliveryIntent("2027-02-30 13:00 发布到 Discord", now).date, "");
  assert.equal(deliveryIntent("今晚 29:68 发布到 Discord", now).date, "");
  assert.equal(deliveryIntent("明天发到 Discord", now).type, "schedule");
  assert.equal(deliveryIntent("下周三发布到 Telegram", now).date, "");
  assert.deepEqual(
    deliveryIntent("导出 LinkedIn 和 Instagram，文案：A").platforms,
    ["instagram", "linkedin"],
  );
  assert.equal(deliveryIntent("只存草稿，暂时不要发布").type, "draft");
});
test("video handles are product and route specific, stale handles fail closed", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "aiseller-test-media-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, "selected.mp4");
  fs.writeFileSync(file, "begin");
  const db = {};
  const media = makeMedia({
    read: (k) => db[k],
    write: (k, v) => (db[k] = v),
    pick: () => file,
    inspect: (f) => {
      const { mtimeMs, size } = fs.statSync(f);
      return { file: f, size, mtimeMs };
    },
  });
  const v = await media.select("p", "direct");
  assert.equal(v.file, undefined);
  assert.throws(() => media.resolve({ ...v, pid: "q" }, "direct"));
  assert.throws(() => media.resolve({ ...v, pid: "p" }, "distribution"));
  const remote = media.reuse("p", v.token);
  assert.notEqual(remote.token, v.token);
  assert.equal(
    media.resolve({ ...remote, pid: "p" }, "distribution").file,
    file,
  );
  const other = await media.select("p", "direct");
  media.clear("p", "direct", v.token);
  assert.equal(media.restore("p", "direct").token, other.token);
  fs.appendFileSync(file, "update");
  assert.throws(() => media.restore("p", "direct"), /修改/);
});
test("account allowlist applies by product and service endpoint", () => {
  const db = {
    workspace: {
      projects: [
        {
          id: "a",
          name: "first",
          localLinks: ["one"],
          directIds: ["two"],
          remoteLinks: ["two"],
          remoteBase: "https://original.test",
        },
        { id: "b", name: "second", directIds: ["two"] },
      ],
    },
    postiz: { base: "https://other.test" },
  };
  const read = (k) => db[k];
  checkTargets(read, "direct", "a", ["one"]);
  assert.throws(() => checkTargets(read, "direct", "a", ["two"]));
  assert.throws(() => checkTargets(read, "direct", "b", ["one"]));
  assert.throws(() => checkTargets(read, "direct", "a", []));
  assert.throws(() => checkTargets(read, "distribution", "a", ["two"]));
  db.postiz.base = "https://original.test";
  checkTargets(read, "distribution", "a", ["two"]);
});
test("calendar skips cancelled rows but receipts show their latest state", () => {
  const db = {
    "direct-jobs": [
      {
        pid: "a",
        id: "1",
        rows: [{ state: "CANCELLED" }, { state: "WAITING" }],
      },
    ],
  };
  assert.deepEqual(
    agenda((k) => db[k]).map((x) => x.state),
    ["WAITING"],
  );
  assert.deepEqual(
    agenda((k) => db[k], true).map((x) => x.state),
    ["CANCELLED", "WAITING"],
  );
});
