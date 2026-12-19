const { test } = require("node:test");
const assert = require("node:assert/strict");
const { connect, scan, safeURL } = require("../desktop/core.cjs");
const http = require("node:http");
const fs = require("node:fs/promises"),
  os = require("node:os"),
  path = require("node:path");
async function serve(t, handler) {
  const server = http.createServer(handler);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return "http://127.0.0.1:" + server.address().port;
}
test("scan skips hidden files, credentials, symlinks and redacts secrets", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "as-"));
  t.after(() => fs.rm(dir, { recursive: true }));
  await fs.writeFile(
    path.join(dir, "README.md"),
    '# Notes\nNotes for teams\nAPI_KEY="sensitive"',
  );
  await fs.writeFile(path.join(dir, "credentials.txt"), "sensitive");
  await fs.writeFile(path.join(dir, ".env.txt"), "sensitive");
  await fs.symlink(
    path.join(dir, "credentials.txt"),
    path.join(dir, "manual.txt"),
  );
  const p = await scan(dir);
  assert.equal(p.name, "Notes");
  assert.equal(p.files.length, 1);
  assert(!JSON.stringify(p).includes("sensitive"));
  assert.throws(() => safeURL("http://example.com"));
});
test("OpenAI compatible API authentication, model and prompt", async (t) => {
  const url = await serve(t, async (req, res) => {
    let data = "";
    for await (const str of req) data += str;
    const body = JSON.parse(data);
    assert.equal(req.url, "/v1/chat/completions");
    assert.equal(req.headers.authorization, "Bearer sample");
    assert.equal(body.model, "demo");
    res.end(
      JSON.stringify({
        choices: [{ message: { content: body.messages[0].content } }],
      }),
    );
  });
  const c = { url: url + "/v1/", mode: "api", model: "demo" };
  assert.deepEqual(await connect(c, "sample"), { ok: true });
  assert.equal(await connect(c, "sample", "Draft"), "Draft");
});
test("MCP Streamable HTTP lists tools and calls with extra args", async (t) => {
  const { McpServer } = require("@modelcontextprotocol/sdk/server/mcp.js");
  const {
    StreamableHTTPServerTransport,
  } = require("@modelcontextprotocol/sdk/server/streamableHttp.js");
  const { z } = require("zod");
  const url = await serve(t, async (req, res) => {
    assert.equal(req.headers.authorization, "Bearer abc");
    const server = new McpServer({ name: "test", version: "1.0" });
    server.registerTool(
      "write",
      { inputSchema: { message: z.string(), model: z.string() } },
      async (x) => ({ content: [{ type: "text", text: x.message + x.model }] }),
    );
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    await server.connect(transport);
    await transport.handleRequest(req, res);
  });
  const c = {
    mode: "mcp",
    transport: "http",
    url,
    tool: "write",
    field: "message",
    extra: '{"model":"-test"}',
  };
  assert.equal((await connect(c, "abc")).tools[0].name, "write");
  assert.equal(await connect(c, "abc", "hello"), "hello-test");
});
