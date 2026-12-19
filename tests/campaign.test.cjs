const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { makeLocal } = require("../desktop/local.cjs");
const { checkTargets } = require("../desktop/portfolio.cjs");
const { makeAnalytics } = require("../desktop/analytics.cjs");
const campaign = import("../src/campaign.mjs");
const hour = 36e5;
const next = (n) => new Date(Date.now() + (n + 1) * 24 * hour).toISOString();
const pid = "new",
  cid = "1234abcdef1234ff";
const account = {
  identifier: "x",
  name: "@demo",
  remote: "01",
  provider: "X",
  id: "x1",
  secret: JSON.stringify({ token: "old" }),
  supported: true,
};
const project = {
  id: pid,
  url: "https://orbit.example.com/?invite=private",
  name: "Orbit",
  localLinks: ["x1"],
  directIds: ["x1"],
  desc: "Record short demos.",
  files: [{ text: "do-not-send-source" }],
};
function setup() {
  const db = {
    workspace: { projects: [project, { id: "old", localLinks: ["wrong"] }] },
    "direct-accounts": [account, { ...account, id: "wrong" }],
  };
  const store = {
    read: (k) => structuredClone(db[k]),
    write: (k, v) => (db[k] = structuredClone(v)),
    encrypt: (s) => Buffer.from(s).toString("base64"),
    decrypt: (s) => s,
  };
  store.checkTargets = (...args) => checkTargets(store.read, ...args);
  const send = [];
  store.send = async (a, r, file, id, mark) => {
    mark();
    send.push(r);
    return { state: "PUBLISHED", url: "https://example.com/post/1" };
  };
  const plan = {
    cid,
    pid,
    tracking: true,
    goal: "一周获得100个注册",
    entries: Array.from({ length: 7 }, (_, i) => ({
      date: next(i),
      topic: "Topic " + i,
      rows: [{ id: "x1", key: "x", body: "Caption " + i }],
    })),
  };
  const local = makeLocal(store);
  const call = (action, data) => local.handle({ action, data });
  const schedule = async () => {
    const { digest } = await call("previewCampaign", plan);
    return call("scheduleCampaign", { ...plan, digest });
  };
  return { db, store, call, local, plan, send, schedule };
}
test("Combined commands isolate new sites, platforms, cadence and local time without capturing unrelated writing", async () => {
  const { campaignIntent, dates } = await campaign;
  const now = new Date(2026, 11, 31, 18, 22);
  const req = campaignIntent(
    "帮我推广 https://orbit.example.com/?account=private，明早 9 点发到 X 和 LinkedIn",
    now,
  );
  assert.equal(req.url, "https://orbit.example.com/");
  assert.equal(req.start, "2027-01-01T09:00");
  assert.deepEqual(req.requested, ["x", "linkedin"]);
  assert.equal(req.days, 1);
  assert.doesNotMatch(req.goal, /private/);
  assert.equal(campaignIntent("发到 X，文案：https://orbit.example.com"), null);
  assert.equal(campaignIntent("用邮箱 user@example.com 开通渠道"), null);
  assert.equal(campaignIntent("竞品推广策略分析"), null);
  assert.equal(
    campaignIntent("帮我推广这个产品，目标是一个月获得1000个真实用户").days,
    30,
  );
  assert.ok(
    campaignIntent(
      "帮我推广 https://example.com 和 https://another.com，明早发到 X",
    ).error,
  );
  assert.equal(
    dates(campaignIntent("推广 7 天，每 2 天发到 LinkedIn")).length,
    4,
  );
  assert.equal(
    campaignIntent("帮我推广 https://example.com，美东时间明早9点发到X").start,
    "",
  );
});
test("30-day copy, AI batches, per-product destinations and reporting are constrained", async () => {
  const {
    newCampaign,
    brief,
    localCampaignCopy,
    contentTasks,
    readCampaignCopy,
    campaignPrompt,
    candidateIds,
    parseMetricsTable,
  } = await campaign;
  const plan = newCampaign(project, { days: 30 });
  const keys = ["x", "linkedin", "discord"];
  const tasks = contentTasks(project, plan, keys);
  assert.equal(tasks.length, 90);
  assert.equal(new Set(brief(plan).map((t) => t.topic)).size, 30);
  const local = localCampaignCopy(project, plan, keys);
  assert.equal(Object.keys(local).length, 90);
  assert.equal(new Set(Object.values(local)).size, 90);
  assert.doesNotMatch(
    campaignPrompt(project, plan, tasks.slice(0, 8)),
    /do-not-send-source|invite=private|x1/,
  );
  assert.deepEqual(
    candidateIds(project, [account, { ...account, id: "wrong" }], ["x"]),
    ["x1"],
  );
  assert.throws(() =>
    readCampaignCopy(
      '{"d1_x":"https://unwanted.example.com/"}',
      tasks.slice(0, 1),
    ),
  );
  assert.throws(() => readCampaignCopy("{}", tasks));
  assert.deepEqual(
    readCampaignCopy('{"d1_x":"Here it is"}', tasks.slice(0, 1)),
    { d1_x: "Here it is" },
  );
  assert.throws(() =>
    parseMetricsTable("utm_campaign,utm_content,clicks\na,d1,-1"),
  );
});
test("Scheduling validates every row, current links, identity and original digest before one atomic write", async () => {
  const { call, db, plan, send } = setup();
  const { digest, batches } = await call("previewCampaign", plan);
  assert.equal(
    new URL(batches[0].rows[0].link).searchParams.get("utm_campaign"),
    "as_" + cid,
  );
  assert.equal(new Set(batches.map((b) => b.rows[0].link)).size, 7);
  assert.doesNotMatch(JSON.stringify(batches), /invite|private|secret/);
  assert.equal(db["direct-jobs"], undefined);
  plan.entries[6].rows[0].id = "wrong";
  await assert.rejects(call("scheduleCampaign", { ...plan, digest }), /未关联/);
  plan.entries[6].rows[0].id = "x1";
  plan.entries[6].rows[0].body = "tampered";
  await assert.rejects(call("scheduleCampaign", { ...plan, digest }), /预览/);
  plan.entries[6].rows[0].body = "x".repeat(300);
  const bad = await call("previewCampaign", plan);
  await assert.rejects(
    call("scheduleCampaign", { ...plan, digest: bad.digest }),
    /长度/,
  );
  assert.equal(db["direct-jobs"], undefined);
  plan.entries[6].rows[0].body = "Caption 6";
  await call("scheduleCampaign", { ...plan, digest });
  await assert.rejects(call("scheduleCampaign", { ...plan, digest }), /已安排/);
  assert.equal(db["direct-jobs"].length, 7);
  assert.equal(send.length, 0);
});
test("A restarted queue sends only due jobs, keeps paused data and never bursts missed posts", async () => {
  const { store, db, send, schedule, call, local } = setup();
  await schedule();
  db["direct-jobs"][0].date = new Date(Date.now() - 1000).toISOString();
  const restart = makeLocal(store);
  await restart.tick();
  await restart.tick();
  assert.equal(send.length, 1);
  assert.match(send[0].content, /utm_source=x/);
  db["direct-jobs"][1].date = new Date(Date.now() - 7 * hour).toISOString();
  await restart.tick();
  assert.equal(send.length, 1);
  assert.equal(db["direct-jobs"][1].rows[0].state, "PAUSED");
  assert.ok(local.active(pid));
  await assert.rejects(call("remove", "x1"), /取消/);
  await assert.rejects(
    call("manageCampaign", { cid, pid, op: "resume" }),
    /错过/,
  );
  await call("manageCampaign", { cid, pid, op: "resume", start: next(0) });
  assert.equal(db["direct-jobs"][1].rows[0].state, "WAITING");
  await call("manageCampaign", { cid, pid, op: "cancel" });
  assert.equal(db["direct-jobs"][0].rows[0].state, "PUBLISHED");
  assert.equal(db["direct-jobs"][1].rows[0].state, "CANCELLED");
  assert.equal(local.active(pid), false);
});
test("Metrics are replacements with product boundaries and useful recommendations only from sufficient evidence", async () => {
  const { summarize } = await campaign;
  const { db, call, schedule } = setup();
  await schedule();
  const rows = [{ ref: "d1-1", visits: 30, signups: 8, impressions: 300 }];
  await assert.rejects(call("metrics", { cid, pid, rows }), /已发布/);
  db["direct-jobs"][0].rows[0].state = "PUBLISHED";
  await assert.rejects(call("metrics", { cid, pid: "other", rows }));
  await call("metrics", { cid, pid, rows });
  await call("metrics", { cid, pid, rows });
  const jobs = db["direct-jobs"];
  assert.equal(summarize(jobs).total.signups, 8);
  assert.equal(summarize(jobs).winner, null);
  jobs[1].rows[0] = {
    ...jobs[1].rows[0],
    state: "PUBLISHED",
    provider: "LinkedIn",
    settings: { __type: "linkedin" },
    metrics: { visits: 20, signups: 0 },
  };
  assert.equal(summarize(jobs).winner, "x");
  jobs[1].rows[0].metrics.visits = 4;
  assert.equal(summarize(jobs).winner, null);
});
test("GA4 read-only grant, attribution, automatic refresh, error recovery and disconnect use isolated credentials", async (t) => {
  const { store, db, schedule } = setup();
  await schedule();
  const row = () => db["direct-jobs"][0].rows[0];
  row().state = "PUBLISHED";
  row().metrics = { impressions: 500, clicks: 44 };
  const oldFetch = global.fetch;
  t.after(() => (global.fetch = oldFetch));
  let syncs = 0,
    broken = false;
  global.fetch = async (url, opts) => {
    if (url === "https://oauth2.googleapis.com/token") {
      if (opts.body.get("grant_type") === "refresh_token")
        assert.equal(opts.body.get("refresh_token"), "GA-private-refresh");
      return Response.json({
        access_token: "demo",
        refresh_token: "GA-private-refresh",
      });
    }
    assert.equal(
      url,
      "https://analyticsdata.googleapis.com/v1beta/properties/125:runReport",
    );
    const q = JSON.parse(opts.body);
    assert.deepEqual(
      q.dimensions.map((d) => d.name),
      ["sessionManualCampaignName", "sessionManualAdContent"],
    );
    assert.equal(opts.headers.Authorization, "Bearer demo");
    const signup = q.metrics[0].name === "eventCount";
    if (signup) assert.match(opts.body, /sign_up/);
    syncs++;
    if (broken && signup) return new Response("", { status: 403 });
    return Response.json({
      rows: [
        {
          dimensionValues: [{ value: "as_" + cid }, { value: "d1-1" }],
          metricValues: [{ value: signup ? "5" : "37" }],
        },
      ],
    });
  };
  const service = makeAnalytics({
    ...store,
    decrypt: (v) => Buffer.from(v, "base64").toString(),
    choose: async () => ({
      client_id: "test.apps.googleusercontent.com",
      client_secret: "private-client",
    }),
    open: async (url) => {
      const q = new URL(url).searchParams;
      assert.equal(
        q.get("scope"),
        "https://www.googleapis.com/auth/analytics.readonly",
      );
      await oldFetch(
        q.get("redirect_uri") + "?code=mock&state=" + q.get("state"),
      );
    },
  });
  const status = await service.handle({
    pid,
    action: "connect",
    property: "125",
    event: "sign_up",
  });
  assert.equal(status.connected, true);
  assert.doesNotMatch(
    JSON.stringify(status),
    /secret|private-client|GA-private-refresh/,
  );
  assert.doesNotMatch(
    JSON.stringify(db.analytics),
    /private-client|GA-private-refresh/,
  );
  assert.deepEqual(row().metrics, {
    impressions: 500,
    clicks: 44,
    visits: 37,
    signups: 5,
  });
  await service.tick();
  assert.equal(syncs, 2);
  db.analytics[pid].attempt = 1;
  await service.tick();
  assert.equal(syncs, 4);
  broken = true;
  await assert.rejects(service.handle({ pid, action: "sync" }), /查看权限/);
  assert.equal(row().metrics.signups, 5);
  await service.handle({ pid, action: "remove" });
  assert.equal(db.analytics[pid], undefined);
});
