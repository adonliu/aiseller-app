const { tr } = require("../shared/locale.mjs");
const http = require("node:http");
const { once } = require("node:events");
const { randomBytes, timingSafeEqual } = require("node:crypto");

const publicFields = [
  "name",
  "desc",
  "audience",
  "url",
  "voice",
  "cta",
  "market",
];
const reply = (text, isError = false) => ({
  content: [{ type: "text", text }],
  isError,
});

async function serve(req, res, session, project, saveDraft) {
  const { host, token, pid } = session;
  const origin = req.headers.origin;
  if (
    req.headers.host !== host ||
    (origin !== undefined && origin !== "http://" + host)
  )
    return res.writeHead(403).end();
  if (req.url !== "/mcp") return res.writeHead(404).end();
  const provided = Buffer.from(req.headers.authorization || "");
  const expected = Buffer.from("Bearer " + token);
  if (
    provided.length !== expected.length ||
    !timingSafeEqual(provided, expected)
  )
    return res.writeHead(401, { "WWW-Authenticate": "Bearer" }).end();
  if (req.method !== "POST") return res.writeHead(405, { Allow: "POST" }).end();

  // One transport and server per request. No client can change the product grant.
  const { McpServer } = require("@modelcontextprotocol/sdk/server/mcp.js");
  const {
    StreamableHTTPServerTransport,
  } = require("@modelcontextprotocol/sdk/server/streamableHttp.js");
  const { z } = require("zod");
  const server = new McpServer({ name: "AISeller", version: "1.0" });
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
    maxRequestBodySize: 128 * 1024,
  });
  res.once("finish", () => {
    if (server.server.getClientVersion()) session.connected = true;
  });
  res.once("close", () => server.close().catch(() => {}));
  server.registerTool(
    "get_product",
    {
      description: tr("读取用户在 AISeller 中授权的单款产品的公开档案。"),
      inputSchema: z.strictObject({}),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => {
      session.connected = true;
      const p = project();
      if (!p) return reply(tr("产品已删除或授权已关闭"), true);
      const info = {};
      for (const key of publicFields)
        if (typeof p[key] === "string") info[key] = p[key];
      return reply(JSON.stringify(info));
    },
  );
  server.registerTool(
    "save_draft",
    {
      description: tr(
        "请用户在 AISeller 中确认并保存一份新草稿。不会发布内容。",
      ),
      inputSchema: z.strictObject({
        title: z.string().trim().min(1).max(200),
        body: z.string().trim().min(1).max(30000),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: false,
      },
    },
    async ({ title, body }) => {
      session.connected = true;
      if (!project()) return reply(tr("产品已删除或授权已关闭"), true);
      if (session.pending) return reply(tr("请先处理上一份草稿"), true);
      session.pending = true;
      try {
        if ((await saveDraft({ pid, title, body })) !== false)
          return reply(tr("已保存为草稿，未发布"));
      } catch {
        // Do not expose local exceptions or paths to a client.
      } finally {
        session.pending = false;
      }
      return reply(tr("草稿未保存，请在 AISeller 中检查"), true);
    },
  );
  await server.connect(transport);
  await transport.handleRequest(req, res);
}

function createMcpBridge({ getProject, saveDraft }) {
  let active;
  let generation = 0;
  function status() {
    if (!active) return { enabled: false };
    const { pid, host, token, connected } = active;
    return {
      enabled: true,
      pid,
      url: "http://" + host + "/mcp",
      token,
      connected,
    };
  }
  function stop() {
    generation++;
    const previous = active;
    active = null;
    previous?.server.close();
    previous?.server.closeAllConnections();
    return status();
  }
  async function start(pid) {
    if (!pid || !getProject(pid)) throw Error(tr("请先选择要授权的产品"));
    stop();
    const attempt = generation;
    const session = {
      pid,
      token: randomBytes(32).toString("base64url"),
      connected: false,
    };
    const project = () => {
      try {
        return active === session && getProject(pid);
      } catch {
        return null;
      }
    };
    const server = http.createServer((req, res) => {
      if (active !== session) return res.writeHead(403).end();
      serve(req, res, session, project, saveDraft).catch(() => {
        if (!res.headersSent) res.writeHead(500);
        res.end();
      });
    });
    server.listen(0, "127.0.0.1");
    try {
      await once(server, "listening");
    } catch (err) {
      if (err.code === "EPERM" || err.code === "EACCES")
        throw Error(tr("无法开启本机连接，请检查系统权限后重试"));
      throw Error(tr("本机连接暂时无法开启，请稍后重试"));
    }
    if (attempt !== generation) {
      server.close();
      throw Error(tr("授权已取消"));
    }
    session.host = "127.0.0.1:" + server.address().port;
    session.server = server;
    active = session;
    return status();
  }
  return { start, stop, status };
}

module.exports = { createMcpBridge };
