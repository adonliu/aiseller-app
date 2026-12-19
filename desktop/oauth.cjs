const { tr } = require("../shared/locale.mjs");
const http = require("node:http");
const { randomBytes, createHash } = require("node:crypto");

const CALLBACK_PORT = 37685;
const CALLBACK_PATH = "/oauth/callback";
const callbackURI = `http://127.0.0.1:${CALLBACK_PORT}${CALLBACK_PATH}`;
const mastodonScopes = "read:accounts write:media write:statuses";

const providers = {
  x: {
    authorize: "https://x.com/i/oauth2/authorize",
    token: "https://api.x.com/2/oauth2/token",
    scope: "tweet.read tweet.write users.read media offline.access",
    fixed: true,
  },
  linkedin: {
    authorize: "https://www.linkedin.com/oauth/native-pkce/authorization",
    token: "https://www.linkedin.com/oauth/v2/accessToken",
    scope: "openid profile w_member_social",
  },
  tiktok: {
    authorize: "https://www.tiktok.com/v2/auth/authorize/",
    token: "https://open.tiktokapis.com/v2/oauth/token/",
    scope: "user.info.basic,video.upload",
    fixed: true,
  },
  reddit: {
    authorize: "https://www.reddit.com/api/v1/authorize",
    token: "https://www.reddit.com/api/v1/access_token",
    scope: "identity submit",
    fixed: true,
  },
};

function instance(target) {
  let url;
  try {
    url = new URL(target);
  } catch {
    throw Error("请填写有效的 Mastodon HTTPS 实例地址");
  }
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw Error("请使用 Mastodon 实例的 HTTPS 根地址");
  }
  return url.origin;
}

// Resolve only callbacks matching the local listener, path and random state.
// A browser is always opened by the caller for the user's authorization.
async function loopback({ fixed, open, authorize, signal }) {
  const server = http.createServer();
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  let timer, rejectPending;
  const abort = () => rejectPending?.(Error("已取消授权"));
  try {
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(fixed ? CALLBACK_PORT : 0, "127.0.0.1", resolve);
    }).catch(() => {
      throw Error("无法开启本机授权回调，请稍后重试");
    });
    const path = fixed ? CALLBACK_PATH : "/";
    const redirect = `http://127.0.0.1:${server.address().port}${path}`;
    const context = { redirect, state, verifier };
    const url = await authorize(context);
    if (signal?.aborted) throw Error("已取消授权");
    const code = await new Promise((resolve, reject) => {
      rejectPending = reject;
      signal?.addEventListener("abort", abort, { once: true });
      timer = setTimeout(
        () => reject(Error("授权等待超时，可稍后继续")),
        300000,
      );
      server.on("request", (req, res) => {
        const headers = {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-store",
        };
        let u;
        try {
          u = new URL(req.url, redirect);
        } catch {}
        if (
          req.method !== "GET" ||
          !u ||
          u.origin !== new URL(redirect).origin ||
          u.pathname !== path ||
          u.searchParams.get("state") !== state
        ) {
          res.writeHead(400, headers);
          res.end("Invalid authorization callback");
          return;
        }
        const value = u.searchParams.get("code");
        res.writeHead(200, headers);
        res.end(
          value
            ? tr("已收到授权，请返回 AISeller。可以关闭此页面。")
            : tr("授权未完成，请返回 AISeller。"),
        );
        value && !u.searchParams.has("error")
          ? resolve(value)
          : reject(Error("未完成平台授权"));
      });
      Promise.resolve()
        .then(() => open(url))
        .catch(() => reject(Error("无法打开浏览器")));
    });
    return { ...context, code };
  } finally {
    signal?.removeEventListener("abort", abort);
    clearTimeout(timer);
    server.close();
    server.closeAllConnections();
  }
}

function tokenRequest(kind, fields, clientId, clientSecret) {
  const body = new URLSearchParams(fields);
  const headers = { Accept: "application/json" };
  if (kind === "reddit") {
    headers.Authorization =
      "Basic " + Buffer.from(clientId + ":").toString("base64");
    headers["User-Agent"] = "desktop:com.aiseller.desktop:v0.6.0";
  } else if (kind === "tiktok") {
    body.set("client_key", clientId);
    body.set("client_secret", clientSecret);
  } else {
    body.set("client_id", clientId);
  }
  return { method: "POST", headers, body };
}

function validateToken(result) {
  if (!result?.access_token) throw Error("未收到平台访问令牌，请检查应用权限");
  return result;
}
function verifyGrantedScopes(kind, result) {
  if (typeof result.scope !== "string" || !result.scope.trim()) return;
  const granted = new Set(result.scope.split(/[ ,]+/));
  if (granted.has("media.write")) granted.add("media");
  const required = providers[kind].scope
    .split(/[ ,]+/)
    .filter((scope) => scope !== "offline.access");
  if (required.some((scope) => !granted.has(scope)))
    throw Error("平台未授予全部所需权限，请在浏览器重新授权");
}
function sessionDetails(kind, config, result) {
  return {
    kind,
    clientId: config.client_id,
    ...(kind === "tiktok" ? { clientSecret: config.client_secret } : {}),
    refreshToken: result.refresh_token || "",
    expiresAt:
      Number(result.expires_in) > 0
        ? Date.now() + Number(result.expires_in) * 1000
        : 0,
  };
}

async function authorizeSocial(input, open, json, signal) {
  const kind = input.identifier;
  if (kind === "mastodon") {
    const base = instance(input.target);
    let application;
    const result = await loopback({
      open,
      signal,
      authorize: async ({ redirect, state }) => {
        application = await json(base + "/api/v1/apps", {
          method: "POST",
          body: new URLSearchParams({
            client_name: "AISeller",
            redirect_uris: redirect,
            scopes: mastodonScopes,
          }),
        });
        if (!application.client_id || !application.client_secret)
          throw Error("实例未能创建授权应用");
        return (
          base +
          "/oauth/authorize?" +
          new URLSearchParams({
            response_type: "code",
            client_id: application.client_id,
            redirect_uri: redirect,
            scope: mastodonScopes,
            state,
          })
        );
      },
    });
    const tokens = validateToken(
      await json(base + "/oauth/token", {
        method: "POST",
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code: result.code,
          redirect_uri: result.redirect,
          client_id: application.client_id,
          client_secret: application.client_secret,
          scope: mastodonScopes,
        }),
      }),
    );
    return { token: tokens.access_token };
  }
  const spec = providers[kind];
  if (!spec) throw Error("此渠道需要手动提供授权凭据");
  if (
    !input.client_id?.trim() ||
    (kind === "tiktok" && !input.client_secret?.trim())
  )
    throw Error("请填写开发者应用凭据");
  const result = await loopback({
    fixed: spec.fixed,
    open,
    signal,
    authorize: ({ redirect, state, verifier }) => {
      const params = new URLSearchParams({
        response_type: "code",
        [kind === "tiktok" ? "client_key" : "client_id"]: input.client_id,
        redirect_uri: redirect,
        state,
        scope: spec.scope,
      });
      if (kind === "reddit") params.set("duration", "permanent");
      else {
        params.set(
          "code_challenge",
          createHash("sha256")
            .update(verifier)
            .digest(kind === "tiktok" ? "hex" : "base64url"),
        );
        params.set("code_challenge_method", "S256");
      }
      return spec.authorize + "?" + params;
    },
  });
  const fields = {
    grant_type: "authorization_code",
    code: result.code,
    redirect_uri: result.redirect,
  };
  if (kind !== "reddit") fields.code_verifier = result.verifier;
  const tokens = validateToken(
    await json(
      spec.token,
      tokenRequest(kind, fields, input.client_id, input.client_secret),
    ),
  );
  verifyGrantedScopes(kind, tokens);
  if (kind === "x" && !tokens.refresh_token)
    throw Error("X 未授予离线访问权限，请重新授权");
  return {
    token: tokens.access_token,
    oauth: sessionDetails(kind, input, tokens),
  };
}

async function refreshSession(secret, json) {
  const session = secret.oauth;
  if (!session || !session.expiresAt || session.expiresAt > Date.now() + 60000)
    return secret;
  const spec = providers[session.kind];
  if (!spec || !session.refreshToken)
    throw Error("授权即将到期，请在渠道账号中重新连接");
  const tokens = validateToken(
    await json(
      spec.token,
      tokenRequest(
        session.kind,
        { grant_type: "refresh_token", refresh_token: session.refreshToken },
        session.clientId,
        session.clientSecret,
      ),
    ),
  );
  return {
    ...secret,
    token: tokens.access_token,
    oauth: {
      ...session,
      refreshToken: tokens.refresh_token || session.refreshToken,
      expiresAt: Date.now() + (Number(tokens.expires_in) || 1800) * 1000,
    },
  };
}

module.exports = { authorizeSocial, refreshSession, loopback, callbackURI };
