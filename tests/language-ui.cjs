const { _electron } = require("playwright-core"),
  fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  assert = require("node:assert/strict");
const home = fs.mkdtempSync(path.join(os.tmpdir(), "aiseller-language-"));
const errors = [],
  untranslated = new Set();
let app, page;
async function launch() {
  app = await _electron.launch({
    args: ["tests/workspace-fixture.cjs"],
    env: { ...process.env, AISELLER_TEST_HOME: home },
  });
  page = await app.firstWindow();
  page.setDefaultTimeout(4000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.locator(".chatHeader").waitFor();
}
const lang = () => page.locator("html").getAttribute("lang");
const settings = () => page.locator(".chatHeader .headerAction").last().click();
async function changeLanguage() {
  await settings();
  await page.locator(".settingsMenu .languageChoice").click();
}
async function scan(label) {
  const { han, overflow } = await page.evaluate(() => {
    const labels = [
      document.body.innerText,
      ...Array.from(
        document.querySelectorAll("[title],[placeholder],[aria-label],option"),
        (el) =>
          [
            el.title,
            el.placeholder,
            el.getAttribute("aria-label"),
            el.tagName === "OPTION" ? el.textContent : "",
          ].join("\n"),
      ),
    ];
    const han = [
      ...new Set(
        labels
          .join("\n")
          .split("\n")
          .map((x) => x.trim())
          .filter((x) => /\p{Script=Han}/u.test(x) && !x.endsWith("中文")),
      ),
    ];
    const overflow = [...document.querySelectorAll("button,h2,.menu")]
      .filter((x) => x.clientWidth && x.scrollWidth > x.clientWidth + 3)
      .map((x) => x.innerText);
    return { han, overflow };
  });
  if (han.length || overflow.length) console.log(label, { han, overflow });
  for (const value of han) untranslated.add(value);
  assert.deepEqual(overflow, [], label + " has clipped controls");
  if (process.env.UI_SHOTS)
    await page.screenshot({
      path: path.join(process.env.UI_SHOTS, label + ".png"),
    });
}
async function test() {
  try {
    await launch();
    if ((await lang()).startsWith("en")) await changeLanguage();
    const input = page.getByLabel("推广需求", { exact: true });
    const draft = "原文不应被改动 · test";
    await input.fill(draft);
    await changeLanguage();
    const ask = page.getByLabel("Campaign request", { exact: true });
    assert.equal(await ask.inputValue(), draft);
    assert.equal(await lang(), "en-US");
    await ask.fill("");
    const menuLabels = () =>
      app.evaluate(({ Menu }) =>
        Menu.getApplicationMenu().items.map((m) => m.label),
      );
    assert.ok((await menuLabels()).includes("Edit"));
    await scan("desktop-en");
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].setSize(1020, 720),
    );
    await settings();
    await scan("settings");
    await ask.click();
    for (const cmd of [
      "history",
      "drafts",
      "calendar",
      "performance",
      "channel accounts",
      "connect AI",
      "open MCP",
      "API Key",
      "product profile",
      "plan a campaign",
      "SEO check",
      "channels",
      "market research",
      "set up channels",
      "create poster",
      "add product",
      "publishing log",
      "post to X",
    ]) {
      await ask.fill(cmd);
      await ask.press("Enter");
      await page.locator("[data-close]").last().waitFor();
      await page
        .getByText(/^Loading .*…$/)
        .first()
        .waitFor({ state: "hidden" });
      await scan(cmd);
      await page.locator("[data-close]").last().click();
      await page.locator(".overlay").last().waitFor({ state: "hidden" });
    }
    await ask.fill("add product");
    await ask.press("Enter");
    await page.getByLabel("Product name", { exact: true }).fill("Orbit");
    await page
      .getByLabel("Description and available features")
      .fill("Record demos on your Mac.");
    await page
      .getByLabel("Default market")
      .selectOption({ label: "US · English" });
    await page.getByText("Save project", { exact: true }).click();
    await ask.fill("Plan a 7-day campaign on X and LinkedIn tomorrow at 9 AM");
    await ask.press("Enter");
    const first = page.getByLabel("First post", { exact: true });
    assert.match(await first.inputValue(), /T09:00$/);
    await page.locator(".missionFoot button.dark:enabled").waitFor();
    await scan("campaign-en");
    await page.locator(".missionFoot button.dark").click();
    await page.locator(".missionReview").waitFor();
    await scan("review-en");
    await page.getByRole("button", { name: "Save drafts" }).click();
    await page.locator(".overlay").last().waitFor({ state: "hidden" });
    await app.close();
    await launch();
    assert.equal(await lang(), "en-US");
    await changeLanguage();
    assert.equal(await lang(), "zh-CN");
    assert.ok((await menuLabels()).includes("编辑"));
    await page.getByLabel("推广需求", { exact: true }).waitFor();
    const zh = page.getByLabel("推广需求", { exact: true });
    await zh.fill("继续推广");
    await zh.press("Enter");
    await page.locator(".missionForm").waitFor();
    assert.equal(
      await page.getByLabel("推广目标", { exact: true }).inputValue(),
      "Plan a 7-day campaign on X and LinkedIn tomorrow at 9 AM",
    );
    assert.equal(
      await page.locator(".missionForm select").last().inputValue(),
      "美国 · 英语",
    );
    assert.deepEqual([...untranslated], []);
    assert.deepEqual(errors, []);
    console.log(
      "English workspace, commands, draft preservation, restart and Chinese switch OK",
    );
  } catch (e) {
    if (page && !page.isClosed())
      console.log(
        (await page.locator("body").innerText()).slice(0, 420),
        errors,
      );
    throw e;
  } finally {
    await app?.close().catch(() => {});
    fs.rmSync(home, { force: true, recursive: true });
  }
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
