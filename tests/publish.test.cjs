const { test } = require("node:test"),
  assert = require("node:assert/strict");
const fs = require("node:fs/promises"),
  os = require("node:os"),
  path = require("node:path"),
  http = require("node:http");
const { makePublisher, adapt, inspect } = require("../desktop/publish.cjs");
const { execFileSync } = require("node:child_process");
test("video checks and caption limits", () => {
  const plan = adapt(
    { identifier: "x" },
    { seconds: 200, width: 200, height: 400 },
    { caption: "你好".repeat(200) },
  );
  assert.ok(plan.warning && plan.cut);
  assert.ok(plan.content.length <= 140);
  assert.throws(() => adapt({ identifier: "unsupported" }, {}, {}));
});
test("Postiz sync, local FFmpeg, two accounts, same media, check results and duplicate protection", async (t) => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), "as-distribution-"));
  const file = path.join(temp, "clip.mp4");
  t.after(() => fs.rm(temp, { recursive: true }));
  execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=orange:size=180x320:duration=3",
    "-c:v",
    "libx264",
    file,
  ]);
  const db = {};
  let sent = 0,
    uploads = 0;
  const server = http.createServer(async (req, res) => {
    assert.equal(req.headers.authorization, "fake");
    const send = (x) => res.end(JSON.stringify(x));
    if (req.url === "/integrations")
      return send([
        { id: "one", identifier: "instagram", name: "Brand" },
        { id: "two", identifier: "youtube", name: "MyChannel" },
      ]);
    if (req.url.startsWith("/integration-settings/"))
      return send({ output: { maxLength: 30 } });
    if (req.url.startsWith("/posts?"))
      return send({
        posts: [
          { id: "post-one", state: "PUBLISHED" },
          { id: "post-two", state: "ERROR" },
        ],
      });
    const blobs = [];
    for await (const b of req) blobs.push(b);
    if (req.url === "/upload") {
      uploads++;
      assert.ok(Buffer.concat(blobs).includes("ftyp"));
      return send({ id: "abc", path: "https://example.org/abc.mp4" });
    }
    assert.equal(req.url, "/posts");
    const body = JSON.parse(Buffer.concat(blobs));
    assert.equal(body.type, "schedule");
    assert.equal(body.posts[1].settings.type, "private");
    assert.equal(body.posts[0].value[0].image[0].id, "abc");
    assert.ok(body.posts[0].value[0].content.length <= 30);
    sent++;
    send(
      body.posts.map((x) => ({
        postId: "post-" + x.integration.id,
        integration: x.integration.id,
      })),
    );
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  const publisher = makePublisher({
    pick: async () => file,
    encrypt: (x) => x,
    decrypt: (x) => x,
    read: (k) => structuredClone(db[k]),
    write: (k, v) => (db[k] = structuredClone(v)),
  });
  const invoke = (action, data) => publisher({ action, data });
  await invoke("sync", {
    base: "http://127.0.0.1:" + server.address().port,
    key: "fake",
  });
  const video = await invoke("video");
  const d = {
    type: "schedule",
    date: new Date(Date.now() + 3600000).toISOString(),
    ids: ["one", "two"],
    token: video.token,
    title: "Video",
    caption: "This is an example caption for testing purposes.",
    visibility: "private",
  };
  const plan = await invoke("preview", d);
  assert.equal(plan.rows[0].layout, "1080:1920");
  d.fingerprint = plan.fingerprint;
  const { jobs } = await invoke("publish", d);
  await assert.rejects(invoke("publish", d), /相同任务/);
  const next = await invoke("refresh", jobs[0].id);
  assert.deepEqual(
    next.jobs[0].rows.map((x) => x.state),
    ["PUBLISHED", "ERROR"],
  );
  assert.equal(sent, 1);
  assert.equal(uploads, 1);
});
