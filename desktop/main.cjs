const { tr, setLanguage } = require("../shared/locale.mjs");
const {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  safeStorage,
  shell,
  clipboard,
} = require("electron");
const { updateMenu } = require("./menu.cjs");
const path = require("node:path");
const fs = require("node:fs");
const { scan, connect, apiEndpoint } = require("./core.cjs");
const cli = require("./cli.cjs");
const { readSite, readLocal } = require("./quick-source.cjs");
app.setName("AISeller Desktop Dev");
app.setPath("userData", path.join(app.getPath("appData"), "AISeller-Desktop-Dev"));
if (!app.isPackaged && process.env.AISELLER_TEST_HOME)
  app.setPath("userData", process.env.AISELLER_TEST_HOME);
if (!app.requestSingleInstanceLock()) app.quit();
let win;
app.on("second-instance", () => {
  if (win && !win.isDestroyed()) {
    win.show();
    win.focus();
  }
});
const { account, siteOrigin } = require("./account.cjs");
const { createHash } = require("node:crypto");
const home = app.getPath("userData");
const origin = siteOrigin(
  (!app.isPackaged && process.env.AISELLER_SITE_URL) ||
    require("./site.json").origin,
  app.isPackaged,
);
const sessionFile = path.join(home, "aiseller-session.bin");
let workspace;
let webPrefix;
function interfaceLanguage(locale) {
  const prefix = locale === "en" ? "" : "/zh";
  if (webPrefix === prefix) return;
  setLanguage(locale);
  webPrefix = prefix;
  updateMenu();
}
function lock() {
  workspace?.stop();
  workspace = null;
}
const auth = account({
  origin,
  open: (url) => shell.openExternal(url),
  lock,
  load() {
    if (!fs.existsSync(sessionFile)) return null;
    return JSON.parse(safeStorage.decryptString(fs.readFileSync(sessionFile)));
  },
  save(record) {
    if (!record) return fs.rmSync(sessionFile, { force: true });
    if (!safeStorage.isEncryptionAvailable()) throw Error("系统加密服务不可用");
    fs.writeFileSync(
      sessionFile + ".tmp",
      safeStorage.encryptString(JSON.stringify(record)),
      { mode: 0o600 },
    );
    fs.renameSync(sessionFile + ".tmp", sessionFile);
  },
});
function accountDirectory(hash, user) {
  const owner = path.join(home, "legacy-account");
  if (fs.existsSync(owner) && fs.readFileSync(owner, "utf8") === hash)
    return home;
  const directory = path.join(home, "accounts", hash);
  if (
    !fs.existsSync(directory) &&
    !fs.existsSync(owner) &&
    fs.existsSync(path.join(home, "workspace.json"))
  ) {
    const choice = dialog.showMessageBoxSync(win, {
      type: "question",
      buttons: [tr("新建独立工作区"), tr("关联旧工作区")],
      defaultId: 0,
      cancelId: 0,
      message: tr("发现此 Mac 上的旧版 AISeller 工作区"),
      detail:
        tr("关联后，") +
        user.email +
        tr(
          " 可以使用原来的项目、渠道凭据、模型密钥和发布记录，待发布任务会继续执行。仅在这些数据属于你时关联。",
        ),
    });
    if (choice === 1) {
      fs.writeFileSync(owner, hash, { flag: "wx", mode: 0o600 });
      return home;
    }
  }
  return directory;
}
function unlock(user) {
  if (!user) return null;
  if (workspace?.id !== user.id) {
    lock();
    const hash = createHash("sha256")
      .update(origin + "|" + user.id)
      .digest("hex");
    const directory = accountDirectory(hash, user);
    fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
    workspace = createWorkspace(directory, user.id);
    workspace.start();
  }
  return user;
}
function createWorkspace(directory, id) {
  const root = directory;
  let stopped = false;
  const authorized = () =>
    !stopped && auth.active() && auth.profile().id === id;
  const file = (n) => path.join(root, n + ".json");
  function read(n) {
    try {
      return JSON.parse(fs.readFileSync(file(n), "utf8"));
    } catch (e) {
      if (e.code === "ENOENT") return null;
      throw e;
    }
  }
  function write(n, data) {
    const f = file(n);
    fs.writeFileSync(f + ".tmp", JSON.stringify(data), { mode: 0o600 });
    fs.renameSync(f + ".tmp", f);
  }
  function keyFor(c) {
    if (c.key) return c.key;
    const old = read(c.mode);
    if (
      !c.keep ||
      !old?.secret ||
      ["url", "cmd", "transport", "args"].some((k) => old[k] !== c[k])
    )
      return "";
    return safeStorage.decryptString(Buffer.from(old.secret, "base64"));
  }
  function settings(mode) {
    const data = read(mode);
    if (!data) return null;
    const { secret, ...config } = data;
    return { ...config, keep: !!secret };
  }
  const shared = {
    read,
    write,
    encrypt: (key) => {
      if (!safeStorage.isEncryptionAvailable())
        throw Error("系统加密服务不可用");
      return safeStorage.encryptString(key).toString("base64");
    },
    decrypt: (value) => safeStorage.decryptString(Buffer.from(value, "base64")),
    pick: async () =>
      (
        await dialog.showOpenDialog(win, {
          properties: ["openFile"],
          filters: [
            { name: tr("本地视频"), extensions: ["mp4", "mov", "webm", "m4v"] },
          ],
        })
      ).filePaths[0],
    open: (url) => shell.openExternal(url),
  };
  const { makeMedia, agenda, checkTargets } = require("./portfolio.cjs");
  const media = makeMedia({
    ...shared,
    inspect: require("./publish.cjs").inspect,
  });
  shared.media = media;
  shared.checkTargets = (route, pid, ids) =>
    checkTargets(read, route, pid, ids);
  const distribution = require("./publish.cjs").makePublisher(shared);
  const direct = require("./local.cjs").makeLocal({
    ...shared,
    authorized,
    root: path.join(root, "media"),
    reveal: async (dir) => {
      const error = await shell.openPath(dir);
      if (error) throw Error("无法打开素材目录");
    },
  });

  let productIds;
  function hasProject(pid) {
    productIds ??= new Set(
      (read("workspace")?.projects || []).map((p) => p.id),
    );
    return productIds.has(pid);
  }
  const mcpHost = require("./mcp-host.cjs").createMcpHost({
    workspace: () => (authorized() ? read("workspace") : null),
    getWindow: () => win,
    dialog,
    clipboard,
    shell,
  });

  const analytics = require("./analytics.cjs").makeAnalytics({
    ...shared,
    choose: () => handlers.readGoogleOAuth(),
  });
  const handlers = {
    async productNews(language) {
      const res = await fetch(origin + "/api/desktop/news", {
        redirect: "error",
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw Error("暂时无法获取更新");
      return require("./news.cjs").selectNews(
        await res.json(),
        require("../package.json").version,
        language === "en" ? "en" : "zh",
        read("notices") || [],
      );
    },
    dismissNews(id) {
      if (typeof id === "string" && /^[a-zA-Z0-9._-]{1,128}$/.test(id))
        write(
          "notices",
          [...new Set([...(read("notices") || []), id])].slice(-500),
        );
    },
    downloadApp: () => shell.openExternal(origin + webPrefix + "/download"),

    research: require("./insights.cjs").research,
    creative: async ({ pid, op, frames }) => {
      const p = read("workspace")?.projects.find((p) => p.id === pid);
      if (!p || !["png", "mp4", "attach"].includes(op))
        throw Error("请先选择产品");
      const { movie, decode } = require("./creative.cjs");
      const root = path.join(directory, "creative");
      if (op === "attach") {
        const file = await movie(frames, root);
        return media.select(pid, "direct", file);
      }
      const result = await dialog.showSaveDialog(win, {
        defaultPath:
          p.name.replace(/[^a-zA-Z0-9一-鿿 -]/g, "_") + "-promo." + op,
        filters: [{ name: tr("推广素材"), extensions: [op] }],
      });
      if (result.canceled) return false;
      if (!result.filePath.toLowerCase().endsWith("." + op))
        throw Error("请保留文件扩展名");
      if (op === "png")
        await fs.promises.writeFile(result.filePath, decode(frames[0]));
      else {
        const file = await movie(frames, root);
        try {
          await fs.promises.copyFile(file, result.filePath);
        } finally {
          await fs.promises.rm(path.dirname(file), {
            recursive: true,
            force: true,
          });
        }
      }
      return true;
    },
    analytics: analytics.handle,
    mcpStatus: mcpHost.status,
    mcpStart: mcpHost.start,
    mcpStop: mcpHost.stop,
    mcpSetup: mcpHost.setup,
    mcpDraftResult: mcpHost.finish,
    onboardingOpen: async ({ identifier, action, email, instance }) => {
      const catalog = require("../shared/onboarding.json");
      if (
        !Object.hasOwn(catalog, identifier) ||
        !["signup", "setup"].includes(action)
      )
        throw Error("无效的渠道入口");
      let url = catalog[identifier][action];
      if (identifier === "mastodon" && action === "signup" && instance) {
        const base = new URL(instance);
        if (
          base.protocol !== "https:" ||
          base.username ||
          base.password ||
          base.port ||
          base.pathname !== "/" ||
          base.search ||
          base.hash
        )
          throw Error("请输入有效的 HTTPS 实例根地址");
        url = base.origin + "/auth/sign_up";
      }
      if (action === "signup" && email) clipboard.writeText(email);
      await shell.openExternal(url);
      return true;
    },
    onboardingInbox: async (email) => {
      const domain =
        typeof email === "string" ? email.split("@").pop().toLowerCase() : "";
      const inbox = {
        "gmail.com": "https://mail.google.com/mail/u/0/",
        "outlook.com": "https://outlook.live.com/mail/",
        "hotmail.com": "https://outlook.live.com/mail/",
        "live.com": "https://outlook.live.com/mail/",
        "qq.com": "https://mail.qq.com/",
        "163.com": "https://mail.163.com/",
        "126.com": "https://mail.126.com/",
        "icloud.com": "https://www.icloud.com/mail/",
        "me.com": "https://www.icloud.com/mail/",
        "yahoo.com": "https://mail.yahoo.com/",
      }[domain];
      if (typeof inbox !== "string")
        throw Error("请在自己的邮箱客户端查看验证码");
      await shell.openExternal(inbox);
    },
    readGoogleOAuth: async () => {
      const result = await dialog.showOpenDialog(win, {
        properties: ["openFile"],
        filters: [
          { name: tr("Google 桌面应用 OAuth JSON"), extensions: ["json"] },
        ],
      });
      if (result.canceled) return null;
      const selected = result.filePaths[0];
      if (fs.statSync(selected).size > 65536)
        throw Error("OAuth JSON 文件过大");
      let client;
      try {
        client = JSON.parse(fs.readFileSync(selected, "utf8")).installed;
      } catch {
        throw Error("无法读取 OAuth JSON");
      }
      if (
        typeof client?.client_id !== "string" ||
        !client.client_id.endsWith(".apps.googleusercontent.com") ||
        typeof client?.client_secret !== "string" ||
        !client.client_secret
      )
        throw Error("请选择 Google Cloud 下载的桌面应用凭据 JSON");
      return {
        client_id: client.client_id,
        client_secret: client.client_secret,
      };
    },
    agenda: () => agenda(read, true),
    reuseMedia: ({ pid, token }) => media.reuse(pid, token),
    restoreMedia: ({ pid, route }) => media.restore(pid, route),
    clearMedia: ({ pid, route, token }) => media.clear(pid, route, token),
    draft: ({ pid, section, values }) => {
      if (
        ![
          "composer",
          "direct",
          "distribution",
          "onboarding",
          "campaign",
        ].includes(section) ||
        !hasProject(pid)
      )
        throw Error("草稿对应的产品不存在");
      const list = read("drafts") || {};
      list[pid] = { ...list[pid], [section]: values };
      write("drafts", list);
    },
    quickSite: (url) => readSite(url),
    quickPick: async () => {
      const r = await dialog.showOpenDialog(win, {
        title: tr("选择 Mac 应用或产品文件夹"),
        properties: ["openFile", "openDirectory"],
        filters: [{ name: tr("Mac 应用"), extensions: ["app"] }],
      });
      if (!r.canceled) return readLocal(r.filePaths[0]);
    },
    importMany: async () => {
      const r = await dialog.showOpenDialog(win, {
        properties: ["openDirectory", "multiSelections"],
        title: tr("选择产品文件夹，每个目录对应一个产品"),
      });
      const out = [];
      if (!r.canceled)
        for (const filePath of r.filePaths) {
          try {
            out.push({
              folder: path.basename(filePath),
              project: await scan(filePath),
            });
          } catch (e) {
            out.push({ folder: path.basename(filePath), error: e.message });
          }
        }
      return out;
    },
    canRemoveProject: (pid) => !direct.active(pid),
    direct: async (input) => {
      if (input.action !== "publish") return direct.handle(input);
      const guard = (e) => e.preventDefault();
      win.on("close", guard);
      try {
        return await direct.handle(input);
      } finally {
        win.removeListener("close", guard);
      }
    },
    distribution: async (input) => {
      if (input.action !== "publish") return distribution(input);
      const guard = (event) => event.preventDefault();
      win.on("close", guard);
      try {
        return await distribution(input);
      } finally {
        win.removeListener("close", guard);
      }
    },
    load: () => ({
      workspace: read("workspace"),
      drafts: read("drafts") || {},
      api: settings("api"),
      cli: read("cli"),
      mcp: settings("mcp"),
      mcpAccess: mcpHost.status(),
    }),
    cliList: (refresh) => cli.discover(refresh),
    cliPick: async () =>
      (
        await dialog.showOpenDialog(win, {
          properties: ["openFile", "showHiddenFiles"],
        })
      ).filePaths[0],
    cliCheck: (c) => cli.probe(c, true),
    cliSave: async (c) => {
      const data = await cli.config(c);
      write("cli", data);
      return data;
    },
    save: (d) => {
      const access = mcpHost.status();
      if (
        access.enabled &&
        (access.pid !== d.current ||
          !d.projects.some((p) => p.id === access.pid))
      )
        mcpHost.stop();
      const previous = read("workspace");
      if (previous && !fs.existsSync(file("before-0.4")))
        write("before-0.4", previous);
      const removed = (previous?.projects || []).filter(
        (p) => !d.projects.some((x) => x.id === p.id),
      );
      write("workspace", d);
      productIds = new Set(d.projects.map((p) => p.id));
      if (removed.length) {
        const grants = read("selected-media") || {},
          scratch = read("drafts") || {};
        for (const { id } of removed) {
          analytics.remove(id);
          delete grants["direct:" + id];
          delete grants["distribution:" + id];
          delete scratch[id];
        }
        write("selected-media", grants);
        write("drafts", scratch);
      }
    },
    import: async () => {
      const r = await dialog.showOpenDialog(win, {
        properties: ["openDirectory"],
      });
      if (!r.canceled) return scan(r.filePaths[0]);
    },
    config: (c) => {
      if (!["api", "mcp"].includes(c.mode)) throw Error("无效设置");
      if (c.mode === "api") apiEndpoint(c.url);
      const key = keyFor(c);
      if (key && !safeStorage.isEncryptionAvailable())
        throw Error("系统加密服务不可用，密钥未保存");
      write(c.mode, {
        ...c,
        key: undefined,
        secret: key ? safeStorage.encryptString(key).toString("base64") : "",
      });
      return settings(c.mode);
    },
    test: (c) => connect(c, keyFor(c)),
    generate: ({ mode, prompt }) => {
      if (mode === "cli" && prompt) return cli.generate(read("cli"), prompt);
      if (!["api", "mcp"].includes(mode) || !prompt) throw Error("未配置连接");
      const c = settings(mode);
      return connect(c, keyFor(c), prompt);
    },
    copy: (text) => clipboard.writeText(text),
    link: (url) => {
      if (new URL(url).protocol === "https:") return shell.openExternal(url);
    },
    export: async ({ title, body }) => {
      const r = await dialog.showSaveDialog(win, {
        defaultPath:
          title.replace(/[^\w\u4e00-\u9fff -]/g, "_").slice(0, 90) + ".md",
      });
      if (!r.canceled) {
        fs.writeFileSync(r.filePath, body);
        return true;
      }
    },
  };

  return {
    id,
    handlers,
    media,
    hasProject,
    authorized,
    direct,
    analytics,
    start() {
      direct.recover();
      analytics.tick().catch(() => {});
    },
    stop() {
      stopped = true;
      mcpHost.stop();
    },
  };
}
app.on("before-quit", lock);
function open() {
  win = new BrowserWindow({
    width: 1320,
    height: 884,
    minWidth: 1020,
    minHeight: 720,
    backgroundColor: "#ffffff",
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 20, y: 22 },
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.loadFile(path.join(__dirname, "../dist/index.html"));
}
app.whenReady().then(() => {
  ipcMain.handle("desk", async (e, name, data) => {
    if (
      e.sender !== win.webContents ||
      e.senderFrame !== win.webContents.mainFrame
    )
      throw Error("请求被拒绝");
    try {
      if (name === "interfaceLanguage") {
        interfaceLanguage(data);
        return { result: true };
      }
      if (name === "accountStatus" || name === "accountLogin") {
        if (data === "en" || data === "zh") interfaceLanguage(data);
        const user = await auth.authenticate(name === "accountLogin", data);
        if (name === "accountLogin") win.focus();
        return { result: unlock(user) };
      }
      if (name === "accountLogout") return { result: await auth.logout() };
      if (!workspace?.authorized()) throw Error("请先登录 AISeller");
      if (name === "accountManage")
        return {
          result: await shell.openExternal(
            origin + webPrefix + "/settings/pro",
          ),
        };
      const { handlers } = workspace;
      if (!Object.hasOwn(handlers, name)) throw Error("请求被拒绝");
      return { result: await handlers[name](data) };
    } catch (err) {
      let message = String(err.message).slice(0, 350);
      if (data?.key) message = message.replaceAll(data.key, "***");
      return { error: message };
    }
  });
  ipcMain.handle("drop-product", async (event, source) => {
    if (!workspace?.authorized() || event.sender !== win.webContents)
      return { error: "请求被拒绝" };
    try {
      return { result: await readLocal(source) };
    } catch (e) {
      return { error: e.code ? "无法读取所选应用或目录" : e.message };
    }
  });
  ipcMain.handle("drop-video", async (event, pid, source) => {
    try {
      if (
        event.sender !== win.webContents ||
        !workspace?.authorized() ||
        !workspace.hasProject(pid) ||
        !source ||
        !path.isAbsolute(source)
      )
        throw Error("无法读取拖入的视频");
      return { result: await workspace.media.select(pid, "direct", source) };
    } catch (e) {
      return { error: e.message };
    }
  });
  setInterval(() => {
    if (workspace?.authorized()) workspace.analytics.tick().catch(() => {});
  }, 300000).unref();
  setInterval(async () => {
    if (!workspace) return;
    try {
      await auth.authenticate();
    } catch {}
    if (!workspace?.authorized()) {
      lock();
      if (win && !win.isDestroyed()) win.webContents.reload();
      return;
    }
    workspace.direct.tick().catch(() => {});
  }, 10000).unref();
  open();
  app.on("activate", () => {
    if (!BrowserWindow.getAllWindows().length) open();
  });
});
app.on("window-all-closed", () => app.quit());
