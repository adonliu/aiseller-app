const fs = require("node:fs/promises"),
  path = require("node:path"),
  os = require("node:os");
const { spawn, execFile } = require("node:child_process");
const { promisify } = require("node:util");
const providers = {
  codex: ["Codex CLI"],
  claude: ["Claude Code"],
  codebuddy: ["CodeBuddy"],
  dsh: ["DeepSeek Harness", ["--profile", "acp"]],
  gemini: ["Gemini CLI", ["--acp"]],
  kimi: ["Kimi Code", ["acp"]],
  copilot: ["GitHub Copilot", ["--acp", "--stdio"]],
  opencode: ["OpenCode", ["acp"]],
  "cursor-agent": ["Cursor", ["acp"]],
  qwen: ["Qwen Code", ["--acp"]],
  agy: ["Antigravity", ["acp", "--process-per-session"]],
  mcode: ["MiniMax Code", ["acp"]],
};
const home = os.homedir();
async function paths() {
  const shell = process.env.SHELL || "/bin/zsh";
  const login = await promisify(execFile)(
    shell,
    ["-lc", 'printf "\\n%s" "$PATH"'],
    { cwd: home, timeout: 3000 },
  )
    .then((r) => r.stdout.split("\n").pop())
    .catch(() => "");
  const dirs = [
    ...login.split(":"),
    ...(process.env.PATH || "").split(":"),
    ...[
      ".local/bin",
      "bin",
      ".bun/bin",
      ".claude/local",
      ".kimi-code/bin",
      ".opencode/bin",
      ".minimax-code/bin",
      ".npm-global/bin",
      ".volta/bin",
      ".local/share/mise/shims",
    ].map((x) => path.join(home, x)),
    "/opt/homebrew/bin",
    "/usr/local/bin",
    "/usr/bin",
    "/bin",
  ];
  for (const folder of [
    ".local/share/mise/installs/node",
    ".nvm/versions/node",
  ]) {
    const root = path.join(home, folder);
    for (const v of (await fs.readdir(root).catch(() => [])).sort().reverse())
      dirs.push(path.join(root, v, "bin"));
  }
  for (const base of ["/Applications", path.join(home, "Applications")]) {
    for (const dir of [
      "ChatGPT.app/Contents/Resources/codex-cli/bin",
      "Codex.app/Contents/Resources",
      "DeepSeek Harness.app/Contents/Resources/runtime/cli/bin",
      "WorkBuddy.app/Contents/Resources/app.asar.unpacked/cli/bin",
      "WorkBuddy AI.app/Contents/Resources/app.asar.unpacked/cli/bin",
    ])
      dirs.push(path.join(base, dir));
  }
  return [
    ...new Set(
      dirs.filter(
        (x) => path.isAbsolute(x) && !x.includes("node_modules") && x !== "/",
      ),
    ),
  ];
}
let cache;
function dirs(refresh = false) {
  if (refresh || !cache) cache = paths();
  return cache;
}
async function executable(file) {
  if (!path.isAbsolute(file)) return false;
  try {
    await fs.access(file, fs.constants.X_OK);
    return (await fs.stat(file)).isFile();
  } catch {
    return false;
  }
}
function run(file, args, env, cwd, input, timeout = 7000, agent) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { cwd, env, detached: true, shell: false });
    let out = "",
      err = "",
      pending = "",
      id = 0,
      finished = false,
      stage = "",
      sessionId;
    const timer = setTimeout(
      () => finish(Error("CLI 响应超时，请检查登录与网络")),
      timeout,
    );
    function finish(error, value) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (child.pid)
        try {
          process.kill(-child.pid, "SIGKILL");
        } catch {}
      if (error) reject(error);
      else resolve(value);
    }
    function send(x) {
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...x }) + "\n");
    }
    function ask(method, params) {
      stage = method;
      send({ id: ++id, method, params });
    }
    function message(m) {
      if (m.method) {
        if (m.id != null)
          return send(
            m.method === "session/request_permission"
              ? { id: m.id, result: { outcome: { outcome: "cancelled" } } }
              : { id: m.id, error: { code: -32601, message: "Unavailable" } },
          );
        const u = m.params?.update;
        if (
          m.method === "session/update" &&
          u?.sessionUpdate === "agent_message_chunk" &&
          u.content?.type === "text"
        )
          out += u.content.text;
        return;
      }
      if (m.id !== id) return;
      if (m.error)
        return finish(Error("CLI 会话失败，请检查登录、版本和模型设置"));
      const r = m.result;
      if (stage === "initialize")
        return ask("session/new", { cwd, mcpServers: [] });
      if (stage === "session/new") {
        sessionId = r.sessionId;
        const option = r.configOptions?.find(
          (x) => x.category === "model" || x.id === "model",
        );
        const models =
          option?.options?.flatMap((x) =>
            (x.options || [x]).map((y) => y.value),
          ) ||
          r.models?.availableModels?.map((x) => x.modelId) ||
          [];
        if (!input)
          return finish(null, {
            models: models.filter((x) => typeof x === "string"),
            auth: "会话已建立",
          });
        if (agent.model)
          return option
            ? ask("session/set_config_option", {
                sessionId,
                configId: option.id,
                value: agent.model,
              })
            : ask("session/set_model", { sessionId, modelId: agent.model });
      }
      if (stage === "session/prompt") return finish(null, { out, code: 0 });
      ask("session/prompt", {
        sessionId,
        prompt: [{ type: "text", text: input }],
      });
    }
    child.on("error", () =>
      finish(Error("无法启动 CLI，请检查路径和执行权限")),
    );
    child.stdin.on("error", () => {});
    child.stderr.setEncoding("utf8").on("data", (s) => {
      if (err.length < 8192) err += s;
    });
    child.stdout.setEncoding("utf8").on("data", (s) => {
      if (!agent) out += s;
      else {
        pending += s;
        const lines = pending.split("\n");
        pending = lines.pop();
        for (const line of lines) {
          if (!line.trim() || finished) continue;
          try {
            message(JSON.parse(line));
          } catch {
            finish(Error("无法识别 ACP 响应"));
          }
        }
      }
      if (out.length + pending.length > 4000000) finish(Error("CLI 输出过大"));
    });
    child.on("close", (code) =>
      finish(agent ? Error("ACP 会话已退出，请检查版本与登录") : null, {
        out,
        err,
        code,
      }),
    );
    if (agent)
      ask("initialize", {
        protocolVersion: 1,
        clientCapabilities: {},
        clientInfo: { name: "AISeller", version: "0.1" },
      });
    else child.stdin.end(input || "");
  });
}
async function withCli(c, fn) {
  if (!Object.hasOwn(providers, c.id) || !(await executable(c.file)))
    throw Error("CLI 路径无效，请选择可执行文件");
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "aiseller-cli-"));
  const env = {
    ...process.env,
    PATH: (await dirs()).join(":"),
    PWD: cwd,
    NO_COLOR: "1",
  };
  delete env.ELECTRON_RUN_AS_NODE;
  try {
    return await fn((args, ...opts) => run(c.file, args, env, cwd, ...opts));
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
}
async function probe(c, deep = false) {
  return withCli(c, async (exec) => {
    const { id, file } = c;
    const [name, acp] = providers[id];
    const r = await exec(["--version"]);
    const version = (r.out + " " + r.err).match(
      /\d+\.\d+(?:\.\d+)?(?:-[\w.-]+)?/,
    )?.[0];
    if (r.code || !version) throw Error("版本检测失败，请确认所选 CLI 正确");
    let auth = "登录状态未知",
      models = [];
    if (acp && deep) ({ auth, models } = await exec(acp, null, 25000, {}));
    if (id === "codex") {
      const catalog = await exec(["debug", "models", "--bundled"]).catch(
        () => null,
      );
      try {
        models = JSON.parse(catalog.out)
          .models.filter((x) => x.visibility !== "hide")
          .map((x) => x.slug);
      } catch {}
    }
    if (id === "codebuddy") {
      const help = await exec(["--help"]).catch(() => null);
      models =
        help?.out
          .match(/Currently supported:\s*\(([^)]*)\)/i)?.[1]
          .split(",")
          .map((x) => x.trim()) || [];
    }
    if (id === "codex" || id === "claude" || (id === "codebuddy" && deep)) {
      const status = await exec(
        id === "codex" ? ["login", "status"] : ["auth", "status"],
        null,
        12000,
      ).catch(() => null);
      const info = status?.out + " " + status?.err;
      if (
        /not logged in|not authenticated|authentication required|please use \/login|"loggedIn":\s*false/i.test(
          info,
        )
      )
        auth = "未登录";
      else if (
        status?.code === 0 &&
        /logged in|signed in|authenticated|"loggedIn":\s*true/i.test(info)
      )
        auth = "已登录";
    }
    return { id, name, file, version, auth, models };
  });
}
let last;
async function discover(refresh) {
  if (!refresh && last && Date.now() - last.at < 300000) return last.rows;
  const roots = await dirs(true);
  const rows = await Promise.all(
    Object.entries(providers).map(async ([id, [name]]) => {
      for (const root of roots) {
        const file = path.join(root, id);
        if (await executable(file)) {
          try {
            return {
              ...(await probe({ id, file })),
              via: file.includes(".app/") ? "应用内置" : "自动发现",
            };
          } catch (e) {
            return { id, name, file, error: e.message };
          }
        }
      }
      return { id, name };
    }),
  );
  last = { at: Date.now(), rows };
  return rows;
}
async function config(c) {
  const { id, file, model = "" } = c;
  if (
    typeof model !== "string" ||
    model.length > 200 ||
    /^[\s-]|[\r\n\0]/.test(model)
  )
    throw Error("模型 ID 无效");
  const { name } = await probe(c);
  return { mode: "cli", name, id, file, model, manual: !!c.manual };
}
async function generate(c, prompt) {
  return withCli(c, async (exec) => {
    const acp = providers[c.id][1];
    const model = c.model ? ["--model", c.model] : [];
    const args =
      acp ||
      (c.id === "codex"
        ? [
            "exec",
            "--skip-git-repo-check",
            "--ephemeral",
            "--sandbox",
            "read-only",
            ...model,
            "-",
          ]
        : [
            "--print",
            "--output-format",
            "text",
            "--tools",
            "",
            "--strict-mcp-config",
            "--no-session-persistence",
            ...model,
          ]);
    const r = await exec(
      args,
      "Only return the requested text. Never use tools, read files or execute commands.\n" +
        prompt,
      180000,
      acp ? c : null,
    );
    if (r.code || !r.out.trim())
      throw Error("CLI 未生成文本，请检查登录、模型权限和额度");
    return r.out.trim();
  });
}
module.exports = { discover, probe, config, generate };
