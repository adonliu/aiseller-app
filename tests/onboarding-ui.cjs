const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

module.exports = async function (app, page, home) {
  const email = "launch@example.test";
  await app.evaluate(({ shell, safeStorage }) => {
    safeStorage.isEncryptionAvailable = () => true;
    safeStorage.encryptString = (s) => Buffer.from(s);
    safeStorage.decryptString = (b) => b.toString();
    const previous = globalThis.fetch;
    globalThis.fetch = (url, options) => {
      const u = new URL(url);
      if (u.hostname === "dev.to" && u.pathname === "/api/users/me")
        return Promise.resolve(
          Response.json({ id: "dev-user", username: "orbitdev" }),
        );
      if (u.hostname === "mastodon.social") {
        if (u.pathname === "/api/v1/apps")
          return Promise.resolve(
            Response.json({ client_id: "app-1", client_secret: "secret-1" }),
          );
        if (u.pathname === "/oauth/token")
          return Promise.resolve(
            Response.json({ access_token: "mock-mastodon" }),
          );
        if (u.pathname.endsWith("verify_credentials"))
          return Promise.resolve(
            Response.json({ id: "seller", username: "orbit" }),
          );
        if (u.pathname.endsWith("instance"))
          return Promise.resolve(
            Response.json({
              configuration: { statuses: { max_characters: 500 } },
            }),
          );
        throw Error("unexpected Mastodon call");
      }
      return previous(url, options);
    };
    shell.openExternal = async (url) => {
      const u = new URL(url);
      if (u.pathname === "/oauth/authorize") {
        const callback = new URL(u.searchParams.get("redirect_uri"));
        callback.searchParams.set("code", "mock-code");
        callback.searchParams.set("state", u.searchParams.get("state"));
        const http = process.getBuiltinModule("node:http");
        await new Promise((resolve, reject) => {
          http
            .get(callback, (r) => {
              r.resume();
              r.on("end", resolve);
            })
            .on("error", reject);
        });
      } else {
        if (!["mastodon.social", "dev.to"].includes(u.hostname))
          throw Error("Unexpected registration site");
      }
    };
  });
  const input = page.getByLabel("推广需求");
  const click = (t) => page.getByText(t, { exact: true }).last().click();
  const submit = async (t) => {
    await input.fill(t);
    await input.press("Enter");
  };
  const close = () =>
    page.getByRole("button", { name: "关闭", exact: true }).last().click();
  await submit("用邮箱 " + email + " 帮我注册 Mastodon 和 DEV.to 渠道");
  assert.equal(await page.getByLabel("注册邮箱").inputValue(), email);
  assert.equal(await page.locator(".onboard-choice input:checked").count(), 2);
  await page.screenshot({ path: home + "/aiseller-onboarding.png" });
  await click("开始开通");
  await click("打开注册 / 登录页面");
  await page.getByText("邮箱已复制，在浏览器注册页可直接粘贴").waitFor();
  await page.screenshot({ path: home + "/aiseller-onboarding-step.png" });
  await click("在浏览器授权并连接");
  await page
    .locator(".onboard-list button.active")
    .filter({ hasText: "DEV.to" })
    .waitFor();
  await page.getByText("1 / 2 已处理", { exact: true }).waitFor();
  await close();
  await page.reload();
  await submit("批量开通渠道");
  await page
    .locator(".onboard-list button.active")
    .filter({ hasText: "DEV.to" })
    .waitFor();
  await page.getByText("1 / 2 已处理", { exact: true }).waitFor();
  await page.getByLabel("DEV API Key").fill("mock-dev-key");
  await click("验证并连接");
  await page.getByText("本轮开通进度").waitFor();
  assert.match(
    await page.locator(".onboard-progress").innerText(),
    /2 \/ 2 已处理/,
  );
  await click("完成");
  const workspace = JSON.parse(
    fs.readFileSync(path.join(home, "workspace.json")),
  );
  const project = workspace.projects.find((p) => p.id === workspace.current);
  const accounts = JSON.parse(
    fs.readFileSync(path.join(home, "direct-accounts.json")),
  );
  const m = accounts.find((a) => a.identifier === "mastodon");
  assert(project.localLinks.includes(m.id) && project.directIds.includes(m.id));
  const drafts = fs.readFileSync(path.join(home, "drafts.json"), "utf8");
  assert(!drafts.includes("mock-mastodon") && !drafts.includes("mock-dev-key"));
  console.log("Onboarding UI OK");
};

if (require.main === module) {
  const { _electron } = require("playwright-core");
  const os = require("node:os");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "aiseller-onboard-"));
  (async () => {
    const app = await _electron.launch({
      args: ["tests/workspace-fixture.cjs"],
      env: { ...process.env, AISELLER_TEST_HOME: home },
    });
    const page = await app.firstWindow();
    page.setDefaultTimeout(12000);
    page.on("pageerror", (e) => console.error(e));
    try {
      await page.getByLabel("推广需求").waitFor();
      await module.exports(app, page, home);
    } catch (e) {
      await page.screenshot({ path: home + "/aiseller-onboarding-error.png" });
      throw e;
    } finally {
      await app.close();
    }
  })().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
}
