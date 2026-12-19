const { _electron } = require("playwright-core"),
  fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  assert = require("node:assert/strict");
const home = fs.mkdtempSync(path.join(os.tmpdir(), "aiseller-chat-"));
async function test() {
  const app = await _electron.launch({
    args: ["tests/workspace-fixture.cjs"],
    env: { ...process.env, AISELLER_TEST_HOME: home },
  });
  const page = await app.firstWindow();
  const shot = async (name) =>
    page.screenshot({ path: home + "/aiseller-" + name + ".png" });
  const errors = [];
  page.on("pageerror", (e) => {
    console.error(e);
    errors.push(e);
  });
  page.setDefaultTimeout(6500);
  const click = (t) => page.getByText(t, { exact: true }).last().click();
  const input = page.getByLabel("推广需求", { exact: true });
  const submit = async (text) => {
    await input.fill(text);
    await input.press("Enter");
  };
  const close = () =>
    page.getByRole("button", { name: "关闭", exact: true }).last().click();
  try {
    await input.waitFor();
    await shot("home");
    await page.locator(".scope").click();
    await click("添加产品");
    await page.getByLabel("产品名称").fill("Orbit");
    await page
      .getByLabel("产品简介与已上线功能")
      .fill("Orbit records short screen demos.");
    await page.getByLabel("默认市场").selectOption("日本 · 日语");
    await click("保存项目");
    await input.fill("未完成的推广需求");
    await page.locator(".scope").click();
    await page
      .locator(".pickrow")
      .filter({ hasText: "LumaNote" })
      .locator("button")
      .first()
      .click();
    assert.equal(await input.inputValue(), "");
    await page.locator(".scope").click();
    await page
      .locator(".pickrow")
      .filter({ hasText: "Orbit" })
      .locator("button")
      .first()
      .click();
    assert.equal(await input.inputValue(), "未完成的推广需求");
    await submit("为 Orbit 写一篇 Product Hunt 帖子");
    await click("先试英文模板，仅填入产品信息");
    await page.locator(".reply").waitFor();
    await page.locator(".thinking").waitFor({ state: "hidden" });
    await shot("response");
    await click("编辑");
    await page.locator(".editor").fill("Rewritten");
    await click("保存");
    await page.getByText("Rewritten").waitFor();
    await click("新对话");
    await click("记录");
    await click("内容");
    await page.locator(".historyItems button").first().click();
    await page.getByLabel("日历安排").fill("2026-12-19T12:00");
    await click("保存");
    await click("记录");
    await click("营销日历");
    await page.locator(".week").waitFor();
    await close();
    await submit("SEO 诊断");
    await page
      .locator('textarea[placeholder*="粘贴 HTML"]')
      .fill('<html lang="en"><title>Orbit</title><h1>Orbit</h1></html>');
    assert.equal(await page.locator(".audit").count(), 6);
    await close();
    const folders = ["Alpha", "Beta"].map((name) => {
      const dir = path.join(home, name);
      fs.mkdirSync(dir);
      fs.writeFileSync(
        path.join(dir, "README.md"),
        "# " + name + "\n" + name + " is a special project.",
      );
      return dir;
    });
    await app.evaluate(({ dialog }, filePaths) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths });
    }, folders);
    await page.locator(".scope").click();
    await click("批量导入");
    await click("选择多个文件夹");
    await click("导入 2 款产品");
    await page.reload();
    await page.locator(".scope").click();
    await page.locator(".pickrow").filter({ hasText: "Beta" }).waitFor();
    await page
      .locator(".pickrow")
      .filter({ hasText: "Orbit" })
      .locator("button")
      .first()
      .click();
    await page.locator(".model").click();
    assert.equal(await page.getByText("本地模板", { exact: true }).count(), 0);
    await click("API Key");
    const provider = page.getByLabel("服务商", { exact: true });
    const secret = page.getByLabel("API Key", { exact: true });
    for (const preset of (await import("../src/providers.mjs")).providers) {
      await provider.selectOption(preset.id);
      assert.equal(await secret.inputValue(), "");
      assert.equal(
        await page.getByLabel("模型名称").inputValue(),
        preset.model,
      );
      await secret.fill("dummy-" + preset.id);
    }
    await provider.selectOption("custom");
    assert.equal(await secret.inputValue(), "");
    await page.getByLabel("服务地址").fill("http://127.0.0.1:12345/v1");
    await secret.fill("dummy");
    await page.getByLabel("服务地址").fill("https://example.org/v1");
    assert.equal(await secret.inputValue(), "");
    await click("MCP");
    await page.getByText("让其他 AI 使用 AISeller").waitFor();
    assert.equal(await page.getByLabel("传输方式").isVisible(), false);
    await click("让 AISeller 调用外部生成工具（高级）");
    await page.getByLabel("传输方式").selectOption("stdio");
    await page.locator(".modal input").nth(0).fill(process.execPath);
    await page
      .locator(".modal input")
      .nth(1)
      .fill(JSON.stringify([path.resolve("tests/server.cjs")]));
    await click("测试连接");
    await page.getByText(/已发现 1 个工具/).waitFor();
    await click("保存并启用");
    await page.locator(".overlay").first().waitFor({ state: "hidden" });

    await input.fill("@or");
    await page.getByRole("option", { name: /Orbit/ }).waitFor();
    await input.press("Enter");
    assert.equal(await input.inputValue(), "@Orbit ");
    await input.pressSequentially("@Lu");
    await page.getByRole("option", { name: /LumaNote/ }).click();
    assert.equal(await input.inputValue(), "@Orbit @LumaNote ");
    await input.pressSequentially("各写一篇 LinkedIn 帖子");
    await input.press("Enter");
    await click("确认生成");
    await page.locator(".reply").nth(1).waitFor();
    await page.locator(".thinking").waitFor({ state: "hidden" });
    const responses = await page.locator(".reply .markdown").allTextContents();
    assert.match(responses[0], /Orbit records short/);
    assert.doesNotMatch(responses[0], /LumaNote/);
    assert.match(responses[1], /LumaNote turns/);
    assert.doesNotMatch(responses[1], /Orbit/);
    await submit("再短一点，改成日语");
    await click("确认生成");
    await page.locator(".reply").nth(3).waitFor();
    const revision = await page
      .locator(".reply .markdown")
      .nth(2)
      .textContent();
    assert.match(revision, /MCP reply.*MCP reply/s);
    assert.match(revision, /日本 · 日语/);
    assert.doesNotMatch(revision, /LumaNote/);
    await page.locator(".thinking").waitFor({ state: "hidden" });
    await click("新对话");
    await require("./distribution-ui.cjs")(app, page, home);
    await require("./onboarding-ui.cjs")(app, page, home);
    console.log("Chat UI OK");
  } catch (e) {
    await shot("error");
    throw e;
  } finally {
    await app.close();
  }
  assert.equal(errors.length, 0);
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
