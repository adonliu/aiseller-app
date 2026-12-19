const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const { connectDirect, deliver } = require("../desktop/direct.cjs");
const { makeLocal } = require("../desktop/local.cjs");
const { adaptDirect } = require("../desktop/prepare.cjs");
const sites = require("../shared/platforms.json");
const video = { width: 1920, height: 1080, seconds: 12 };
const draft = {
  caption: "Try it now https://example.org/",
  title: "Example",
  videoUrl: "https://example.org/video.mp4",
  type: "now",
};
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "aiseller-social-"));
  const file = path.join(root, "launch.mp4");
  fs.writeFileSync(file, Buffer.alloc(100));
  const calls = [];
  const old = global.fetch;
  t.after(() => {
    global.fetch = old;
    fs.rmSync(root, { recursive: true, force: true });
  });
  global.fetch = async (url, o) => {
    const u = new URL(url);
    const key = u.hostname + u.pathname;
    const method = o.method || "GET";
    const body = typeof o.body === "string" ? JSON.parse(o.body) : o.body;
    calls.push({ key, body, h: o.headers, method, url: u });
    const json = (x) => Response.json(x);
    if (u.hostname === "api.x.com") {
      if (u.pathname.endsWith("/users/me"))
        return json({ data: { id: "11", username: "seller" } });
      if (u.pathname.endsWith("/initialize"))
        return json({ data: { id: "x01" } });
      if (u.pathname.endsWith("/append"))
        return new Response(null, { status: 204 });
      if (u.pathname.endsWith("/finalize"))
        return json({
          data: { id: "x01", processing_info: { state: "succeeded" } },
        });
      if (u.pathname.endsWith("/tweets"))
        return json({ data: { id: "xfoot" } });
    }
    if (key === "api.linkedin.com/v2/userinfo")
      return json({ sub: "u", name: "User" });
    if (key === "api.linkedin.com/rest/videos") {
      if (u.searchParams.get("action") === "initializeUpload")
        return json({
          value: {
            video: "urn:li:video:2",
            uploadToken: "init",
            uploadInstructions: [
              {
                firstByte: 0,
                lastByte: 59,
                uploadUrl: "https://www.linkedin.com/dms-uploads/1",
              },
              {
                firstByte: 60,
                lastByte: 99,
                uploadUrl: "https://www.linkedin.com/dms-uploads/2",
              },
            ],
          },
        });
      return new Response(null, { status: 202 });
    }
    if (u.hostname === "www.linkedin.com")
      return new Response(null, { headers: { etag: u.pathname.slice(-1) } });
    if (key.startsWith("api.linkedin.com/rest/videos/"))
      return json({ status: "AVAILABLE" });
    if (key === "api.linkedin.com/rest/posts")
      return new Response("", {
        status: 201,
        headers: { "x-restli-id": "urn:li:share:123" },
      });
    if (u.hostname === "graph.facebook.com") {
      if (u.pathname.endsWith("/me"))
        return json({
          id: "page",
          category: "Video",
          name: "Demo",
          instagram_business_account: { id: "ig", username: "DemoGram" },
        });
      if (u.pathname.endsWith("/video_reels"))
        return body.get("upload_phase") === "start"
          ? json({
              video_id: "reel",
              upload_url: "https://rupload.facebook.com/video-upload/reel",
            })
          : json({ success: true });
      if (u.pathname.endsWith("/media"))
        return json({
          id: "container",
          uri: "https://rupload.facebook.com/ig-api-upload/11",
        });
      if (method === "GET") return json({ status_code: "FINISHED" });
      return json({ id: "456" });
    }
    if (u.hostname === "rupload.facebook.com") return json({ success: true });
    if (u.hostname === "graph.threads.net") {
      if (u.pathname.endsWith("/me"))
        return json({ id: "t1", username: "DemoThreads" });
      if (method === "GET") return json({ status: "FINISHED" });
      return json({ id: "900" });
    }
    if (u.hostname === "bsky.social") {
      if (key.endsWith("createSession"))
        return json({
          accessJwt: "temp-jwt",
          handle: "demo.bsky.social",
          did: "did:plc:abc",
          didDoc: {
            service: [
              {
                type: "AtprotoPersonalDataServer",
                serviceEndpoint: "https://test.host.bsky.network",
              },
            ],
          },
        });
      if (key.endsWith("getServiceAuth"))
        return json({ token: "upload-grant" });
      if (key.endsWith("createRecord"))
        return json({ uri: "at://did:plc:abc/app.bsky.feed.post/123" });
    }
    if (u.hostname === "video.bsky.app")
      return json({
        jobId: "job1",
        blob: { $type: "blob", mimeType: "video/mp4" },
      });
    if (u.hostname === "open.tiktokapis.com")
      return json({
        error: { code: "ok" },
        data: {
          user: { open_id: "user1", display_name: "Tok" },
          upload_url: "https://open-upload.tiktokapis.com/video/?upload_id=1",
          publish_id: "tt1",
          status: "SEND_TO_USER_INBOX",
        },
      });
    if (u.hostname === "open-upload.tiktokapis.com")
      return new Response(null, { status: 201 });
    if (u.hostname === "dev.to")
      return method === "GET"
        ? json({ id: 1, username: "dev" })
        : json({ id: 2, url: "https://dev.to/test" });
    if (u.hostname === "oauth.reddit.com")
      return method === "GET"
        ? json({ id: "red1", name: "demo" })
        : json({
            json: {
              errors: [],
              data: { id: "thread", url: "https://reddit.com/r/demo" },
            },
          });
    throw Error("unexpected request");
  };
  return { calls, file, root };
}
const creds = (identifier) => ({
  identifier,
  token: identifier === "bluesky" ? "abcd-1234-efgh-5678" : "test-token",
  target: identifier === "bluesky" ? "demo.bsky.social" : "demo",
  username: "demo",
});
for (const id of [
  "x",
  "linkedin",
  "facebook",
  "instagram",
  "threads",
  "bluesky",
  "tiktok",
  "reddit",
  "devto",
]) {
  test(
    id + " verifies identity and submits only via its own platform",
    async (t) => {
      const { calls, file } = fixture(t);
      const a = { ...(await connectDirect(creds(id))), id: "local" };
      const row = adaptDirect(a, video, draft);
      assert(!row.warning);
      let marks = 0;
      const res = await deliver(
        a,
        row,
        row.layout ? file : null,
        "j",
        () => marks++,
      );
      assert.equal(marks, 1);
      assert.equal(
        res.state,
        { facebook: "UPLOADED", tiktok: "INBOX" }[id] || "PUBLISHED",
      );
      const last = calls.at(-1);
      if (id === "x") {
        assert.deepEqual(last.body.media.media_ids, ["x01"]);
        assert.equal(
          calls.find((c) => c.key.endsWith("/append")).body.get("media").size,
          100,
        );
      }
      if (id === "linkedin") {
        const parts = calls.filter((c) => c.method === "PUT");
        assert.deepEqual(
          parts.map((c) => c.body.size),
          [60, 40],
        );
        assert(parts.every((c) => !c.h.Authorization));
        assert.deepEqual(
          calls.find((c) => c.body?.finalizeUploadRequest).body
            .finalizeUploadRequest.uploadedPartIds,
          ["1", "2"],
        );
        assert.equal(last.body.content.media.id, "urn:li:video:2");
      }
      if (["facebook", "instagram"].includes(id))
        assert.equal(
          calls.find((c) => c.key.startsWith("rupload.")).h.file_size,
          "100",
        );
      if (id === "threads")
        assert(
          calls.some((c) => c.body?.get?.("video_url") === draft.videoUrl),
        );
      if (id === "bluesky") {
        assert.equal(last.body.record.embed.video.$type, "blob");
        assert.equal(last.body.record.facets[0].index.byteStart, 11);
        assert.equal(
          calls.find((c) => c.key.startsWith("video.bsky.app")).h.Authorization,
          "Bearer upload-grant",
        );
      }
      if (id === "tiktok") {
        const upload = calls.find((c) => c.method === "PUT");
        assert.equal(upload.h["Content-Range"], "bytes 0-99/100");
        assert(!upload.h.Authorization);
      }
      if (id === "reddit") {
        assert.equal(last.body.get("sr"), "demo");
        assert.equal(last.body.get("kind"), "self");
      }
      if (id === "devto") assert.equal(last.body.article.published, true);
      if (["both", "url"].includes(sites[id].mode)) {
        const plain = adaptDirect(a, null, { ...draft, videoUrl: "" });
        assert.equal(plain.layout, null);
        const r = await deliver(a, plain, null, "j2", () => marks++);
        assert.equal(r.state, "PUBLISHED");
        assert.equal(marks, 2);
      }
    },
  );
}
test("manual channels prepare local materials and never call remote services", async (t) => {
  const { root, calls } = fixture(t);
  const db = {};
  const q = makeLocal({
    root,
    read: (k) => structuredClone(db[k]),
    write: (k, v) => (db[k] = structuredClone(v)),
    send: () => assert.fail("unexpected send"),
  });
  const call = (action, data) => q.handle({ action, data });
  for (const identifier of ["hackernews", "producthunt", "medium"])
    await call("add", { identifier, target: "Owner" });
  const ids = (await call("view")).accounts.map((a) => a.id);
  const d = {
    ids,
    type: "now",
    format: "text",
    pid: "1",
    caption: "# Show HN: Demo\n\nThis is a demo.",
  };
  const plan = await call("preview", d);
  assert(
    plan.rows.every(
      (r) => r.layout === null && r.settings.title === "Show HN: Demo",
    ),
  );
  await assert.rejects(
    call("publish", {
      ...d,
      caption: "modified",
      fingerprint: plan.fingerprint,
    }),
    /重新预览/,
  );
  const job = (await call("publish", { ...d, fingerprint: plan.fingerprint }))
    .jobs[0];
  assert(job.rows.every((r) => r.state === "HANDOFF"));
  const after = await call("control", { op: "complete", id: job.id, index: 0 });
  assert.equal(after.jobs[0].rows[0].state, "MANUAL_DONE");
  assert.equal(calls.length, 0);
});
test("incompatible formats, private URLs and cross-account delivery fail closed", async (t) => {
  const { calls, file } = fixture(t);
  const acc = await connectDirect(creds("instagram"));
  assert.throws(() => adaptDirect(acc, null, draft), /需要视频/);
  assert(
    adaptDirect({ identifier: "threads" }, video, {
      ...draft,
      videoUrl: "https://video.test/vid?key=token",
    }).warning,
  );
  const x = await connectDirect(creds("x"));
  await assert.rejects(
    deliver(
      { ...x, remote: "mismatch" },
      adaptDirect(x, video, draft),
      file,
      "id",
      () => {},
    ),
    /授权账号/,
  );
  assert(!calls.some((c) => c.method === "POST"));
});
test("direct post commands route platform names outside of captions only", async () => {
  const { deliveryIntent, writingIntent } = await import("../src/intent.mjs");
  assert.deepEqual(
    deliveryIntent("发到 Hacker News 和 DEV.to，文案：Discuss it on X")
      .platforms,
    ["hackernews", "devto"],
  );
  assert.equal(writingIntent("写 Instagram 和 Facebook 的文案").jobs.length, 2);
});
