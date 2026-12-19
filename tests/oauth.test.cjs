const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const {
  authorizeSocial,
  refreshSession,
  callbackURI,
  loopback,
} = require("../desktop/oauth.cjs");
const http = require("node:http");
const localStatus = (url) =>
  new Promise((resolve, reject) => {
    http
      .get(url, { agent: false }, (res) => {
        res.resume();
        res.on("end", () => resolve(res.statusCode));
      })
      .on("error", reject);
  });

async function callback(url, before) {
  const query = new URL(url).searchParams;
  await before?.(query, url);
  const redirect = new URL(query.get("redirect_uri"));
  redirect.searchParams.set("state", "invalid");
  assert.equal(await localStatus(redirect), 400);
  redirect.searchParams.set("state", query.get("state"));
  redirect.searchParams.set("code", "mock-code");
  assert.equal(await localStatus(redirect), 200);
}
test("X, TikTok, Reddit and LinkedIn authorize with the expected native flow", async () => {
  for (const identifier of ["x", "tiktok", "reddit", "linkedin"]) {
    let challenge;
    const result = await authorizeSocial(
      {
        identifier,
        client_id: "mock-client",
        client_secret: "mock-secret",
      },
      (url) =>
        callback(url, (query) => {
          challenge = query.get("code_challenge");
          assert(query.get("state"));
          if (identifier !== "linkedin")
            assert.equal(query.get("redirect_uri"), callbackURI);
          if (identifier === "reddit")
            assert.equal(query.get("duration"), "permanent");
        }),
      async (url, options) => {
        const body = options.body;
        assert.equal(body.get("code"), "mock-code");
        if (identifier === "reddit")
          assert.equal(
            options.headers.Authorization,
            "Basic " + Buffer.from("mock-client:").toString("base64"),
          );
        else
          assert.equal(
            createHash("sha256")
              .update(body.get("code_verifier"))
              .digest(identifier === "tiktok" ? "hex" : "base64url"),
            challenge,
          );
        if (identifier === "tiktok")
          assert.equal(body.get("client_secret"), "mock-secret");
        if (identifier === "linkedin")
          assert.equal(url, "https://www.linkedin.com/oauth/v2/accessToken");
        return {
          access_token: "token",
          refresh_token: "refresh",
          expires_in: 3600,
        };
      },
    );
    assert.equal(result.oauth.clientId, "mock-client");
    assert.equal(result.token, "token");
    assert(result.oauth.expiresAt > Date.now());
  }
});
test("Mastodon generates its own application then records the user's token", async () => {
  let appRedirect;
  const result = await authorizeSocial(
    { identifier: "mastodon", target: "https://mastodon.example" },
    (url) =>
      callback(url, (query) => {
        assert.equal(query.get("redirect_uri"), appRedirect);
        assert.equal(query.get("client_id"), "instance-client");
      }),
    async (url, options) => {
      if (url.endsWith("/api/v1/apps")) {
        appRedirect = options.body.get("redirect_uris");
        return { client_id: "instance-client", client_secret: "app-secret" };
      }
      assert.equal(url, "https://mastodon.example/oauth/token");
      assert.equal(options.body.get("client_secret"), "app-secret");
      assert.equal(options.body.get("code"), "mock-code");
      return { access_token: "user-token" };
    },
  );
  assert.equal(result.token, "user-token");
});
test("expired authorizations refresh and rotate refresh tokens", async () => {
  const expired = {
    token: "old",
    oauth: {
      kind: "x",
      clientId: "client",
      refreshToken: "old-refresh",
      expiresAt: 1,
    },
  };
  const next = await refreshSession(expired, async (url, opts) => {
    assert.equal(url, "https://api.x.com/2/oauth2/token");
    assert.equal(opts.body.get("refresh_token"), "old-refresh");
    return {
      access_token: "new",
      refresh_token: "new-refresh",
      expires_in: 1000,
    };
  });
  assert.equal(next.token, "new");
  assert.equal(next.oauth.refreshToken, "new-refresh");
  assert.strictEqual(await refreshSession(next, () => assert.fail()), next);
});
test("canceling authorization releases callback listener", async () => {
  const controller = new AbortController();
  await assert.rejects(
    loopback({
      fixed: true,
      signal: controller.signal,
      authorize: async () => "https://example.org/",
      open: () => controller.abort(),
    }),
    /取消授权/,
  );
  await loopback({
    fixed: true,
    authorize: async ({ redirect, state }) =>
      "https://example.org/?" +
      new URLSearchParams({ redirect_uri: redirect, state }),
    open: callback,
  });
});
