const { test } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const {
  StreamableHTTPClientTransport,
} = require("@modelcontextprotocol/sdk/client/streamableHttp.js");
const { createMcpBridge } = require("../desktop/mcp-server.cjs");

function setup(t, saveDraft) {
  const projects = {
    a: {
      id: "a",
      name: "Orbit",
      desc: "Screen demos",
      audience: "Developers",
      url: "https://example.com",
      voice: "Warm",
      cta: "Try it",
      market: "英国 · 英语",
      files: [{ text: "private files" }],
      seo: "private HTML",
      directIds: ["private account"],
      secret: "secret",
    },
    b: { name: "Unrelated" },
  };
  const bridge = createMcpBridge({
    getProject: (id) => projects[id],
    saveDraft,
  });
  t.after(() => bridge.stop());
  return { bridge, projects };
}

async function connect(t, { url, token }) {
  const client = new Client({ name: "test", version: "1.0" });
  t.after(() => client.close());
  await client.connect(
    new StreamableHTTPClientTransport(new URL(url), {
      requestInit: { headers: { Authorization: "Bearer " + token } },
    }),
  );
  return client;
}

function request(url, headers, body = "{}") {
  return new Promise((resolve, reject) => {
    const req = http.request(
      url,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          ...headers,
        },
      },
      (res) => {
        res.resume();
        resolve(res.statusCode);
      },
    );
    req.on("error", reject);
    req.end(body);
  });
}

test("MCP shares only the selected product and requests confirmation for new drafts", async (t) => {
  const saved = [];
  const { bridge, projects } = setup(t, async (draft) => {
    saved.push(draft);
  });
  assert.deepEqual(bridge.status(), { enabled: false });
  await assert.rejects(bridge.start("missing"));
  const session = await bridge.start("a");
  assert.equal(session.connected, false);
  assert.equal(new URL(session.url).hostname, "127.0.0.1");
  assert.equal(new URL(session.url).pathname, "/mcp");
  assert(!session.url.includes(session.token));
  const client = await connect(t, session);
  assert.equal(bridge.status().connected, true);
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((x) => x.name).sort(), [
    "get_product",
    "save_draft",
  ]);
  const read = () => client.callTool({ name: "get_product" });
  const data = JSON.parse((await read()).content[0].text);
  assert.deepEqual(data, {
    name: "Orbit",
    desc: "Screen demos",
    audience: "Developers",
    url: "https://example.com",
    voice: "Warm",
    cta: "Try it",
    market: "英国 · 英语",
  });
  projects.a.name = "Orbit 2";
  assert.equal(JSON.parse((await read()).content[0].text).name, "Orbit 2");
  const write = (args) =>
    client.callTool({ name: "save_draft", arguments: args });
  const draft = { title: "Launch", body: "Hello" };
  for (const args of [
    { ...draft, pid: "b" },
    { ...draft, title: " " },
    { ...draft, body: "x".repeat(30001) },
  ])
    assert.equal((await write(args)).isError, true);
  assert.equal((await write(draft)).isError, false);
  assert.deepEqual(saved, [{ pid: "a", ...draft }]);
  delete projects.a;
  assert.equal((await read()).isError, true);
  assert.equal((await write(draft)).isError, true);
  assert.equal(saved.length, 1);
});

test("MCP rejects unauthenticated, oversized and foreign-origin requests, then revokes access", async (t) => {
  const { bridge } = setup(t);
  const { url, token } = await bridge.start("a");
  const auth = { Authorization: "Bearer " + token };
  assert.equal(await request(url, {}), 401);
  assert.equal(await request(url, { Authorization: "Bearer wrong" }), 401);
  assert.equal(
    await request(url, { ...auth, Origin: "https://example.com" }),
    403,
  );
  assert.equal(await request(url, { ...auth, Host: "example.com" }), 403);
  assert.equal(await request(url + "?other", auth), 404);
  assert.equal(await request(url, auth, "x".repeat(132000)), 413);
  assert.equal(bridge.status().connected, false);
  bridge.stop();
  assert.deepEqual(bridge.status(), { enabled: false });
  await assert.rejects(request(url, auth));
  const second = await bridge.start("b");
  assert.notEqual(second.token, token);
  assert.equal(await request(second.url, auth), 401);
  const pending = bridge.start("a");
  bridge.stop();
  await assert.rejects(pending);
  assert.deepEqual(bridge.status(), { enabled: false });
});

test("MCP does not report unapproved drafts as saved or leak internal errors", async (t) => {
  let attempts = 0;
  const { bridge } = setup(t, async () => {
    if (++attempts === 1) throw Error("private path");
    return false;
  });
  const client = await connect(t, await bridge.start("a"));
  for (let i = 0; i < 2; i++) {
    const r = await client.callTool({
      name: "save_draft",
      arguments: { title: "Try it", body: "Hello" },
    });
    assert.equal(r.isError, true);
    assert.doesNotMatch(r.content[0].text, /private path/);
  }
  assert.equal(attempts, 2);
});
