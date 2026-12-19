const { connectSocial, deliverSocial } = require("./social.cjs");
const fs = require("node:fs");
const { createHash } = require("node:crypto");
const { authorizeSocial, refreshSession, loopback } = require("./oauth.cjs");
const { setTimeout: delay } = require("node:timers/promises");
const youtube = "https://www.googleapis.com/youtube/v3";
const tokenURL = "https://oauth2.googleapis.com/token";
const names = {
  telegram: "Telegram",
  discord: "Discord",
  mastodon: "Mastodon",
  youtube: "YouTube",
};
const auth = (token) => ({ Authorization: "Bearer " + token });
const post = (body) => ({ method: "POST", body });
async function request(url, options = {}) {
  let r;
  try {
    r = await fetch(url, {
      signal: AbortSignal.timeout(600000),
      redirect: "error",
      ...options,
    });
  } catch {
    throw Error("连接平台失败或超时，请检查网络");
  }
  if (!r.ok)
    throw Error(
      "平台 HTTP " +
        r.status +
        (r.status === 401 ||
        (r.status === 400 &&
          options?.body instanceof URLSearchParams &&
          options.body.get("grant_type") === "refresh_token")
          ? " · 授权已失效或被拒绝，请在渠道账号中重新连接"
          : r.status === 403
            ? " · 请检查授权与发布权限"
            : r.status === 413
              ? " · 文件过大"
              : r.status === 429
                ? " · 超出频率限制"
                : ""),
    );
  return r;
}
async function json(url, options) {
  const r = await request(url, options);
  try {
    return await r.json();
  } catch {
    throw Error("平台未返回有效回执");
  }
}
async function oauth(
  { client_id, client_secret, email },
  open,
  signal,
  analytics = false,
) {
  if (!client_id.endsWith(".apps.googleusercontent.com") || !client_secret)
    throw Error("请使用 Google 桌面应用的 OAuth 客户端");
  const result = await loopback({
    open,
    signal,
    authorize: ({ redirect, state, verifier }) => {
      const query = new URLSearchParams({
        client_id,
        redirect_uri: redirect,
        response_type: "code",
        access_type: "offline",
        prompt: "consent select_account",
        state,
        code_challenge_method: "S256",
        code_challenge: createHash("sha256")
          .update(verifier)
          .digest("base64url"),
        scope: analytics
          ? "https://www.googleapis.com/auth/analytics.readonly"
          : "https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly",
      });
      if (email) query.set("login_hint", email);
      return "https://accounts.google.com/o/oauth2/v2/auth?" + query;
    },
  });
  return json(
    tokenURL,
    post(
      new URLSearchParams({
        client_id,
        client_secret,
        code: result.code,
        redirect_uri: result.redirect,
        code_verifier: result.verifier,
        grant_type: "authorization_code",
      }),
    ),
  );
}
async function channel(token) {
  const data = await json(youtube + "/channels?part=snippet&mine=true", {
    headers: auth(token),
  });
  if (data.items?.length !== 1)
    throw Error("请选择一个已开通 YouTube 的频道授权");
  return data.items[0];
}
async function connectDirect(input, open, signal) {
  let session;
  if (input.authorization === "browser" && input.identifier !== "youtube") {
    session = await authorizeSocial(input, open, json, signal);
    input = { ...input, token: session.token };
  }
  const {
    identifier,
    token = "",
    target = "",
    client_id = "",
    client_secret = "",
  } = input;
  let remote, name, secret, maxLength;
  if (identifier === "youtube") {
    const t = await oauth(
      { client_id, client_secret, email: input.email },
      open,
      signal,
    );
    if (!t.refresh_token) throw Error("未获得离线授权，请重新授权");
    const c = await channel(t.access_token);
    remote = c.id;
    name = c.snippet.title;
    secret = { client_id, client_secret, refresh_token: t.refresh_token };
  } else if (identifier === "telegram") {
    if (!/^\d+:[\w-]+$/.test(token)) throw Error("无效 Bot Token");
    const base = "https://api.telegram.org/bot" + token;
    const chat = (
      await json(
        base + "/getChat",
        post(new URLSearchParams({ chat_id: target })),
      )
    ).result;
    if (chat?.type !== "channel")
      throw Error("请输入 Telegram 频道 ID 或 @频道名");
    const me = (await json(base + "/getMe")).result;
    const member = (
      await json(
        base + "/getChatMember",
        post(new URLSearchParams({ chat_id: chat.id, user_id: me.id })),
      )
    ).result;
    if (!member?.can_post_messages)
      throw Error("请将机器人设为有发布权限的频道管理员");
    remote = String(chat.id);
    name = chat.title;
    secret = { token };
  } else if (identifier === "discord") {
    if (!/^https:\/\/discord\.com\/api\/webhooks\/\d+\/[\w.-]+$/.test(token))
      throw Error("请使用 Discord 官方频道的 Webhook URL");
    const hook = await json(token);
    if (!hook.channel_id) throw Error("无法确认频道");
    remote = hook.channel_id;
    name = hook.name + " · " + remote;
    secret = { token };
  } else if (identifier === "mastodon") {
    const u = new URL(target);
    if (u.protocol !== "https:" || u.username || u.password)
      throw Error("请填写 HTTPS 实例地址");
    const base = u.origin;
    const account = await json(base + "/api/v1/accounts/verify_credentials", {
      headers: auth(token),
    });
    const info = await json(base + "/api/v2/instance");
    maxLength = info.configuration?.statuses?.max_characters;
    remote = base + "/" + account.id;
    name = "@" + account.username + "@" + u.host;
    secret = {
      base,
      token,
      maxBytes: info.configuration?.media_attachments?.video_size_limit,
    };
  } else {
    const entry = await connectSocial(input, json);
    if (session?.oauth) entry.secret.oauth = session.oauth;
    return entry;
  }
  if (!remote || !name) throw Error("无法验证账号");
  return {
    identifier,
    provider: names[identifier],
    remote,
    name,
    secret,
    maxLength,
  };
}
async function youtubeSession(a) {
  const t = await json(
    tokenURL,
    post(new URLSearchParams({ ...a.secret, grant_type: "refresh_token" })),
  );
  if (!t.access_token || (await channel(t.access_token)).id !== a.remote)
    throw Error("频道已改变，请重新授权");
  return auth(t.access_token);
}

// Check the saved identity without sending a post or starting a new OAuth flow.
async function checkConnection(a) {
  if (a.manual) throw Error("官网提交档案没有发布授权");
  if (a.identifier === "youtube") {
    await youtubeSession(a);
    return;
  }
  const { token, target, username, base } = a.secret;
  const checked = await connectDirect({
    identifier: a.identifier,
    token,
    target:
      a.identifier === "telegram"
        ? a.remote
        : a.identifier === "mastodon"
          ? base
          : target,
    username,
  });
  if (String(checked.remote) !== String(a.remote))
    throw Error("当前授权对应的账号已改变，请重新连接原账号");
}
async function deliver(a, r, file, jobId, mark) {
  const s = a.secret;
  const video = file ? await fs.openAsBlob(file, { type: "video/mp4" }) : null;
  if (!Object.hasOwn(names, a.identifier))
    return deliverSocial(a, r, video, mark, { request, json });
  if (a.identifier === "youtube") {
    const headers = await youtubeSession(a);
    const meta = r.settings;
    const status = {
      privacyStatus: meta.type,
      containsSyntheticMedia: meta.made_with_ai,
    };
    if (meta.selfDeclaredMadeForKids)
      status.selfDeclaredMadeForKids = meta.selfDeclaredMadeForKids === "yes";
    const init = await request(
      "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
      {
        headers: {
          ...headers,
          "Content-Type": "application/json",
          "X-Upload-Content-Type": "video/mp4",
          "X-Upload-Content-Length": String(video.size),
        },
        ...post(
          JSON.stringify({
            snippet: { title: meta.title, description: r.content },
            status,
          }),
        ),
      },
    );
    const u = new URL(init.headers.get("location"));
    if (u.protocol !== "https:" || !u.hostname.endsWith(".googleapis.com"))
      throw Error("上传地址异常");
    mark();
    const v = await json(u, {
      method: "PUT",
      headers: { ...headers, "Content-Type": "video/mp4" },
      body: video,
    });
    if (!v.id) throw Error("缺少视频 ID");
    return { state: "UPLOADED", url: "https://youtu.be/" + v.id };
  }
  const form = new FormData();
  if (a.identifier === "telegram") {
    if (video?.size > 50000000) throw Error("视频超过 50 MB");
    if (video) form.set("video", video, "video.mp4");
    form.set("chat_id", a.remote);
    form.set(video ? "caption" : "text", r.content);
    if (video) form.set("supports_streaming", "true");
    mark();
    const res = await json(
      "https://api.telegram.org/bot" +
        s.token +
        (video ? "/sendVideo" : "/sendMessage"),
      post(form),
    );
    if (!res.ok || !res.result?.message_id) throw Error("未收到频道消息回执");
    return {
      state: "PUBLISHED",
      url: res.result.chat?.username
        ? "https://t.me/" +
          res.result.chat.username +
          "/" +
          res.result.message_id
        : "",
    };
  }
  if (a.identifier === "discord") {
    const hook = await json(s.token);
    if (hook.channel_id !== a.remote) throw Error("Webhook 所属频道已改变");
    if (video) form.set("files[0]", video, "video.mp4");
    form.set(
      "payload_json",
      JSON.stringify({ content: r.content, allowed_mentions: { parse: [] } }),
    );
    mark();
    const res = await json(s.token + "?wait=true", post(form));
    if (!res.id) throw Error("未收到频道消息回执");
    return {
      state: "PUBLISHED",
      url:
        "https://discord.com/channels/" +
        hook.guild_id +
        "/" +
        a.remote +
        "/" +
        res.id,
    };
  }
  if (a.identifier !== "mastodon") throw Error("不支持此账号");
  if (video && s.maxBytes && video.size > s.maxBytes)
    throw Error("视频超出实例上传限制");
  const headers = auth(s.token);
  let media;
  if (video) {
    form.set("file", video, "video.mp4");
    media = await json(s.base + "/api/v2/media", { headers, ...post(form) });
    for (let i = 0; i < 45 && !media.url; i++) {
      await delay(2000);
      media = await json(
        s.base + "/api/v1/media/" + encodeURIComponent(media.id),
        { headers },
      );
    }
    if (!media.url) throw Error("媒体尚未处理完成");
  }
  mark();
  const result = await json(s.base + "/api/v1/statuses", {
    headers: { ...headers, "Idempotency-Key": jobId + "-" + a.id },
    ...post(
      new URLSearchParams({
        status: r.content,
        ...(video ? { "media_ids[]": media.id } : {}),
        visibility: "public",
      }),
    ),
  });
  if (!result.id) throw Error("未收到帖子回执");
  return { state: "PUBLISHED", url: result.url };
}
module.exports = {
  analyticsOAuth: (client, open, signal) => oauth(client, open, signal, true),
  refreshCredential: (s) => refreshSession(s, json),
  connectDirect,
  checkConnection,
  deliver,
  refreshTikTok: (a, id) => require("./social.cjs").refreshTikTok(a, id, json),
};
