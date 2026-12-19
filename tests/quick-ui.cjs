const { _electron } = require("playwright-core");
const assert = require("node:assert/strict");
const os = require("node:os"),
  path = require("node:path"),
  fs = require("node:fs");
async function run() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "aiseller-quick-"));
  const folder = path.join(home, "Clipnest.app");
  fs.mkdirSync(path.join(folder, "Contents/Resources/app"), {
    recursive: true,
  });
  fs.writeFileSync(
    path.join(folder, "Contents/Info.plist"),
    `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict>
  <key>CFBundleName</key><string>Clipnest</string><key>CFBundleIdentifier</key><string>dev.test.clipnest</string>
  <key>CFBundleShortVersionString</key><string>1.5</string></dict></plist>`,
  );
  const app = await _electron.launch({
    args: ["tests/workspace-fixture.cjs"],
    env: { ...process.env, AISELLER_TEST_HOME: home },
  });
  const page = await app.firstWindow();
  const errors = [];
  page.setDefaultTimeout(7000);
  page.on("pageerror", (e) => {
    console.log(e);
    errors.push(e);
  });
  const shot = (name) =>
    page.screenshot({ path: home + "/as07-" + name + ".png" });
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).last();
  const click = (name) => button(name).click();
  const input = page.getByLabel("推广需求", { exact: true });
  const submit = async (v) => {
    await input.fill(v);
    await input.press("Enter");
  };
  const read = (name) =>
    JSON.parse(fs.readFileSync(path.join(home, name + ".json"), "utf8"));
  const write = (name, d) =>
    fs.writeFileSync(path.join(home, name + ".json"), JSON.stringify(d));
  try {
    await input.waitFor();
    await shot("home");
    if (process.env.AISELLER_LIVE_CHECK) {
      const result = await page.evaluate(() =>
        window.desk("quickSite", "https://vite.dev/"),
      );
      assert.equal(result.result.product.name, "Vite");
      assert.ok(result.result.product.desc);
      console.log("Public site OK", result.result.product.name);
      await app.evaluate(({ dialog }, dir) => {
        dialog.showOpenDialog = async () => ({ filePaths: [dir] });
      }, path.resolve(process.env.AISELLER_LIVE_CHECK));
      await click("选择 Mac 应用");
      await page.locator(".quickForm").waitFor();
      assert.equal(
        await page.getByLabel("产品名", { exact: true }).inputValue(),
        "AISeller",
      );
      console.log("Mac app OK", await page.locator(".quickSource").innerText());
      await click("关闭");
    }
    await app.evaluate(({ shell, dialog, clipboard }, dir) => {
      globalThis.opened = [];
      shell.openExternal = async (link) => {
        globalThis.opened.push(link);
      };
      clipboard.writeText = (txt) => {
        globalThis.lastCopy = txt;
      };
      dialog.showOpenDialog = async () => ({ filePaths: [dir] });
      const https = process.getBuiltinModule("node:https");
      const { Readable } = process.getBuiltinModule("node:stream");
      const { EventEmitter } = process.getBuiltinModule("node:events");
      https.get = (url, opts, cb) => {
        if (url.hostname !== "orbit.example.com" || url.search)
          throw Error("Unexpected site");
        const response = Readable.from([
          Buffer.from(`<html lang="en"><title>Orbit | Video tools</title>
          <meta property="og:site_name" content="Orbit">
          <meta name="description" content="Turn a screen recording into a short product demo with captions, ready to share with your team.">
          <body><h1>Capture a product demo</h1><script>hidden_data()</script></body></html>`),
        ]);
        response.statusCode = 200;
        response.headers = { "content-type": "text/html" };
        cb(response);
        return new EventEmitter();
      };
    }, folder);
    await submit("https://orbit.example.com/?utm_source=test");
    await page.locator(".quickForm").waitFor();
    assert.equal(
      await page.getByLabel("产品名", { exact: true }).inputValue(),
      "Orbit",
    );
    await shot("website");
    await click("生成 4 版推广稿");
    await page.locator(".quickReply").waitFor();
    await shot("kit");
    const one = read("workspace"),
      pid = one.current;
    assert.equal(one.projects.length, 2);
    assert.equal(one.projects[0].url, "https://orbit.example.com/");
    assert.doesNotMatch(JSON.stringify(one), /hidden_data|utm_source|<script>/);
    assert.equal(one.items.filter((x) => x.pid === pid).length, 4);
    await click("带稿打开 X");
    const [link] = await app.evaluate(() => globalThis.opened);
    assert.equal(new URL(link).searchParams.get("text"), one.items[0].body);
    await click("LinkedIn");
    await click("复制并打开 LinkedIn");
    assert.equal(
      await app.evaluate(() => globalThis.lastCopy),
      one.items[1].body,
    );
    await click("Product Hunt");
    assert.equal(await page.locator(".phFields .quickText").count(), 4);
    await click("官网 SEO 检查");
    assert.equal(await page.locator(".audit").count(), 6);
    await click("关闭");
    await click("用 AI 改写");
    await page.locator(".aiSettings").waitFor();
    await click("关闭");
    await page.locator(".quickForm").waitFor();
    await click("关闭");
    await submit("orbit.example.com");
    await page.getByText("沿用已有产品和账号关联").waitFor();
    await click("生成 4 版推广稿");
    await page.locator(".quickForm").waitFor({ state: "hidden" });
    assert.equal(read("workspace").projects.length, 2);
    assert.equal(read("workspace").current, pid);
    await submit("推广新产品");
    await click("选择 Mac 应用或项目文件夹");
    await page.getByText("已识别 Mac 应用").waitFor();
    assert.equal(
      await page.getByLabel("产品名", { exact: true }).inputValue(),
      "Clipnest",
    );
    assert.equal(await button("生成 4 版推广稿").isDisabled(), true);
    await shot("app");
    await page
      .getByLabel("它能帮用户做什么？")
      .fill("Clipnest keeps your clipboard history on your Mac.");
    await click("生成 4 版推广稿");
    await page.locator(".scope").filter({ hasText: "Clipnest" }).waitFor();
    assert.equal(read("workspace").projects.length, 3);
    await page.reload();
    await page.locator(".quickText").first().waitFor();
    assert.doesNotMatch(
      await page.locator(".quickText").first().innerText(),
      /Orbit|\[|undefined/,
    );
    const data = read("workspace");
    const a = data.projects[0];
    a.directIds = ["one", "two"];
    a.localLinks = ["one", "two"];
    data.projects[1].localLinks = ["other"];
    a.files = [{ name: "notes.txt", text: "do-not-send-source" }];
    data.mode = "api";
    write("workspace", data);
    write("api", {
      mode: "api",
      url: "https://model.example.com",
      model: "Test",
    });
    write(
      "direct-accounts",
      ["x", "linkedin", "x"].map((identifier, i) => ({
        id: ["one", "two", "other"][i],
        identifier,
        name: ["Clipnest Team", "Clipnest Maker", "Orbit Team"][i],
        supported: true,
      })),
    );
    await app.evaluate(() => {
      globalThis.requests = [];
      globalThis.fetch = async (url, opts) => {
        if (new URL(url).hostname !== "model.example.com")
          throw Error("Unexpected outbound request");
        globalThis.requests.push(opts.body);
        const content = JSON.stringify({
          x: "Short post for X",
          linkedin: "A professional post",
          bluesky: "Question for early adopters",
          producthunt: {
            tagline: "Clipnest for Mac",
            description: "Keep your clipboard history on your Mac.",
            comment: "Hi, what would you try first?",
          },
        });
        return Response.json({ choices: [{ message: { content } }] });
      };
    });
    await page.reload();
    await submit("推广这款产品");
    await click("生成 4 版推广稿");
    await page.getByText("Short post for X", { exact: true }).waitFor();
    const requests = await app.evaluate(() => globalThis.requests);
    assert.equal(requests.length, 1);
    assert.doesNotMatch(
      requests[0],
      /Orbit|LumaNote|do-not-send-source|dev.test.clipnest/,
    );
    await click("预览分发 · 2 个账号");
    await button("确认立即发布 · 2 个账号").waitFor();
    const preview = await page.locator(".modal").last().innerText();
    assert.match(preview, /Short post for X/);
    assert.match(preview, /A professional post/);
    assert.doesNotMatch(preview, /Orbit|Question for early adopters/);
    assert.equal(fs.existsSync(path.join(home, "direct-jobs.json")), false);
    await click("关闭");
    await click("编辑");
    await page.locator(".editor").fill("Revised X post");
    await click("保存");
    await click("预览分发 · 2 个账号");
    await button("确认立即发布 · 2 个账号").waitFor();
    assert.match(
      await page.locator(".modal").last().innerText(),
      /Revised X post/,
    );
    await click("关闭");
    await submit("明早9点发到默认账号");
    await button("确认定时发布 · 2 个账号").waitFor();
    const schedule = await page.locator(".modal").last().innerText();
    assert.match(schedule, /Revised X post/);
    assert.match(schedule, /A professional post/);
    await click("关闭");
    await submit("发到 LinkedIn");
    await button("确认立即发布 · 1 个账号").waitFor();
    assert.doesNotMatch(
      await page.locator(".modal").last().innerText(),
      /Revised X post|Orbit/,
    );
    await click("关闭");
    await submit("new.example.com");
    await page.getByText("复用已连接的发布账号（选填）").click();
    const boxes = page.locator(".reuseAccounts input");
    assert.equal(await boxes.count(), 3);
    assert.equal(await page.locator(".reuseAccounts input:checked").count(), 0);
    await boxes.nth(1).check();
    await page.getByLabel("它能帮用户做什么？").fill("Demo text");
    await click("只在本机生成");
    await click("生成 4 版推广稿");
    await button("预览分发 · 1 个账号").waitFor();
    assert.deepEqual(read("workspace").projects[0].localLinks, ["two"]);
    await click("新对话");
    const cdp = await page.context().newCDPSession(page);
    const dataTransfer = { items: [], files: [folder], dragOperationsMask: 1 };
    for (const type of ["dragEnter", "dragOver", "drop"]) {
      await cdp.send("Input.dispatchDragEvent", {
        type,
        x: 560,
        y: 400,
        data: dataTransfer,
      });
    }
    await page.getByText("沿用已有产品和账号关联").waitFor();
    assert.equal(
      await page.getByLabel("产品名", { exact: true }).inputValue(),
      "Clipnest",
    );
    await click("关闭");
    assert.equal(errors.length, 0);
    console.log("Quick launch UI OK");
  } catch (e) {
    await shot("error");
    throw e;
  } finally {
    await app.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
