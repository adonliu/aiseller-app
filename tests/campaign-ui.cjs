const { _electron } = require("playwright-core");
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  assert = require("node:assert/strict");
async function run() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "aiseller-campaign-"));
  const read = (n) =>
    JSON.parse(fs.readFileSync(path.join(home, n + ".json"), "utf8"));
  const write = (n, data) =>
    fs.writeFileSync(path.join(home, n + ".json"), JSON.stringify(data));
  const app = await _electron.launch({
    args: ["tests/workspace-fixture.cjs"],
    env: { ...process.env, AISELLER_TEST_HOME: home },
  });
  const page = await app.firstWindow();
  page.setDefaultTimeout(4500);
  const input = page.getByLabel("推广需求", { exact: true });
  const submit = async (s) => {
    await input.fill(s);
    await input.press("Enter");
  };
  const button = (s) =>
    page.getByRole("button", { name: s, exact: true }).last();
  const click = (s) => button(s).click();
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.log(e.message);
  });
  const shot = async (name) =>
    page.screenshot({ path: home + "/as08-" + name + ".png", scale: "css" });
  try {
    await input.waitFor();
    const s = read("workspace");
    const old = s.projects[0];
    old.name = "CurrentDesk";
    old.demo = false;
    old.directIds = ["account-x"];
    old.localLinks = ["account-x"];
    write("workspace", s);
    const entries = ["x", "linkedin"].map((k) => ({
      identifier: k,
      id: "account-" + k,
      remote: "demo",
      name: k === "x" ? "@OrbitStudio" : "Orbit Team",
      supported: true,
      provider: k === "x" ? "X" : "LinkedIn",
      secret: Buffer.from(JSON.stringify({ token: "test-only" })).toString(
        "base64",
      ),
    }));
    write("direct-accounts", entries);
    await app.evaluate(({ BrowserWindow, safeStorage }) => {
      BrowserWindow.getAllWindows()[0].setSize(1020, 720);
      safeStorage.decryptString = (b) => b.toString();
      globalThis.requests = [];
      globalThis.fetch = async (url, opts) => {
        if (url === "http://localhost:3000/api/desktop/news")
          return Response.json({ items: [], version: null });
        globalThis.requests.push(url);
        if (url.startsWith("https://api.x.com/2/tweets?ids=345"))
          return Response.json({
            data: [
              {
                id: "345",
                author_id: "demo",
                public_metrics: { impression_count: 2150 },
                non_public_metrics: { url_link_clicks: 185 },
              },
            ],
          });
        if (url.startsWith("https://api.github.com/search/repositories?"))
          return Response.json({
            items: [
              {
                full_name: "demo/editor",
                description: "A quick way to edit subtitles",
                stargazers_count: 124,
              },
            ],
          });
        if (url.startsWith("https://hn.algolia.com/api/v1/search?"))
          return Response.json({
            hits: [
              {
                objectID: "123",
                title: "How do you caption a demo?",
                num_comments: 55,
                created_at: "2026-01-01",
              },
            ],
          });
        if (url === "https://api.x.com/2/users/me")
          return Response.json({
            data: { id: "demo", username: "OrbitStudio" },
          });
        if (url === "https://api.linkedin.com/v2/userinfo")
          return Response.json({ sub: "demo", name: "Orbit Team" });
        throw Error("Unexpected request");
      };
      const https = process.getBuiltinModule("node:https"),
        { Readable } = process.getBuiltinModule("node:stream"),
        { EventEmitter } = process.getBuiltinModule("node:events");
      https.get = (url, opts, cb) => {
        if (url.hostname !== "orbit.example.com")
          throw Error("Unexpected site");
        const res = Readable.from([
          Buffer.from(
            '<html lang="en"><title>Orbit</title><meta name="description" content="Turn a screen recording into a captioned product demo."><body><h1>Orbit</h1></body></html>',
          ),
        ]);
        res.statusCode = 200;
        res.headers = { "content-type": "text/html" };
        cb(res);
        return new EventEmitter();
      };
    });
    await page.reload();
    await submit(
      "帮我推广 https://orbit.example.com，明早 9 点发到 X 和 LinkedIn",
    );
    await button("继续核对排期").waitFor();
    assert.equal(
      await page.getByLabel("产品名", { exact: true }).inputValue(),
      "Orbit",
    );
    await shot("website");
    await click("继续核对排期");
    await button("连接 X").waitFor();
    await shot("missing");
    assert.equal(await page.locator(".missionAccount").count(), 0);
    assert.match(await page.getByLabel("首发时间").inputValue(), /T09:00$/);
    for (const name of ["X", "LinkedIn"]) {
      await click("连接 " + name);
      await button("使用此账号").waitFor();
      if (name === "X") await shot("reuse");
      await click("使用此账号");
    }
    await page.locator(".missionAccount").nth(1).waitFor();
    assert.equal(
      await page.locator(".missionAccount input:checked").count(),
      2,
    );
    await click("准备 2 份文案");
    await button("确认排期 · 2 条").waitFor();
    assert.equal(fs.existsSync(path.join(home, "direct-jobs.json")), false);
    await shot("single");
    await click("调整计划");
    await page.getByLabel("持续时间").selectOption("7");
    await page
      .getByLabel("推广目标")
      .fill("面向海外独立开发者，获得 100 个注册");
    await shot("plan");
    await click("准备 14 份文案");
    await button("确认排期 · 14 条").waitFor();
    await shot("preview");
    await page
      .getByLabel("X 第 1 次文案")
      .fill("Orbit adds captions to screen recordings. What would you demo?");
    await click("重新核对排期");
    await button("确认排期 · 14 条").waitFor();
    await click("保存草稿");
    await page.reload();
    await submit("继续推广");
    await click("核对文案");
    await click("确认排期 · 14 条");
    await page.locator(".receipt").last().waitFor();
    const db = read("workspace"),
      id = db.current,
      list = read("direct-jobs");
    assert.notEqual(id, old.id);
    assert.equal(list.length, 7);
    assert.equal(
      list[0].rows[0].content.startsWith("Orbit adds captions"),
      true,
    );
    assert.ok(
      list.every(
        (j) =>
          j.pid === id &&
          j.rows.length === 2 &&
          j.rows.every(
            (r) => r.state === "WAITING" && r.link.includes("utm_campaign=as_"),
          ),
      ),
    );
    assert.deepEqual(await app.evaluate(() => globalThis.requests), [
      "https://api.x.com/2/users/me",
      "https://api.linkedin.com/v2/userinfo",
    ]);
    await page.locator(".receipt").last().click();
    await click("暂停整轮");
    await button("继续排期").waitFor();
    assert.ok(
      read("direct-jobs").every((j) =>
        j.rows.every((r) => r.state === "PAUSED"),
      ),
    );
    await page.reload();
    await submit("推广效果");
    await click("继续排期");
    await button("暂停整轮").waitFor();
    await click("关闭");
    const simulated = read("direct-jobs");
    for (const row of simulated[0].rows) row.state = "PUBLISHED";
    simulated[0].rows[0].postId = "345";
    write("direct-jobs", simulated);
    await submit("推广效果");
    await click("批量导入");
    const cid = list[0].campaign.id;
    await page
      .getByLabel("粘贴统计表格")
      .fill(
        "utm_campaign,utm_content,impressions,clicks,visits,signups\nas_" +
          cid +
          ",d1-1,1600,130,100,12\nas_" +
          cid +
          ",d1-2,2100,100,80,4",
      );
    await click("导入统计");
    await button("按效果调整下一轮").waitFor();
    await shot("growth");
    assert.match(await page.locator(".insight").innerText(), /X 每百次访问/);
    await click("读取 X 数据");
    await page.locator(".growthNumbers").getByText("4,250").waitFor();
    assert.equal(read("direct-jobs")[0].rows[0].metrics.visits, 100);
    await click("按效果调整下一轮");
    await page.locator(".missionAccount input:checked").first().waitFor();
    assert.equal(
      await page.locator(".missionAccount input:checked").count(),
      1,
    );
    await click("关闭");
    await submit("推广效果");
    await click("取消待发");
    await click("确认取消待发");
    await button("取消待发").waitFor({ state: "hidden" });
    assert.equal(
      read("direct-jobs")
        .flatMap((j) => j.rows)
        .filter((r) => r.state === "CANCELLED").length,
      12,
    );
    await click("关闭");
    await submit("帮我把这款产品推广到海外，目标是一个月获得1000个真实用户");
    await page.locator(".mission").waitFor();
    assert.equal(await page.getByLabel("持续时间").inputValue(), "30");
    await click("准备 30 份文案");
    await button("确认排期 · 30 条").waitFor();
    assert.equal(await page.locator(".missionDays button").count(), 30);
    await click("关闭");
    await submit("市场调研：video captions");
    await click("搜索");
    await page.getByText("demo/editor").waitFor();
    await shot("research");
    await click("用于本轮推广");
    await page.locator(".mission").waitFor();
    assert.match(
      await page.getByLabel("推广目标").inputValue(),
      /video captions/,
    );
    await click("关闭");
    const state = read("workspace");
    state.projects[0].files = [{ name: "source", text: "do-not-send-source" }];
    state.mode = "api";
    write("workspace", state);
    write("api", {
      mode: "api",
      url: "https://model.example.com",
      model: "Demo",
    });
    await app.evaluate(() => {
      const upstream = globalThis.fetch;
      globalThis.prompts = [];
      globalThis.fetch = async (url, opts) => {
        if (new URL(url).hostname !== "model.example.com")
          return upstream(url, opts);
        const prompt = JSON.parse(opts.body).messages[0].content;
        globalThis.prompts.push(prompt);
        const tasks = JSON.parse(prompt.split("\n").at(-1)).topics;
        const content = JSON.stringify(
          Object.fromEntries(
            tasks.map((t) => [t.id, "Orbit product demo · " + t.id]),
          ),
        );
        return Response.json({ choices: [{ message: { content } }] });
      };
    });
    await page.reload();
    await submit("推广这款产品，连续 7 天每天发到 X 和 LinkedIn");
    await click("准备 14 份文案");
    await button("确认排期 · 14 条").waitFor();
    const prompts = await app.evaluate(() => globalThis.prompts);
    assert.equal(prompts.length, 2);
    for (const prompt of prompts) {
      assert.match(prompt, /Orbit/);
      assert.doesNotMatch(
        prompt,
        /do-not-send-source|CurrentDesk|OrbitStudio|account-x|test-only/,
      );
    }
    assert.equal(read("direct-jobs").length, 7);
    await click("关闭");
    await submit("制作推广素材");
    await page.locator(".assetCanvas").waitFor();
    await click("2 演示");
    await shot("creative");
    await app.evaluate(({ dialog }, folder) => {
      dialog.showSaveDialog = async () => ({
        filePath: folder + "/image.png",
        canceled: false,
      });
    }, home);
    await click("保存当前海报");
    await page.getByText("已保存推广素材").waitFor();
    assert.equal(
      fs.readFileSync(path.join(home, "image.png")).readUInt32BE(16),
      1080,
    );
    if (
      ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"].some((d) =>
        fs.existsSync(d + "/ffmpeg"),
      )
    ) {
      await click("制作并带入分发");
      await page
        .locator(".publish")
        .waitFor({ state: "attached", timeout: 18000 });
      await page
        .getByText(/Turn a screen recording/)
        .last()
        .waitFor();
      const out = read("selected-media")["direct:" + id];
      assert.equal(out.width, 1080);
      assert.equal(out.height, 1920);
      assert.equal(out.seconds, 12);
      await shot("asset-distribution");
      await click("关闭");
    }
    assert.deepEqual(errors, []);
    console.log(
      "Product-safe URL, account reuse, one-shot and 7/30 days, restart, pause/resume, reporting and optimization OK",
    );
  } catch (e) {
    console.log((await page.locator("body").innerText()).slice(-750));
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
