const fs = require("node:fs/promises");
const path = require("node:path");
const ignore =
  /^(node_modules|dist|build|out|release|vendor|target|coverage|venv|__pycache__|Pods|DerivedData|cache|logs?|test-results|fixtures|tmp)$|secret|credential|password|private|token|keychain|lock\.|\.min\.|\.env|^\./i;
const supported =
  /\.(mdx?|txt|html?|tsx?|jsx?|vue|svelte|py|go|rs|swift|java|rb|php|css|dart|kt)$|^package.json$/i;
function redact(s) {
  return s
    .replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*/g, "[redacted]")
    .replace(/(?:sk-|ghp_|github_pat_|AKIA)[\w-]{10,}/g, "[redacted]")
    .replace(
      /.*(?:api[_-]?key|password|passwd|secret|access[_-]?token|bearer\s|authorization|:\/\/[^/\s]+:[^/\s]+@).*/gi,
      "[redacted]",
    );
}
async function scan(root) {
  const candidates = [];
  let remaining = 5000;
  async function walk(dir, level) {
    for (const entry of await fs
      .readdir(dir, { withFileTypes: true })
      .catch(() => [])) {
      if (--remaining < 0) break;
      if (ignore.test(entry.name) || entry.isSymbolicLink()) continue;
      const file = path.join(dir, entry.name);
      if (entry.isDirectory() && level < 5) await walk(file, level + 1);
      if (entry.isFile() && supported.test(entry.name))
        candidates.push(path.relative(root, file));
    }
  }
  await walk(root, 0);
  const score = (f) =>
    /^readme\.md$/i.test(f)
      ? 0
      : /^package.json$/.test(f)
        ? 1
        : /index.html?$/.test(f)
          ? 2
          : /\.(mdx?|txt)$/.test(f)
            ? 3
            : /(page|app|home|main)\./i.test(f)
              ? 4
              : 5;
  const files = [];
  for (const f of candidates
    .sort((a, b) => score(a) - score(b) || a.length - b.length)
    .slice(0, 40)) {
    try {
      const file = path.join(root, f);
      if ((await fs.stat(file)).size > 512000) continue;
      const body = redact(await fs.readFile(file, "utf8")).trim();
      if (body && !body.includes("\0"))
        files.push({
          name: f,
          text: body.slice(0, score(f) < 4 ? 3000 : 1200),
        });
      if (files.length === 18) break;
    } catch {}
  }
  if (!files.length)
    throw Error("没有找到合适的 README、文本或源码。可手动创建产品档案。");
  let pkg = {};
  try {
    pkg = JSON.parse(files.find((x) => x.name === "package.json")?.text);
  } catch {}
  const readme = files.find((x) => /\.(mdx?|txt)$/i.test(x.name))?.text || "";
  const html = files.find((x) => /\.html?$/i.test(x.name))?.text || "";
  const desc = readme
    .split("\n")
    .find((l) => /^[\p{L}\p{N}]/u.test(l) && l.length >= 12);
  return {
    name:
      readme.match(/^#\s+(.{1,60})$/m)?.[1] ||
      String(pkg?.name || path.basename(root)),
    desc: String(pkg?.description || desc || ""),
    url: "",
    audience: "",
    files,
    seo: html,
  };
}
function safeURL(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    throw Error("请检查服务地址是否完整");
  }
  if (
    u.username ||
    u.password ||
    !(
      u.protocol === "https:" ||
      (u.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname))
    )
  )
    throw Error("请使用 HTTPS，或本机 localhost 的 HTTP 地址");
  return u;
}
function apiEndpoint(url) {
  const base = safeURL(url);
  if (base.search || base.hash)
    throw Error("请填写服务商提供的基础地址，去掉问号或井号后的内容");
  base.pathname =
    base.pathname.replace(/\/+$/, "").replace(/\/chat\/completions$/, "") +
    "/chat/completions";
  return base;
}
async function connect(config, key, prompt) {
  const { mode, url, model, cmd, args, transport, tool, field, extra } = config;
  if (mode === "api") {
    if (!model?.trim()) throw Error("请填写模型 ID");
    const endpoint = apiEndpoint(url);
    const r = await fetch(endpoint, {
      method: "POST",
      redirect: "error",
      headers: {
        "content-type": "application/json",
        ...(key ? { Authorization: "Bearer " + key } : {}),
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: prompt || "Reply OK." }],
      }),
      signal: AbortSignal.timeout(120000),
    }).catch((e) => {
      throw Error(
        e.name === "TimeoutError"
          ? "服务商响应超时，请稍后再试"
          : "无法连接服务商，请检查网络和服务地址",
      );
    });
    if (!r.ok) {
      const reason = {
        401: "密钥无效，请从服务商官网重新复制 API Key",
        402: "账户可用额度不足，请检查服务商账户余额",
        403: "当前密钥没有访问权限，请检查模型权限和服务区域",
        404: "未找到该模型或服务，请检查模型名称和服务地址",
        429: "请求过于频繁或额度不足，请稍后重试或检查账户额度",
      }[r.status];
      throw Error(
        reason ||
          (r.status >= 500
            ? "服务商暂时不可用，请稍后重试"
            : "请求失败，请检查密钥和模型设置") +
            "（" +
            r.status +
            "）",
      );
    }
    const response = await r.json().catch(() => null);
    const value = response?.choices?.[0]?.message?.content;
    if (typeof value !== "string" || !value.trim())
      throw Error("未收到模型文本，请检查接口兼容性");
    return prompt ? value : { ok: true };
  }
  if (mode !== "mcp") throw Error("请选择连接");
  const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
  const client = new Client({ name: "aiseller", version: "0.1.0" });
  let t;
  if (transport === "stdio") {
    const {
      StdioClientTransport,
    } = require("@modelcontextprotocol/sdk/client/stdio.js");
    if (!path.isAbsolute(cmd)) throw Error("请填写可信程序的绝对路径");
    const argv = JSON.parse(args || "[]");
    if (!Array.isArray(argv) || !argv.every((x) => typeof x === "string"))
      throw Error("参数须为 JSON 字符串数组");
    t = new StdioClientTransport({
      command: cmd,
      args: argv,
      stderr: "ignore",
      env: {
        PATH:
          "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:" + process.env.PATH,
        ...(key ? { MCP_API_KEY: key } : {}),
      },
    });
  } else {
    const {
      StreamableHTTPClientTransport,
    } = require("@modelcontextprotocol/sdk/client/streamableHttp.js");
    t = new StreamableHTTPClientTransport(safeURL(url), {
      requestInit: {
        redirect: "error",
        headers: key ? { Authorization: "Bearer " + key } : {},
      },
    });
  }
  try {
    await client.connect(t, { timeout: 15000 });
    let tools = [],
      cursor;
    do {
      const page = await client.listTools({ cursor }, { timeout: 15000 });
      tools.push(...page.tools);
      cursor = page.nextCursor;
    } while (cursor && tools.length < 500);
    if (!prompt)
      return {
        tools: tools.map((x) => ({ name: x.name, schema: x.inputSchema })),
      };
    const target = tools.find((x) => x.name === tool);
    if (!target || !field) throw Error("请先测试 MCP 并配置文本工具及输入字段");
    const params = { ...JSON.parse(extra || "{}"), [field]: prompt };
    for (const k of target.inputSchema.required || [])
      if (!Object.hasOwn(params, k)) throw Error("缺少工具参数 " + k);
    const result = await client.callTool(
      { name: tool, arguments: params },
      undefined,
      { timeout: 120000 },
    );
    const value = result.content
      ?.filter((x) => x.type === "text")
      .map((x) => x.text)
      .join("\n");
    if (result.isError || !value)
      throw Error("MCP 工具未成功返回文本，请检查工具与参数");
    return value;
  } finally {
    await client.close().catch(() => {});
  }
}
module.exports = { scan, connect, redact, safeURL, apiEndpoint };
