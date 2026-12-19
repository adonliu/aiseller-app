const { test } = require("node:test");
const assert = require("node:assert/strict");
const { makeLocal } = require("../desktop/local.cjs");

function fixture(t) {
  const original = global.fetch;
  t.after(() => {
    global.fetch = original;
  });
  const db = {};
  const env = {
    read: (key) => structuredClone(db[key]),
    write: (key, v) => (db[key] = structuredClone(v)),
    encrypt: (v) => Buffer.from(v).toString("base64"),
    decrypt: (v) => Buffer.from(v, "base64").toString(),
    connect: async ({ refresh }) => ({
      identifier: "x",
      remote: "01",
      name: "@demo",
      provider: "X",
      secret: {
        token: "expired",
        oauth: {
          kind: "x",
          clientId: "test",
          expiresAt: 1,
          refreshToken: refresh,
        },
      },
    }),
  };
  const call = (action, data) => makeLocal(env).handle({ action, data });
  return { db, env, call };
}

test("Checking saved accounts persists refreshed credentials and retains product references on reconnect", async (t) => {
  const { db, env, call } = fixture(t);
  const { connectedId } = await call("add", { refresh: "first-refresh" });
  let refreshes = 0;
  let checks = 0;
  global.fetch = async (url, options) => {
    if (url === "https://api.x.com/2/oauth2/token") {
      assert.equal(options.body.get("refresh_token"), "first-refresh");
      refreshes++;
      return Response.json({
        access_token: "new-access",
        refresh_token: "new-refresh",
        expires_in: 3600,
      });
    }
    assert.equal(url, "https://api.x.com/2/users/me");
    assert.equal(options.headers.Authorization, "Bearer new-access");
    checks++;
    return Response.json({ data: { id: "01", username: "demo" } });
  };
  for (let i = 0; i < 2; i++) {
    const view = await call("verify", connectedId);
    assert.equal(view.accounts[0].canRefresh, true);
    assert.ok(view.accounts[0].checkedAt > 0);
    assert.ok(view.accounts[0].expiresAt > Date.now());
    assert.doesNotMatch(JSON.stringify(view), /new-refresh|new-access|secret/);
  }
  assert.equal(refreshes, 1);
  assert.equal(checks, 2);
  const persisted = JSON.parse(env.decrypt(db["direct-accounts"][0].secret));
  assert.equal(persisted.oauth.refreshToken, "new-refresh");
  const reconnected = await call("add", { refresh: "updated" });
  assert.equal(reconnected.connectedId, connectedId);
  assert.equal(reconnected.accounts.length, 1);
});

test("Checking a changed identity fails without marking it verified", async (t) => {
  const { db, call } = fixture(t);
  const { connectedId } = await call("add", { refresh: "first-refresh" });
  db["direct-accounts"][0].checkedAt = 1;
  global.fetch = async (url) =>
    url.endsWith("token")
      ? Response.json({ access_token: "new-access", expires_in: 3600 })
      : Response.json({ data: { id: "02", username: "other" } });
  await assert.rejects(call("verify", connectedId), /账号已改变/);
  assert.equal(db["direct-accounts"][0].checkedAt, 1);
});

test("Expired or revoked authorizations ask to reconnect and never send a post", async (t) => {
  const { call } = fixture(t);
  const { connectedId } = await call("add", { refresh: "" });
  let requests = [];
  global.fetch = async (url) => {
    requests.push(url);
    return new Response("", { status: 400 });
  };
  await assert.rejects(call("verify", connectedId), /重新连接/);
  assert.deepEqual(requests, []);
  await call("add", { refresh: "revoked" });
  await assert.rejects(call("verify", connectedId), /重新连接/);
  assert.deepEqual(requests, ["https://api.x.com/2/oauth2/token"]);
});
