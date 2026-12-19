const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createMcpHost } = require("../desktop/mcp-host.cjs");
const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const {
  StreamableHTTPClientTransport,
} = require("@modelcontextprotocol/sdk/client/streamableHttp.js");

test("MCP setup is scoped to the current product and reports success only for approved, persisted drafts", async (t) => {
  let clip,
    link,
    approve = false,
    saved = false;
  const requests = [];
  const state = {
    current: "orbit",
    projects: [
      { id: "orbit", name: "Orbit" },
      { id: "other", name: "Other" },
    ],
  };
  const host = createMcpHost({
    workspace: () => state,
    clipboard: { writeText: (value) => (clip = value) },
    shell: { openExternal: async (url) => (link = url) },
    dialog: { showMessageBox: async () => ({ response: approve ? 1 : 0 }) },
    getWindow: () => ({
      isDestroyed: () => false,
      webContents: {
        send(channel, draft) {
          requests.push({ channel, draft });
          host.finish({ id: draft.id, saved });
        },
      },
    }),
  });
  t.after(() => host.stop());
  await assert.rejects(host.setup("json"));
  await assert.rejects(host.start("other"));
  assert.deepEqual(await host.start("orbit"), {
    enabled: true,
    connected: false,
    pid: "orbit",
  });
  await host.setup("json");
  const { url, headers } = JSON.parse(clip).mcpServers.aiseller;
  await host.setup("cursor");
  const target = new URL(link);
  assert.equal(target.protocol, "cursor:");
  assert.deepEqual(
    JSON.parse(Buffer.from(target.searchParams.get("config"), "base64")),
    { url, headers },
  );
  for (const client of ["claude", "codex"]) {
    await host.setup(client);
    assert(clip.includes(url));
    assert(clip.includes(headers.Authorization));
  }
  await host.setup("authorization");
  assert.equal(clip, headers.Authorization);
  await host.setup("url");
  assert.equal(clip, url);
  await assert.rejects(host.setup("unsupported"));
  const client = new Client({ name: "test", version: "1" });
  t.after(() => client.close());
  await client.connect(
    new StreamableHTTPClientTransport(new URL(url), {
      requestInit: { headers },
    }),
  );
  assert.equal(host.status().connected, true);
  const write = () =>
    client.callTool({
      name: "save_draft",
      arguments: { title: "Launch", body: "A post" },
    });
  assert.equal((await write()).isError, true);
  assert.equal(requests.length, 0);
  approve = true;
  assert.equal((await write()).isError, true);
  saved = true;
  assert.equal((await write()).isError, false);
  assert.equal(requests.length, 2);
  assert.equal(requests[1].channel, "mcp-draft");
  assert.equal(requests[1].draft.pid, "orbit");
  assert.equal(requests[1].draft.body, "A post");
  state.current = "other";
  assert.equal((await write()).isError, true);
  assert.equal(requests.length, 2);
  host.stop();
  await assert.rejects(host.setup("url"));
});
