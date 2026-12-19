// Provider credentials stay in the main process. Do not forward bearer tokens
// from a platform API to upload URLs (the Meta uploader is separately pinned).
const sites = require("../shared/platforms.json");
const { setTimeout: wait } = require("node:timers/promises");
const graph = "https://graph.facebook.com/v25.0";
const threads = "https://graph.threads.net/v1.0";
const xapi = "https://api.x.com/2";
const linkedin = "https://api.linkedin.com";
const bsky = "https://bsky.social/xrpc/";
const videoService = "https://video.bsky.app/xrpc/app.bsky.video.";
const tt = "https://open.tiktokapis.com/v2";
const reddit = "https://oauth.reddit.com";
const dev = "https://dev.to/api";
const auth = (token) => ({ Authorization: "Bearer " + token });
const enc = encodeURIComponent;
const post = (headers, body) => ({
  headers: { ...headers, "Content-Type": "application/json" },
  method: "POST",
  body: JSON.stringify(body),
});
const form = (headers, fields) => ({
  headers,
  method: "POST",
  body: new URLSearchParams(fields),
});
const check = (x, msg = "平台未返回有效回执，请先到平台核实") => {
  if (!x) throw Error(msg);
  return x;
};
function uploadURL(str, allowed, subdomains = false) {
  let u;
  try {
    u = new URL(str);
  } catch {
    throw Error("无效上传地址");
  }
  check(
    u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.port &&
      (u.hostname === allowed ||
        (subdomains && u.hostname.endsWith("." + allowed))),
    "平台返回了非预期上传地址",
  );
  return u.href;
}
function published(id, url = "") {
  return { state: "PUBLISHED", postId: String(check(id)), url };
}
const asData = (res) => {
  check(
    res.error?.code === "ok" && res.data,
    "TikTok 未接受请求，请核对用户授权、上传额度和应用状态",
  );
  return res.data;
};
function redditHeaders(s) {
  return {
    ...auth(s.token),
    "User-Agent":
      "desktop:com.aiseller.desktop:v0.5.0 (by /u/" + s.username + ")",
  };
}
function devHeaders(s) {
  return {
    "api-key": s.token,
    "User-Agent": "AISeller/0.5.0",
    Accept: "application/vnd.forem.api-v1+json",
  };
}
async function identity(kind, s, json) {
  const headers = auth(s.token);
  switch (kind) {
    case "x": {
      const { data } = await json(xapi + "/users/me", { headers });
      return { remote: data?.id, name: data?.username && "@" + data.username };
    }
    case "linkedin": {
      const r = await json(linkedin + "/v2/userinfo", { headers });
      return { remote: r.sub, name: r.name || r.given_name || r.sub };
    }
    case "facebook":
    case "instagram": {
      const ig = kind === "instagram";
      const r = await json(
        graph +
          "/me?fields=" +
          enc(
            ig
              ? "id,name,instagram_business_account{id,username}"
              : "id,name,category",
          ),
        { headers },
      );
      if (ig) {
        const a = r.instagram_business_account;
        check(a?.id, "该 Facebook 主页没有可用的 Instagram 专业账号");
        return { remote: a.id, name: a.username ? "@" + a.username : r.name };
      }
      check(r.category, "请使用 Facebook 主页访问令牌");
      return { remote: r.id, name: r.name };
    }
    case "threads": {
      const r = await json(threads + "/me?fields=id,username", { headers });
      return { remote: r.id, name: r.username && "@" + r.username };
    }
    case "bluesky": {
      const session = await json(
        bsky + "com.atproto.server.createSession",
        post({}, { identifier: s.target, password: s.token }),
      );
      check(
        session.accessJwt && session.did,
        "Bluesky 登录失败，请使用应用密码",
      );
      return { remote: session.did, name: "@" + session.handle, session };
    }
    case "tiktok": {
      const r = asData(
        await json(tt + "/user/info/?fields=open_id,display_name", { headers }),
      ).user;
      return { remote: r?.open_id, name: r?.display_name };
    }
    case "devto": {
      const r = await json(dev + "/users/me", { headers: devHeaders(s) });
      return { remote: r.id, name: r.username && "@" + r.username };
    }
    case "reddit": {
      const r = await json(reddit + "/api/v1/me", {
        headers: redditHeaders(s),
      });
      check(
        r.id && r.name?.toLowerCase() === s.username.toLowerCase(),
        "授权账号和填入的 Reddit 用户名不一致",
      );
      return {
        remote: r.id + "/" + s.target.toLowerCase(),
        name: "u/" + r.name + " → r/" + s.target,
      };
    }
    default:
      throw Error("不支持此渠道");
  }
}
async function connectSocial(
  { identifier, token = "", target = "", username = "" },
  json,
) {
  const spec = Object.hasOwn(sites, identifier) && sites[identifier];
  check(spec, "不支持此渠道");
  target = target.trim();
  if (spec.mode === "manual") {
    check(target && target.length <= 70, "请给本地提交档案填写账号备注");
    return {
      identifier,
      provider: spec.name,
      remote: target.toLowerCase(),
      name: target,
      manual: true,
      secret: null,
    };
  }
  check(token.trim() && !/[\r\n]/.test(token), "请填写有效的授权凭据");
  if (identifier === "reddit") {
    target = target.replace(/^\/?r\//i, "");
    username = username.replace(/^\/?u\//i, "");
    check(
      /^[a-zA-Z0-9_]{2,30}$/.test(target) &&
        /^[a-zA-Z0-9_-]{2,32}$/.test(username),
      "请检查社区名和用户名",
    );
  }
  if (identifier === "bluesky") {
    target = target.replace(/^@/, "");
    check(
      target && /^[a-z0-9]{4}(-[a-z0-9]{4}){3}$/i.test(token),
      "请使用 Bluesky 应用密码，不要填写登录密码",
    );
  }
  const secret = { token: token.trim(), target, username };
  const { remote, name } = await identity(identifier, secret, json);
  check(remote && name, "没有取得有效账号信息，请核对令牌及授权范围");
  return {
    identifier,
    provider: spec.name,
    remote: String(remote),
    name,
    secret,
  };
}
async function xPost(ctx) {
  const { headers, json, video, mark, text } = ctx;
  const body = { text };
  if (video) {
    const base = xapi + "/media/upload";
    const { data } = await json(
      base + "/initialize",
      post(headers, {
        media_type: "video/mp4",
        media_category: "tweet_video",
        total_bytes: video.size,
      }),
    );
    const id = check(data?.id);
    const path = base + "/" + enc(id);
    const size = 4 * 1024 * 1024;
    for (let i = 0; i * size < video.size; i++) {
      const payload = new FormData();
      payload.append("segment_index", String(i));
      payload.append(
        "media",
        video.slice(i * size, (i + 1) * size, "video/mp4"),
        "part.mp4",
      );
      await ctx.request(path + "/append", {
        headers,
        method: "POST",
        body: payload,
      });
    }
    let state = (await json(path + "/finalize", post(headers, {}))).data;
    for (
      let n = 0;
      state?.processing_info && state.processing_info.state !== "succeeded";
      n++
    ) {
      check(
        n < 60 && state.processing_info.state !== "failed",
        "X 视频处理未成功，请检查视频后重试",
      );
      await wait(
        Math.max(
          1,
          Math.min(60, Number(state.processing_info.check_after_secs) || 2),
        ) * 1000,
      );
      state = (
        await json(base + "?command=STATUS&media_id=" + enc(id), { headers })
      ).data;
    }
    check(state, "X 未确认媒体已就绪");
    body.media = { media_ids: [id] };
  }
  mark();
  const id = (await json(xapi + "/tweets", post(headers, body))).data?.id;
  return published(id, "https://x.com/i/status/" + enc(id));
}
async function linkedInPost({ headers, video, json, request, mark, text, a }) {
  const api = linkedin + "/rest";
  headers = {
    ...headers,
    "LinkedIn-Version": "202609",
    "X-Restli-Protocol-Version": "2.0.0",
  };
  const author = "urn:li:person:" + a.remote;
  const body = {
    author,
    commentary: text.replace(/[\\|{}@\[\]()<>#*~_]/g, "\\$&"),
    visibility: "PUBLIC",
    distribution: {
      feedDistribution: "MAIN_FEED",
      targetEntities: [],
      thirdPartyDistributionChannels: [],
    },
    lifecycleState: "PUBLISHED",
    isReshareDisabledByAuthor: false,
  };
  if (video) {
    const { value: v } = await json(
      api + "/videos?action=initializeUpload",
      post(headers, {
        initializeUploadRequest: {
          owner: author,
          fileSizeBytes: video.size,
          uploadCaptions: false,
          uploadThumbnail: false,
        },
      }),
    );
    check(
      v?.video && v.uploadInstructions?.length,
      "LinkedIn 未返回分段上传地址",
    );
    const parts = [];
    let cursor = 0;
    for (const { firstByte, lastByte, uploadUrl } of v.uploadInstructions) {
      check(
        firstByte === cursor &&
          Number.isSafeInteger(lastByte) &&
          lastByte >= firstByte,
        "LinkedIn 分段范围不完整",
      );
      const part = video.slice(
        firstByte,
        lastByte + 1,
        "application/octet-stream",
      );
      const res = await request(uploadURL(uploadUrl, "linkedin.com", true), {
        method: "PUT",
        headers: { "Content-Type": "application/octet-stream" },
        body: part,
      });
      parts.push(
        check(res.headers.get("etag"), "没有收到 LinkedIn 上传分段回执"),
      );
      cursor += part.size;
    }
    check(cursor === video.size, "LinkedIn 视频未完全上传");
    await request(
      api + "/videos?action=finalizeUpload",
      post(headers, {
        finalizeUploadRequest: {
          video: v.video,
          uploadToken: v.uploadToken || "",
          uploadedPartIds: parts,
        },
      }),
    );
    for (let n = 0; n < 60; n++) {
      const { status } = await json(api + "/videos/" + enc(v.video), {
        headers,
      });
      if (status === "AVAILABLE") break;
      check(n < 59 && status !== "PROCESSING_FAILED", "LinkedIn 视频暂不可用");
      await wait(3000);
    }
    body.content = { media: { id: v.video } };
  }
  mark();
  const res = await request(api + "/posts", post(headers, body));
  const id = res.headers.get("x-restli-id");
  return published(id, "https://www.linkedin.com/feed/update/" + id + "/");
}
async function metaUpload({ video, s, json }, url) {
  const result = await json(uploadURL(url, "rupload.facebook.com"), {
    method: "POST",
    headers: {
      Authorization: "OAuth " + s.token,
      offset: "0",
      file_size: String(video.size),
      "Content-Type": "application/octet-stream",
    },
    body: video,
  });
  check(result.success, "Meta 未确认收到完整视频");
}
async function metaPost(ctx) {
  const { headers, video, json, mark, text, a, r } = ctx;
  const id = enc(a.remote);
  if (a.identifier === "facebook") {
    if (!video) {
      mark();
      const result = await json(
        graph + "/" + id + "/feed",
        form(headers, { message: text }),
      );
      return published(result.id, "https://www.facebook.com/" + enc(result.id));
    }
    const api = graph + "/" + id + "/video_reels";
    const start = await json(api, form(headers, { upload_phase: "start" }));
    check(start.video_id);
    await metaUpload(ctx, start.upload_url);
    mark();
    const end = await json(
      api,
      form(headers, {
        upload_phase: "finish",
        video_id: start.video_id,
        video_state: "PUBLISHED",
        description: text,
      }),
    );
    check(end.success);
    return {
      state: "UPLOADED",
      postId: start.video_id,
      url: "https://www.facebook.com/reel/" + enc(start.video_id),
    };
  }
  const ig = a.identifier === "instagram";
  const base = ig ? graph : threads;
  const resource = ig ? "media" : "threads";
  const path = base + "/" + id + "/" + resource;
  const params = ig
    ? {
        media_type: "REELS",
        upload_type: "resumable",
        caption: text,
        share_to_feed: "true",
      }
    : r.settings.videoUrl
      ? { media_type: "VIDEO", video_url: r.settings.videoUrl, text }
      : { media_type: "TEXT", text };
  const start = await json(path, form(headers, params));
  const container = check(start.id);
  if (ig) await metaUpload(ctx, start.uri);
  if (ig || params.video_url) {
    const key = ig ? "status_code" : "status";
    for (let n = 0; n < 60; n++) {
      const result = await json(
        base + "/" + enc(container) + "?fields=" + key,
        { headers },
      );
      if (result[key] === "FINISHED") break;
      check(
        n < 59 && !["ERROR", "EXPIRED"].includes(result[key]),
        "Meta 视频未就绪，请核对规格或来源",
      );
      await wait(5000);
    }
  }
  mark();
  const result = await json(
    path + "_publish",
    form(headers, { creation_id: container }),
  );
  return published(result.id);
}
async function blueskyPost({ video, json, session, mark, text }) {
  const headers = auth(session.accessJwt);
  const record = {
    $type: "app.bsky.feed.post",
    text,
    createdAt: new Date().toISOString(),
  };
  // UTF-8 byte offsets for clickable product URLs.
  for (const m of text.matchAll(/https?:\/\/[^\s<>"，。！]+/gu)) {
    const uri = m[0].replace(/[.,!?;:)]+$/, "");
    const byteStart = Buffer.byteLength(text.slice(0, m.index));
    (record.facets ??= []).push({
      index: { byteStart, byteEnd: byteStart + Buffer.byteLength(uri) },
      features: [{ $type: "app.bsky.richtext.facet#link", uri }],
    });
  }
  if (video) {
    const did = session.did;
    let doc = session.didDoc;
    if (!doc?.service && /^did:plc:[a-z0-9]+$/.test(did))
      doc = await json("https://plc.directory/" + did);
    const pds = doc?.service?.find(
      (x) => x.type === "AtprotoPersonalDataServer",
    )?.serviceEndpoint;
    const host = new URL(uploadURL(pds, "bsky.network", true)).host;
    const query = new URLSearchParams({
      aud: "did:web:" + host,
      lxm: "com.atproto.repo.uploadBlob",
      exp: String(Math.floor(Date.now() / 1000) + 1500),
    });
    const { token } = await json(
      bsky + "com.atproto.server.getServiceAuth?" + query,
      { headers },
    );
    const res = await json(
      videoService +
        "uploadVideo?" +
        new URLSearchParams({ did, name: "video.mp4" }),
      {
        method: "POST",
        headers: { ...auth(check(token)), "Content-Type": "video/mp4" },
        body: video,
      },
    );
    let job = res.jobStatus || res;
    for (let n = 0; !job?.blob; n++) {
      check(job?.jobId && n < 90 && !job.error, "Bluesky 未完成视频处理");
      await wait(2000);
      job = (await json(videoService + "getJobStatus?jobId=" + enc(job.jobId)))
        .jobStatus;
    }
    record.embed = { $type: "app.bsky.embed.video", video: job.blob };
  }
  record.createdAt = new Date().toISOString();
  mark();
  const result = await json(
    bsky + "com.atproto.repo.createRecord",
    post(headers, {
      repo: session.did,
      collection: "app.bsky.feed.post",
      record,
    }),
  );
  return published(
    result.uri,
    "https://bsky.app/profile/" +
      enc(session.handle) +
      "/post/" +
      enc(result.uri?.split("/").pop()),
  );
}
async function uploadTikTok({ headers, json, request, video, mark }) {
  const size = Math.min(video.size, 10_000_000),
    total = Math.floor(video.size / size);
  check(total > 0 && total <= 1000, "视频大小不适合分块上传");
  const { upload_url, publish_id } = asData(
    await json(
      tt + "/post/publish/inbox/video/init/",
      post(headers, {
        source_info: {
          source: "FILE_UPLOAD",
          video_size: video.size,
          chunk_size: size,
          total_chunk_count: total,
        },
      }),
    ),
  );
  const endpoint = uploadURL(upload_url, "tiktokapis.com", true);
  check(publish_id);
  for (let i = 0; i < total; i++) {
    const first = i * size,
      end = i === total - 1 ? video.size : first + size;
    if (i === total - 1) mark();
    await request(endpoint, {
      method: "PUT",
      headers: {
        "Content-Type": "video/mp4",
        "Content-Range": "bytes " + first + "-" + (end - 1) + "/" + video.size,
      },
      body: video.slice(first, end, "video/mp4"),
    });
  }
  // Receiving the final bytes doesn't prove that an inbox notification arrived.
  try {
    return await checkTikTok(headers, publish_id, json);
  } catch {
    return { state: "TT_PENDING", postId: publish_id };
  }
}
async function checkTikTok(headers, postId, json) {
  const result = asData(
    await json(
      tt + "/post/publish/status/fetch/",
      post(headers, { publish_id: postId }),
    ),
  );
  switch (result.status) {
    case "SEND_TO_USER_INBOX":
      return { state: "INBOX", postId };
    case "PUBLISH_COMPLETE":
      return { state: "PUBLISHED", postId };
    case "FAILED":
      return {
        state: "FAILED",
        postId,
        error: "TikTok 未完成处理，请核对素材、授权和上传额度",
      };
    default:
      return { state: "TT_PENDING", postId };
  }
}
async function refreshTikTok(a, postId, json) {
  const user = await identity("tiktok", a.secret, json);
  check(user.remote === a.remote, "TikTok 授权账号已改变");
  return checkTikTok(auth(a.secret.token), postId, json);
}
async function deliverSocial(a, r, video, mark, network) {
  const s = a.secret,
    kind = a.identifier,
    text = r.content;
  const { json } = network;
  const info = await identity(kind, s, json);
  check(
    info.remote && String(info.remote) === String(a.remote),
    "平台授权账号已改变，请重新授权",
  );
  const ctx = {
    ...network,
    ...info,
    headers: auth(s.token),
    a,
    s,
    r,
    mark,
    video,
    text,
  };
  if (kind === "x") return xPost(ctx);
  if (kind === "linkedin") return linkedInPost(ctx);
  if (["facebook", "instagram", "threads"].includes(kind)) return metaPost(ctx);
  if (kind === "bluesky") return blueskyPost(ctx);
  if (kind === "tiktok") return uploadTikTok(ctx);
  if (kind === "reddit") {
    mark();
    const result = await json(
      reddit + "/api/submit",
      form(redditHeaders(s), {
        sr: s.target,
        api_type: "json",
        kind: "self",
        title: r.settings.title,
        text,
        sendreplies: "true",
        resubmit: "false",
      }),
    );
    const reply = result.json;
    if (reply?.errors?.length) {
      const error = Error(
        "Reddit 拒绝提交，请检查社区发帖权限、版规和必选标签",
      );
      error.rejected = true;
      throw error;
    }
    return published(reply?.data?.id || reply?.data?.name, reply?.data?.url);
  }
  if (kind === "devto") {
    mark();
    const item = await json(
      dev + "/articles",
      post(devHeaders(s), {
        article: {
          title: r.settings.title,
          body_markdown: text,
          published: true,
        },
      }),
    );
    return published(item.id, item.url);
  }
  throw Error("不支持此平台");
}
module.exports = { connectSocial, deliverSocial, refreshTikTok };
