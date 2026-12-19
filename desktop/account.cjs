const { tr } = require("../shared/locale.mjs");
const http = require("node:http");
const {
  randomBytes,
  createHash,
  createPublicKey,
  verify,
} = require("node:crypto");
const random = () => randomBytes(32).toString("base64url");

function siteOrigin(value, packaged) {
  if (!value) return "";
  const url = new URL(value);
  const local =
    !packaged &&
    ["localhost", "127.0.0.1"].includes(url.hostname) &&
    url.protocol === "http:";
  if ((!local && url.protocol !== "https:") || url.origin !== value)
    throw Error("官网地址配置无效");
  return url.origin;
}

function browserGrant(origin, open, language) {
  return new Promise((resolve, reject) => {
    const state = random(),
      verifier = random();
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    let redirect,
      finished = false;
    function finish(error, code) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      server.close();
      if (error) reject(error);
      else
        resolve({
          grant_type: "authorization_code",
          redirect_uri: redirect,
          code_verifier: verifier,
          code,
        });
    }
    const server = http.createServer((req, res) => {
      const url = new URL(
        "http://127.0.0.1" + (req.url?.startsWith("/") ? req.url : "/"),
      );
      const code = url.searchParams.get("code");
      if (
        finished ||
        req.method !== "GET" ||
        req.headers.host !== new URL(redirect).host ||
        url.pathname !== "/callback" ||
        url.searchParams.get("state") !== state ||
        !/^[A-Za-z0-9_-]{20,200}$/.test(code || "")
      ) {
        res.writeHead(400).end();
        return;
      }
      res
        .writeHead(200, {
          "Content-Type": "text/plain;charset=utf-8",
          "Cache-Control": "no-store",
          "Referrer-Policy": "no-referrer",
          Connection: "close",
        })
        .end(tr("请返回 AISeller 查看登录结果。"));
      finish(null, code);
    });
    const timer = setTimeout(
      () => finish(Error("登录超时，请重新登录")),
      180000,
    );
    server.once("error", () => finish(Error("无法启动本机登录回调")));
    server.listen(0, "127.0.0.1", async () => {
      redirect = "http://127.0.0.1:" + server.address().port + "/callback";
      const q = new URLSearchParams({
        redirect_uri: redirect,
        state,
        code_challenge: challenge,
        code_challenge_method: "S256",
      });
      try {
        await open(
          origin + (language === "en" ? "" : "/zh") + "/desktop-login?" + q,
        );
      } catch {
        finish(Error("无法打开系统浏览器"));
      }
    });
  });
}

function account({ origin, open, save, load, lock }) {
  let current,
    pending,
    revision = 0;
  const active = () => Boolean(current && current.exp > Date.now() / 1000);
  async function api(endpoint, body) {
    if (!origin) throw Error("尚未配置 AISeller 官网地址");
    let res;
    try {
      res = await fetch(origin + "/api/desktop/" + endpoint, {
        redirect: "error",
        signal: AbortSignal.timeout(12000),
        ...(body
          ? {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(body),
            }
          : {}),
      });
    } catch {
      throw Error("无法连接 AISeller 官网，请检查网络后重试");
    }
    const result = await res.json().catch(() => null);
    if (result?.error === "invalid_grant")
      throw Object.assign(Error("登录已失效，请重新登录"), { invalid: true });
    if (!res.ok || !result) throw Error("官网暂时无法完成登录，请稍后重试");
    return result;
  }
  function clear() {
    revision++;
    current = null;
    lock();
    save(null);
  }
  async function exchange(grant, version) {
    const result = await api("token", grant);
    const { keys } = await api("jwks");
    const [h, p, s, ...rest] = result.accessToken.split(".");
    const parse = (x) => JSON.parse(Buffer.from(x, "base64url"));
    const header = parse(h),
      claims = parse(p);
    const key = keys.find(
      (k) => k.kid === header.kid && k.kty === "EC" && k.crv === "P-256",
    );
    if (
      rest.length ||
      header.alg !== "ES256" ||
      !key ||
      !verify(
        "sha256",
        Buffer.from(h + "." + p),
        {
          key: createPublicKey({ key, format: "jwk" }),
          dsaEncoding: "ieee-p1363",
        },
        Buffer.from(s, "base64url"),
      ) ||
      claims.iss !== origin ||
      claims.aud !== "aiseller-license" ||
      !Number.isSafeInteger(claims.exp) ||
      claims.exp <= Date.now() / 1000 ||
      (claims.email_verified !== true &&
        !(claims.account_type === "username" &&
          claims.email_verified === false &&
          typeof claims.username === "string" &&
          /^[a-z0-9][a-z0-9_-]{2,31}$/.test(claims.username) &&
          claims.email === claims.username + "@accounts.aiseller.invalid" &&
          claims.pro === undefined)) ||
      !claims.sub ||
      claims.sub !== result.user?.id ||
      !result.refreshToken
    )
      throw Error("登录凭据校验失败");
    if (version !== revision) throw Error("已退出登录");
    if (grant.refresh_token !== result.refreshToken)
      save({ origin, token: result.refreshToken });
    current = claims;
    return profile();
  }
  function profile() {
    return active()
      ? {
          id: current.sub,
          email: current.account_type === "username" ? current.username : current.email,
          pro: current.pro?.active === true,
        }
      : null;
  }
  async function authenticate(interactive = false, lang = "zh") {
    if (
      active() &&
      ((!interactive && current.exp > Date.now() / 1000 + 300) || interactive)
    )
      return profile();
    if (pending) return pending;
    const version = revision;
    pending = (async () => {
      if (!origin) throw Error("尚未配置 AISeller 官网地址");
      const stored = interactive ? null : load();
      if (!interactive && stored?.origin !== origin) return null;
      const grant = interactive
        ? await browserGrant(origin, open, lang)
        : { grant_type: "refresh_token", refresh_token: stored.token };
      return exchange(grant, version);
    })();
    try {
      return await pending;
    } catch (e) {
      if (version === revision && e.invalid) clear();
      if (active()) return profile();
      throw e;
    } finally {
      pending = null;
    }
  }
  async function logout() {
    let stored;
    try {
      stored = load();
    } finally {
      clear();
    }
    if (stored?.origin === origin) {
      try {
        await api("logout", { refresh_token: stored.token });
      } catch {
        return false;
      }
    }
    return true;
  }
  return { authenticate, logout, active, profile };
}
module.exports = { account, siteOrigin };
