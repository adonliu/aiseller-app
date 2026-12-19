// Launch the real account gate in an empty profile, with no backend.
const { _electron } = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

async function testLogin() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "aiseller-login-"));
  let app;
  try {
    app = await _electron.launch({
      args: ["."],
      env: { ...process.env, AISELLER_TEST_HOME: home, AISELLER_SITE_URL: "" },
    });
    const page = await app.firstWindow();
    page.setDefaultTimeout(12000);
    const active = page.locator(".loginStart:enabled");
    await active.waitFor();
    const blocked = async () =>
      assert.match(
        (await page.evaluate(() => window.desk("load"))).error,
        /登录/,
      );
    await blocked();
    const before = await page.locator("html").getAttribute("lang");
    await page.locator(".switchLocale").click();
    await page.waitForFunction(
      (old) => document.documentElement.lang !== old,
      before,
    );
    await active.click();
    await page.locator('[role="alert"]').waitFor();
    await blocked();
    assert(!fs.existsSync(path.join(home, "aiseller-session.bin")));
    console.log("Missing backend keeps the workspace locked in both languages");
  } finally {
    await app?.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
}
testLogin().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
