const { test } = require("node:test"),
  assert = require("node:assert/strict");
const fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { makeLocal } = require("../desktop/local.cjs");
const {
  connectDirect,
  checkConnection,
  deliver,
} = require("../desktop/direct.cjs");
const { setTimeout: delay } = require("node:timers/promises");
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "as-local-"));
  const file = path.join(root, "clip.mp4");
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  require("node:child_process").execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=blue:size=160x90:duration=3",
    "-c:v",
    "libx264",
    file,
  ]);
  const db = {},
    sent = [];
  const env = {
    root,
    read: (k) => structuredClone(db[k]),
    write: (k, v) => (db[k] = structuredClone(v)),
    encrypt: (v) => Buffer.from(v).toString("base64"),
    decrypt: (v) => Buffer.from(v, "base64").toString(),
    pick: async () => file,
    reveal: async () => {},
    connect: async (name) => ({
      identifier: "telegram",
      name,
      remote: name,
      provider: "Telegram",
      secret: { token: "secret-token" },
    }),
    send: async (a, r, file, id, mark) => {
      assert.equal(a.secret.token, "secret-token");
      sent.push(a.name);
      mark();
      if (a.name === "B") throw Error("Dropped");
      return { state: "PUBLISHED" };
    },
  };
  return { file, db, env, sent };
}
test("direct queue persists, runs due tasks once, leaves ambiguous submissions alone, supports cancellation", async (t) => {
  const { db, env, sent } = fixture(t);
  const q = makeLocal(env),
    call = (action, data) => q.handle({ action, data });
  await call("add", "A");
  const view = await call("add", "B");
  assert(!JSON.stringify(view).includes("secret"));
  assert(!JSON.stringify(db).includes("secret-token"));
  const d = {
    type: "schedule",
    token: (await call("video")).token,
    ids: view.accounts.map((x) => x.id),
    date: new Date(Date.now() + 60000).toISOString(),
    caption: "Local test",
    pid: "1",
  };
  d.fingerprint = (await call("preview", d)).fingerprint;
  await call("publish", d);
  assert.equal(sent.length, 0);
  await assert.rejects(call("remove", d.ids[0]), /取消/);
  const job = db["direct-jobs"][0];
  job.date = new Date(0).toISOString();
  const next = makeLocal(env);
  await Promise.all([next.tick(), next.tick()]);
  await next.tick();
  assert.deepEqual(sent, ["B", "A"]);
  assert.deepEqual(
    db["direct-jobs"][0].rows.map((x) => x.state),
    ["UNKNOWN", "PUBLISHED"],
  );
  d.caption = "Second task";
  d.fingerprint = (await call("preview", d)).fingerprint;
  const second = await call("publish", d);
  await call("control", { id: second.jobs[0].id, op: "cancel" });
  assert(db["direct-jobs"][0].rows.every((x) => x.state === "CANCELLED"));
  await call("remove", d.ids[0]);
});
test("direct connectors: no intermediary, platform requests and receipts", async (t) => {
  const { file } = fixture(t);
  const mock = new Map();
  const seen = [];
  const old = global.fetch;
  t.after(() => (global.fetch = old));
  global.fetch = async (url, opts) => {
    const u = new URL(url);
    seen.push([u.host, u.pathname, opts]);
    if (u.host === "oauth2.googleapis.com")
      return Response.json({
        access_token: "access",
        refresh_token: "refresh",
      });
    if (u.pathname === "/youtube/v3/channels")
      return Response.json({
        items: [{ id: "chan", snippet: { title: "Channel" } }],
      });
    if (u.pathname === "/upload/youtube/v3/videos")
      return new Response("", {
        headers: { Location: "https://www.googleapis.com/chunk" },
      });
    if (u.pathname === "/chunk") return Response.json({ id: "video" });
    if (u.pathname.endsWith("getChat"))
      return Response.json({
        result: { type: "channel", id: -100, title: "Studio" },
      });
    if (u.pathname.endsWith("getMe"))
      return Response.json({ result: { id: 1 } });
    if (u.pathname.endsWith("getChatMember"))
      return Response.json({ result: { can_post_messages: true } });
    if (u.pathname.endsWith("sendVideo"))
      return Response.json({
        ok: true,
        result: { message_id: 1, chat: { username: "studio" } },
      });
    if (u.host === "discord.com")
      return Response.json({ channel_id: "999", guild_id: "888", id: "222" });
    if (u.pathname.endsWith("verify_credentials"))
      return Response.json({ id: "1", username: "artist" });
    if (u.pathname.endsWith("instance"))
      return Response.json({
        configuration: { statuses: { max_characters: 500 } },
      });
    if (u.pathname.endsWith("media"))
      return Response.json({ url: "https://example.org/v", id: "m" });
    if (u.pathname.endsWith("statuses"))
      return Response.json({ id: "status", url: "https://example.org/post" });
    throw Error("unexpected request");
  };
  for (const input of [
    {
      identifier: "youtube",
      client_id: "test.apps.googleusercontent.com",
      client_secret: "client",
    },
    { identifier: "telegram", token: "123:demo", target: "@studio" },
    {
      identifier: "discord",
      token: "https://discord.com/api/webhooks/123/demo",
    },
    { identifier: "mastodon", target: "https://example.org", token: "secret" },
  ]) {
    const a = await connectDirect(input, async (url) => {
      const q = new URL(url).searchParams;
      assert.equal(q.get("code_challenge_method"), "S256");
      const r = await old(
        q.get("redirect_uri") + "?state=" + q.get("state") + "&code=test",
      );
      assert(r.ok);
    });
    await checkConnection(a);
    let marks = 0;
    const receipt = await deliver(
      a,
      {
        content: "My Video",
        settings: { title: "Video", type: "private", made_with_ai: true },
      },
      file,
      "123",
      () => marks++,
    );
    assert.equal(marks, 1);
    assert.match(receipt.url, /^https:/);
  }
  assert(!seen.some(([host]) => host.includes("postiz")));
  assert.equal(
    JSON.parse(seen.find((x) => x[1] === "/upload/youtube/v3/videos")[2].body)
      .status.privacyStatus,
    "private",
  );
  assert.equal(
    seen.find((x) => x[1].endsWith("sendVideo"))[2].body.get("chat_id"),
    "-100",
  );
});
