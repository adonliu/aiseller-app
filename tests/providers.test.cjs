const { test } = require("node:test");
const assert = require("node:assert/strict");
const { connect } = require("../desktop/core.cjs");

test("API presets use distinct secure endpoints and send the selected model", async (t) => {
  const { providers } = await import("../src/providers.mjs");
  assert.equal(new Set(providers.map((p) => p.id)).size, providers.length);
  assert.equal(new Set(providers.map((p) => p.url)).size, providers.length);
  const requests = [];
  t.mock.method(global, "fetch", async (endpoint, options) => {
    requests.push({ endpoint, options });
    return Response.json({ choices: [{ message: { content: "ok" } }] });
  });
  for (const { id, url, keyUrl, model } of providers) {
    assert.equal(new URL(keyUrl).protocol, "https:");
    assert.equal(new URL(url).protocol, "https:");
    assert(model.trim());
    const key = "dummy-" + id;
    await connect({ mode: "api", url, model }, key);
    const { endpoint, options } = requests.at(-1);
    assert.equal(endpoint.href, url + "/chat/completions");
    assert.equal(options.headers.Authorization, "Bearer " + key);
    assert.equal(JSON.parse(options.body).model, model);
  }
});

test("API failures explain how to recover without exposing service responses", async (t) => {
  const c = {
    mode: "api",
    model: "sample",
    url: "https://example.org/v1/chat/completions/",
  };
  const error = "secret-from-response";
  let status;
  t.mock.method(global, "fetch", async (endpoint) => {
    assert.equal(endpoint.pathname, "/v1/chat/completions");
    return new Response(error, { status });
  });
  for (const [code, hint] of [
    [401, "密钥"],
    [429, "额度"],
    [404, "模型"],
    [500, "稍后重试"],
    [200, "未收到模型文本"],
  ]) {
    status = code;
    await assert.rejects(
      connect(c, "sample-key"),
      (e) => e.message.includes(hint) && !e.message.includes(error),
    );
  }
  await assert.rejects(
    connect({ ...c, url: "http://example.org/v1" }, "sample-key"),
    /HTTPS/,
  );
});
