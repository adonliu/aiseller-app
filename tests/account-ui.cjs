const { _electron } = require("playwright-core");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const assert = require("node:assert/strict");
const sites = require("../shared/platforms.json");
const home = fs.mkdtempSync(path.join(os.tmpdir(), "aiseller-accounts-"));
const read = (name) =>
  JSON.parse(fs.readFileSync(path.join(home, name + ".json"), "utf8"));
const errors = [];
async function withApp(work) {
  const app = await _electron.launch({
    args: ["tests/workspace-fixture.cjs"],
    env: { ...process.env, AISELLER_TEST_HOME: home },
  });
  const page = await app.firstWindow();
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(10000);
  const shot = (name) =>
    page.screenshot({
      path: home + "/aiseller-accounts-" + name + ".png",
      scale: "css",
    });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).last().click();
  const submit = async (text) => {
    const input = page.getByLabel("推广需求");
    await input.fill(text);
    await input.press("Enter");
  };
  try {
    await page.getByLabel("推广需求").waitFor();
    await app.evaluate(({ BrowserWindow, safeStorage }) => {
      BrowserWindow.getAllWindows()[0].setSize(1020, 720);
      safeStorage.isEncryptionAvailable = () => true;
      safeStorage.encryptString = (s) => Buffer.from(s);
      safeStorage.decryptString = (b) => b.toString();
      globalThis.mockPosts = [];
      globalThis.fetch = async (url, opts) => {
        if (url === "https://discord.com/api/webhooks/123/test-only")
          return Response.json({
            channel_id: "demo",
            guild_id: "team",
            name: "Saved Discord",
          });
        if (
          url === "https://discord.com/api/webhooks/123/test-only?wait=true"
        ) {
          globalThis.mockPosts.push(
            JSON.parse(opts.body.get("payload_json")).content,
          );
          return Response.json({ id: "one" });
        }
        throw Error("Unexpected remote request");
      };
    });
    await work({ app, page, click, submit, shot });
  } catch (e) {
    await shot("error");
    throw e;
  } finally {
    await app.close();
  }
}
async function checkBounds(page, context, scroll = false) {
  const failures = await page
    .locator(".modal")
    .last()
    .evaluate((modal, scroll) => {
      const failures = [];
      const box = modal.getBoundingClientRect();
      if (
        box.left < -1 ||
        box.right > window.innerWidth + 1 ||
        box.top < -1 ||
        box.bottom > window.innerHeight + 1
      )
        failures.push("outside window");
      if (modal.scrollWidth > modal.clientWidth + 1)
        failures.push("horizontal scroll");
      if (!scroll && modal.scrollHeight > modal.clientHeight + 1)
        failures.push(
          "vertical scroll " + modal.scrollHeight + "/" + modal.clientHeight,
        );
      for (const node of modal.querySelectorAll(
        "button,.mcpGrant .productLabel, .onboard-choice span",
      )) {
        if (!node.clientWidth) continue;
        if (node.scrollWidth > node.clientWidth + 1)
          failures.push("clipped " + node.textContent);
        const icon = node.querySelector("svg,.pMark");
        if (!icon) continue;
        const rect = icon.getBoundingClientRect();
        for (const child of node.childNodes) {
          if (child === icon || !child.textContent.trim()) continue;
          const r = document.createRange();
          r.selectNodeContents(child);
          for (const t of r.getClientRects())
            if (
              Math.min(t.right, rect.right) - Math.max(t.left, rect.left) >
                0.5 &&
              Math.min(t.bottom, rect.bottom) - Math.max(t.top, rect.top) > 0.5
            )
              failures.push("overlap " + node.textContent);
        }
      }
      return failures;
    }, scroll);
  assert.deepEqual(failures, [], context + ": " + failures.join(", "));
}
async function exercise() {
  await withApp(async ({ app, page, click, submit, shot }) => {
    const w = read("workspace");
    w.projects[0].name = "Example Studio";
    w.projects[0].demo = false;
    fs.writeFileSync(path.join(home, "workspace.json"), JSON.stringify(w));
    await page.reload();
    await click("连接 AI");
    await page.locator(".cli:not(:disabled)").waitFor({ timeout: 18000 });
    await checkBounds(page, "CLI");
    await shot("ai");
    await click("API Key");
    await checkBounds(page, "API Key");
    await click("MCP");
    await checkBounds(page, "MCP");
    assert.equal(
      await page
        .locator(".mcpGrant b")
        .evaluate((x) => x.clientWidth >= x.scrollWidth),
      true,
    );
    await shot("mcp");
    await click("关闭");
    await submit("渠道账号");
    const grid = page.locator(".platformGrid button");
    await grid.nth(15).waitFor();
    for (const [i, s] of Object.values(sites).entries()) {
      await grid.nth(i).click();
      await checkBounds(page, s.name);
      if (s.name === "Reddit") await shot("compact");
    }
    assert.ok(
      await page
        .getByLabel("发布方式连接")
        .evaluate((el) => el.clientWidth >= 120),
    );
    await click("批量开通渠道");
    await checkBounds(page, "onboarding");
    await page.getByLabel("注册邮箱").fill("test@example.test");
    await click("开始开通");
    await page.locator(".onboard-detail").waitFor();
    await checkBounds(page, "onboarding selection");
    await page
      .locator(".onboard-list button")
      .filter({ hasText: "Reddit" })
      .click();
    await checkBounds(page, "onboarding long form");
    await page
      .locator(".onboardFields")
      .evaluate((x) => (x.scrollTop = x.scrollHeight));
    assert.ok(
      await page
        .locator(".onboardActions")
        .evaluate(
          (x) =>
            x.getBoundingClientRect().top >=
            document.querySelector(".onboardFields").getBoundingClientRect()
              .bottom -
              1,
        ),
    );
    await shot("onboarding");
    await click("关闭");
    await submit("连接 Reddit");
    await page.locator(".platformGrid").waitFor();
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(1.25),
    );
    await page.waitForFunction(() => window.innerWidth <= 820);
    await checkBounds(page, "125% scale");
    fs.writeFileSync(
      home + "/aiseller-accounts-zoom.png",
      Buffer.from(
        await app.evaluate(async ({ BrowserWindow }) =>
          (await BrowserWindow.getAllWindows()[0].capturePage())
            .toPNG()
            .toString("base64"),
        ),
        "base64",
      ),
    );
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(1),
    );
    await grid.filter({ hasText: "Discord" }).click();
    await page
      .getByLabel("频道 Webhook URL")
      .fill("https://discord.com/api/webhooks/123/test-only");
    await click("连接 Discord");
    await page.getByText("Saved Discord · demo").waitFor();
    const id = read("direct-accounts")[0].id;
    assert.deepEqual(read("workspace").projects[0].directIds, [id]);
    assert.deepEqual(read("workspace").projects[0].localLinks, [id]);
    assert.equal(
      JSON.stringify(read("direct-accounts")).includes("test-only"),
      false,
    );
    await page.getByLabel("默认", { exact: true }).uncheck();
    await page.getByLabel("默认", { exact: true }).check();
    await click("关闭");
  });
  await withApp(async ({ app, page, click, submit, shot }) => {
    await submit("渠道账号");
    await page.getByText("Saved Discord · demo").waitFor();
    assert.equal(
      await page.getByLabel("默认", { exact: true }).isChecked(),
      true,
    );
    await checkBounds(page, "restored account");
    await shot("saved");
    await click("检查连接");
    await page.getByText(/已确认 Saved Discord/).waitFor();
    assert.deepEqual(await app.evaluate(() => globalThis.mockPosts), []);
    await click("关闭");
    await submit("发到默认账号，文案：Restart check");
    await click("确认立即发布 · 1 个账号");
    await page.locator(".receipt").filter({ hasText: "已发布" }).waitFor();
    assert.deepEqual(await app.evaluate(() => globalThis.mockPosts), [
      "Restart check",
    ]);
    await submit("添加产品");
    await page.getByLabel("产品名称").fill("Second product");
    await click("保存项目");
    await submit("渠道账号");
    await page.getByText("Saved Discord · demo").waitFor();
    assert.equal(await page.getByLabel("关联当前产品").isChecked(), false);
    await page.getByLabel("默认", { exact: true }).check();
    await click("关闭");
    await page.reload();
    await page.getByLabel("推广需求").waitFor();
    const id = read("direct-accounts")[0].id;
    for (const p of read("workspace").projects) {
      assert.deepEqual(p.localLinks, [id]);
      assert.deepEqual(p.directIds, [id]);
    }
    assert.equal(read("direct-accounts").length, 1);
  });
  assert.deepEqual(errors, []);
  console.log(
    "Account dialog, AI layout, restart, identity check, product reuse and mock publishing OK",
  );
}
exercise()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => fs.rmSync(home, { recursive: true, force: true }));
