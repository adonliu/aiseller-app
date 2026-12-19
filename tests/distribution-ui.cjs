const http = require("node:http"),
  fs = require("node:fs"),
  path = require("node:path");
module.exports = async function exercise(app, page, home) {
  const click = (name) => page.getByText(name, { exact: true }).first().click();
  page.setDefaultTimeout(15000);
  const close = () =>
    page.getByRole("button", { name: "关闭", exact: true }).last().click();
  const input = page.getByLabel("推广需求");
  const submit = async (text) => {
    await input.fill(text);
    await input.press("Enter");
  };
  const attach = async () => {
    await click("分发视频");
    await page
      .locator(".chips")
      .getByText(/LumaNote.mp4/)
      .waitFor();
  };
  const shot = async (name) =>
    page.screenshot({ path: home + "/aiseller-" + name + ".png" });
  await page.locator(".model").click();
  await click("本机 CLI");
  await page.waitForSelector(".cliBox");
  await page.screenshot({ path: home + "/as-cli.png" });
  const file = path.join(home, "codex");
  fs.writeFileSync(
    file,
    '#!/bin/sh\ncase "$1" in\n--version) echo 1.2.3;;\nexec) echo "CLI result";;\nesac',
    { mode: 0o700 },
  );
  if (await page.getByLabel("CLI 路径").isVisible())
    throw Error("CLI 路径应默认收起");
  await page.getByRole("button", { name: "高级设置" }).click();
  await page.getByLabel("选择 CLI").selectOption("codex");
  await page.getByLabel("CLI 路径").fill(file);
  await click("检测登录与模型");
  await click("保存并启用");
  await page.locator(".overlay").first().waitFor({ state: "hidden" });
  await submit("给我一条推文");
  await page.getByText("CLI result", { exact: true }).waitFor();
  await page.reload();
  await page.getByText("CLI result", { exact: true }).waitFor();
  await click("新对话");
  const server = http.createServer(async (req, res) => {
    const send = (x) => res.end(JSON.stringify(x));
    if (req.url === "/integrations")
      return send([
        { id: "one", identifier: "instagram", name: "Studio Demo" },
        { id: "two", identifier: "linkedin", name: "LumaNote Team" },
      ]);
    if (req.url.startsWith("/integration-settings/"))
      return send({ output: { maxLength: 80 } });
    for await (const _ of req) {
    }
    if (req.url === "/upload")
      return send({ id: "media", path: "https://example.org/video.mp4" });
    if (req.url === "/posts")
      return send([
        { integration: "one", postId: "p1" },
        { integration: "two", postId: "p2" },
      ]);
    res.writeHead(404);
    res.end();
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try {
    const video = path.join(home, "LumaNote.mp4");
    require("node:child_process").execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      "color=orange:size=320x180:duration=3",
      "-c:v",
      "libx264",
      video,
    ]);
    await app.evaluate(({ dialog, safeStorage, shell }, v) => {
      shell.openPath = async () => "";
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [v] });
      safeStorage.isEncryptionAvailable = () => true;
      safeStorage.encryptString = (s) => Buffer.from(s);
      safeStorage.decryptString = (b) => b.toString();
    }, video);
    await page.evaluate(() => {
      const input = document.createElement("input");
      input.type = "file";
      input.id = "drop-test";
      document.body.append(input);
    });
    await page.locator("#drop-test").setInputFiles(video);
    await page.evaluate(() => {
      const dataTransfer = new DataTransfer();
      const input = document.querySelector("#drop-test");
      dataTransfer.items.add(input.files[0]);
      document
        .querySelector(".messageBox")
        .dispatchEvent(new DragEvent("drop", { bubbles: true, dataTransfer }));
      input.remove();
    });
    await page
      .locator(".chips")
      .getByText(/LumaNote.mp4/)
      .waitFor();
    await input.fill("保留未发送内容");
    await page.reload();
    await page
      .locator(".chips")
      .getByText(/LumaNote.mp4/)
      .waitFor();
    if ((await input.inputValue()) !== "保留未发送内容")
      throw Error("prompt missing");
    await submit(
      "导出 Instagram 和 LinkedIn，文案：Launch your AI product with a single video.",
    );
    await page.getByText(/确认本地导出/).waitFor();
    await shot("local");
    await page.getByText(/确认本地导出/).click();
    await page.locator(".receipt").click();
    await click("打开素材目录");
    await close();
    const folder = path.join(
      home,
      "media",
      fs.readdirSync(path.join(home, "media"))[0],
    );
    if (
      !fs.existsSync(path.join(folder, "1920x1080.mp4")) ||
      !fs.existsSync(path.join(folder, "1080x1920.mp4"))
    )
      throw Error("missing local encodes");
    await app.evaluate(() => {
      const oldFetch = globalThis.fetch;
      globalThis.fetch = (url, opts) =>
        String(url).startsWith("https://discord.com/api/webhooks/123/mock")
          ? Promise.resolve(
              Response.json({
                name: "Test Account",
                id: "22",
                guild_id: "33",
                channel_id: "44",
              }),
            )
          : String(url).startsWith("http://127.0.0.1:")
            ? oldFetch(url, opts)
            : Promise.reject(new Error("Unexpected remote request"));
    });
    await submit("渠道账号");
    await page.getByText("此 Mac 直接连接渠道").waitFor();
    await shot("direct");
    await page
      .locator(".platformGrid button")
      .filter({ hasText: "Discord" })
      .click();
    await page
      .getByLabel("频道 Webhook URL")
      .fill("https://discord.com/api/webhooks/123/mock");
    await click("连接 Discord");
    await page
      .getByText(/Test Account/)
      .first()
      .waitFor();
    if (!(await page.locator(".defaultChoice input").isChecked()))
      throw Error("first direct account was not saved as default");
    await click("检查连接");
    await page.getByText(/已确认 Test Account/).waitFor();
    await close();
    await click("新对话");
    await attach();
    await submit("明早 9 点发到默认账号，文案：Schedule for tomorrow.");
    await page.getByText(/确认定时发布/).waitFor();
    await shot("schedule");
    await click("调整");
    await click("生成分发预览");
    await page.getByText(/确认定时发布/).click();
    await page.locator(".receipt").waitFor();
    await submit("发布记录");
    await click("取消待发");
    await click("已取消");
    await close();
    await page.locator(".receipt").filter({ hasText: "已取消" }).waitFor();
    await click("新对话");
    await attach();
    await submit("存为 Discord 草稿，文案：Test our local draft.");
    await page.getByText(/确认本机草稿/).click();
    await page.locator(".receipt").click();
    await click("发布草稿");
    await click("确认立即发布");
    await page.getByText("已发布", { exact: true }).first().waitFor();
    await close();
    await submit("渠道账号");
    await page.getByLabel("发布方式连接").selectOption("distribution");
    await page
      .getByLabel("API 地址")
      .fill("http://127.0.0.1:" + server.address().port);
    await page.getByLabel("Postiz API Key").fill("MOCK");
    await click("连接并同步账号");
    await click("选择所有可用账号");
    await click("保存关联");
    await close();
    await page.getByTitle("添加素材").click();
    await click("添加视频");
    await page
      .locator(".chips")
      .getByText(/LumaNote.mp4/)
      .waitFor();
    await submit("视频分发 Postiz 草稿，文案：A post for the preview.");
    await page
      .locator(".drop")
      .getByText(/LumaNote.mp4/)
      .first()
      .waitFor();
    await click("全选可用账号");
    await click("保存为项目默认");
    await click("生成分发预览");
    await page.getByText(/确认仅存远端草稿/).waitFor();
    await shot("publish");
    await page.getByText(/确认仅存远端草稿/).click();
    await page.locator(".receipt").nth(1).click();
    await page.getByText("p1", { exact: true }).waitFor();
    await close();
    await click("新对话");
    await app.evaluate(() => {
      const previous = globalThis.fetch;
      globalThis.fetch = (url, opts) => {
        if (url === "https://api.x.com/2/users/me")
          return Promise.resolve(
            Response.json({ data: { id: "01", username: "OrbitLaunch" } }),
          );
        if (url === "https://api.x.com/2/tweets")
          return Promise.resolve(Response.json({ data: { id: "7890" } }));
        if (url === "https://dev.to/api/users/me")
          return Promise.resolve(
            Response.json({ id: 42, username: "orbitdev" }),
          );
        if (url === "https://dev.to/api/articles")
          return Promise.resolve(
            Response.json({ id: 843, url: "https://dev.to/demo/843" }),
          );
        return previous(url, opts);
      };
    });
    await submit("渠道账号");
    const selectPlatform = async (label) =>
      page
        .locator(".platformGrid button")
        .filter({ has: page.getByText(label, { exact: true }) })
        .click();
    await page.locator(".platformGrid button").nth(15).waitFor();
    await close();
    await submit("连接 X");
    await page.getByText("X · 添加或更新授权").waitFor();
    await page.getByLabel("OAuth 用户访问令牌").fill("fake-x-token");
    await click("连接 X");
    await page.getByText("@OrbitLaunch", { exact: true }).first().waitFor();
    await selectPlatform("DEV.to");
    await page.getByLabel("DEV API Key").fill("fake-dev-key");
    await click("连接 DEV.to");
    await page.getByText("@orbitdev", { exact: true }).first().waitFor();
    await selectPlatform("Hacker News");
    await page.getByLabel("本机账号备注").fill("Orbit founder");
    await click("保存档案");
    await page
      .getByText("Orbit founder · 官网提交", { exact: true })
      .first()
      .waitFor();
    await close();
    await submit(
      "发到 X 和 DEV.to，文案：# Meet Orbit\n\nRecord a quick screen demo.",
    );
    await page.getByText(/确认立即发布 · 2 个账号/).waitFor();
    await shot("multi");
    await page.getByText(/确认立即发布 · 2 个账号/).click();
    await page.locator(".receipt").click();
    await page.getByText("已发布", { exact: true }).nth(2).waitFor();
    await close();
    await submit("发到 Hacker News，文案：Show HN – Orbit");
    await page.getByText(/确认准备材料/).click();
    await page.locator(".receipt").nth(1).click();
    await click("继续发布");
    await click("我已手动完成");
    await page.getByText("已手动完成", { exact: true }).first().waitFor();
    await close();
    await submit("发到 Instagram 和 X，文案：Missing account test.");
    await page.getByText(/当前未关联或不支持 Instagram/).waitFor();
    if (await page.locator(".publishAction").isEnabled())
      throw Error("partial submission was preselected");
    await close();
    console.log("Distribution OK");
  } catch (e) {
    console.error((await page.locator("body").innerText()).slice(-550));
    throw e;
  } finally {
    server.close();
  }
};
