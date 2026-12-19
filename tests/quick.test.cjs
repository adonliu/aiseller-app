const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const {
  website,
  allowedAddress,
  extractSite,
  readSite,
  readLocal,
} = require("../desktop/quick-source.cjs");
const quick = import("../src/quick.mjs");
const product = {
  id: "Orbit",
  name: "Orbit",
  desc: "Capture a short demo with subtitles.",
  url: "https://orbit.example.com/",
  market: "日本 · 日语",
  files: [{ name: "code.txt", text: "private notes" }],
};
test("only URL and product promotion requests start quick launch", async () => {
  const { quickIntent } = await quick;
  assert.equal(
    quickIntent("https://example.com/path").url,
    "https://example.com/path",
  );
  assert.equal(quickIntent("帮我推广 ai.example.com").url, "ai.example.com");
  assert.equal(
    quickIntent("帮我推广 https://example.com，面向日本学生").goal,
    "面向日本学生",
  );
  assert.equal(quickIntent("推广这款产品").current, true);
  for (const s of [
    "帮我写一条关于 https://example.com 的推文",
    "发到 X，文案：https://example.com",
    "帮我用邮箱 launch@example.com 注册所有渠道",
    "https://a.com 和 https://b.com",
    "导出视频",
    "告诉我如何推广 https://example.com",
    "https://example.com 是竞品",
  ])
    assert.equal(quickIntent(s), null, s);
});
test("site previews omit credentials, queries and scripts, and cap redirects", async () => {
  assert.equal(website("orbit.example.com/?ref=abc#s").href, product.url);
  for (const s of [
    "https://login:pass@example.com/",
    "file:///etc/hosts",
    "http://localhost/",
    "https://127.1",
    "https://0x7F000001",
    "http://example.local",
    "https://site.com:5422",
    "https://[::1]/",
  ])
    assert.throws(() => website(s));
  for (const a of [
    "127.0.0.1",
    "10.12.0.1",
    "169.254.169.254",
    "192.168.3.2",
    "::1",
    "fd00::2",
    "::ffff:127.0.0.1",
    "::1234",
    "198.18.1.5",
  ])
    assert.equal(
      allowedAddress(a, () => ({})),
      false,
      a,
    );
  assert.equal(
    allowedAddress("198.18.1.5", () => ({
      utun3: [{ address: "198.18.0.1" }],
    })),
    true,
  );
  assert.equal(
    allowedAddress("198.18.0.1", () => ({
      utun3: [{ address: "198.18.0.1" }],
    })),
    false,
  );
  assert.equal(allowedAddress("8.8.8.8"), true);
  assert.equal(allowedAddress("2606:4700:4700::1111"), true);
  const html =
    '<html lang="en"><title>Video demos for teams | Orbit</title><meta content="Make &amp; share demos" name="Description"><link rel="canonical" href="https://orbit.example.com/?user=test"><h1>Make <em>videos</em> &lt;script&gt;</h1><script>runSideEffect()</script><div>tracking-id</div>';
  const site = extractSite(html, website(product.url));
  assert.equal(site.name, "Orbit");
  assert.equal(site.desc, "Make & share demos");
  assert.match(site.seo, /Make videos &lt;script/);
  assert.doesNotMatch(site.seo, /runSideEffect|tracking-id|<script>|user=test/);
  let calls = 0;
  const blocked = await readSite(product.url, async () => {
    calls++;
    return { redirect: "https://192.168.1.1/" };
  });
  assert.equal(calls, 1);
  assert.ok(blocked.warning);
  assert.equal(blocked.product.url, product.url);
  const loop = await readSite(product.url, async () => {
    calls++;
    return { redirect: product.url };
  });
  assert.equal(calls, 6);
  assert.ok(loop.warning);
});
test(
  "Mac app preview reads metadata only, never follows a linked plist or runs an app",
  { skip: process.platform !== "darwin" },
  async (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "as-app-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const bundle = path.join(root, "Orbit.app"),
      dir = path.join(bundle, "Contents"),
      pkg = path.join(dir, "Resources", "app");
    fs.mkdirSync(pkg, { recursive: true });
    fs.writeFileSync(
      path.join(pkg, "package.json"),
      JSON.stringify({
        homepage: product.url,
        description: product.desc,
        privateSetting: "internal",
      }),
    );
    const plist = path.join(dir, "Info.plist");
    fs.writeFileSync(
      plist,
      JSON.stringify({
        CFBundleName: "Orbit",
        CFBundleIdentifier: "test.orbit",
        CFBundleShortVersionString: "1.0",
        CFBundleExecutable: "skipMe",
      }),
    );
    const { product: p } = await readLocal(bundle);
    assert.equal(p.name, "Orbit");
    assert.equal(p.desc, product.desc);
    assert.equal(p.url, product.url);
    assert.equal(p.bundleID, "test.orbit");
    assert.doesNotMatch(JSON.stringify(p), /internal|skipMe|Contents/);
    const outside = path.join(root, "copy.plist");
    fs.renameSync(plist, outside);
    fs.symlinkSync(outside, plist);
    await assert.rejects(readLocal(bundle), /无法识别/);
  },
);
test("the same website or app reuses the right project, never a same-name alternative", async () => {
  const { findProduct } = await quick;
  const list = [
    { ...product, demo: true },
    {
      ...product,
      url: "https://example.com",
      id: "second",
      bundleID: "org.test",
    },
    { ...product, url: "orbit.example.com" },
  ];
  assert.equal(findProduct(list, product).id, "Orbit");
  assert.equal(findProduct(list, { bundleID: "org.test" }).id, "second");
  assert.equal(findProduct(list, { name: "Orbit" }), undefined);
  assert.equal(
    findProduct(list, { ...product, bundleID: "org.test" }),
    undefined,
  );
});
test("initial posts use the reviewed product and preserve the complete website link", async () => {
  const { standard, quickBodies, weight, webComposer } = await quick;
  const posts = quickBodies(
    { ...product, desc: "Screen recording made easy. ".repeat(30) },
    standard,
  );
  assert.equal(new Set(posts.map((p) => p.body)).size, 4);
  for (const p of posts) {
    assert.ok(p.body.endsWith(product.url));
    assert.doesNotMatch(p.body, /LumaNote|undefined|\[.*?\]/);
  }
  assert.ok(weight(posts[0].body, "x") <= 280);
  assert.match(posts[3].body, /## Tagline.*## Description.*## Maker comment/s);
  for (const i of [0, 2])
    assert.equal(
      new URL(webComposer(posts[i])).searchParams.get("text"),
      posts[i].body,
    );
  assert.equal(webComposer(posts[1]), null);
  const offline = quickBodies(
    { ...product, url: "", desc: "在本机剪辑录屏。" },
    standard,
  );
  assert.doesNotMatch(offline[0].body, /https|\[|What would/);
});
test("one generation prompt excludes source files, and rejects missing versions and injected URLs", async () => {
  const { quickPrompt, parseQuickResponse, standard } = await quick;
  const prompt = quickPrompt(product, standard, "for students");
  assert.match(prompt, /日本 · 日语/);
  assert.doesNotMatch(prompt, /private notes|code.txt|orbit.example.com/);
  const data = {
    x: "Quick",
    linkedin: "Workflow",
    bluesky: "Feedback",
    producthunt: { tagline: "A", description: "B", comment: "C" },
  };
  assert.deepEqual(
    parseQuickResponse("```json\n" + JSON.stringify(data) + "\n```", standard),
    data,
  );
  for (const x of [null, "", "https://other.example.com", "[enter product]"])
    assert.throws(() =>
      parseQuickResponse(JSON.stringify({ ...data, x }), standard),
    );
});
test("quick delivery matches only configured destinations to the right versions and supports schedules", async () => {
  const { quickSeed } = await quick;
  const accounts = ["x", "linkedin", "x", "youtube", "producthunt"].map(
    (identifier, i) => ({ identifier, id: "a" + i, supported: true }),
  );
  const p = {
    ...product,
    localLinks: ["a0", "a1", "a3", "a4"],
    directIds: ["a1", "a3"],
  };
  const versions = [
    { pid: p.id, platform: "x", body: "social" },
    { pid: "other", platform: "linkedin", body: "unrelated" },
    { pid: p.id, platform: "linkedin", body: "long" },
  ];
  assert.deepEqual(quickSeed(p, accounts, versions).values.variants, {
    a1: "long",
  });
  const seed = quickSeed(p, accounts, versions, {
    type: "schedule",
    date: "2030-12-01T14:00",
    platforms: ["x", "linkedin"],
  });
  assert.deepEqual(seed.values.variants, { a0: "social", a1: "long" });
  assert.equal(seed.values.type, "schedule");
  assert.equal(seed.values.date, "2030-12-01T14:00");
  assert.equal(
    quickSeed(p, accounts, versions, { platforms: ["x", "discord"] }),
    null,
  );
  assert.equal(quickSeed(p, accounts, versions.slice(0, 2)), null);
});
