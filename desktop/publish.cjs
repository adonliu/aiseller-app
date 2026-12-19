const fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { execFile } = require("node:child_process"),
  { promisify } = require("node:util");
const { randomUUID, createHash } = require("node:crypto");
const { safeURL } = require("./core.cjs");
// Conservative, local short-video presets. Never silently cut a video.
const profiles = {
  youtube: ["YouTube", 5000, 900],
  instagram: ["Instagram", 2200, 180, true],
  "instagram-standalone": ["Instagram Direct", 2200, 180, true],
  facebook: ["Facebook", 2000, 180],
  linkedin: ["LinkedIn", 3000, 600],
  "linkedin-page": ["LinkedIn Page", 3000, 600],
  threads: ["Threads", 500, 300],
  x: ["X", 280, 140],
  bluesky: ["Bluesky", 300, 60],
};
const directProfiles = {
  tiktok: ["TikTok", 2200, 600, true],
  telegram: ["Telegram", 1024, 600],
  discord: ["Discord", 2000, 180],
  mastodon: ["Mastodon", 500, 300],
};
function profile(id) {
  if (Object.hasOwn(directProfiles, id)) return directProfiles[id];
  return Object.hasOwn(profiles, id) ? profiles[id] : null;
}
const cloud = "https://api.postiz.com/public/v1";
async function request({ base, key }, endpoint, body) {
  const form = body instanceof FormData;
  const r = await fetch(base + endpoint, {
    redirect: "error",
    method: body ? "POST" : "GET",
    headers: {
      Authorization: key,
      ...(body && !form ? { "Content-Type": "application/json" } : {}),
    },
    body: !body || form ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(form ? 600000 : 45000),
  });
  if (!r.ok)
    throw Error(
      "Postiz HTTP " +
        r.status +
        ({
          401: " · 请检查 API Key",
          403: " · 请检查账号权限",
          429: " · 达到调用频率限制，请稍后重试",
          413: " · 视频过大",
        }[r.status] || ""),
    );
  return r.json();
}
function binary(name) {
  const file = ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"]
    .map((x) => path.join(x, name))
    .find((x) => fs.existsSync(x));
  if (!file) throw Error("未找到 " + name + "，请先安装 FFmpeg");
  return file;
}
async function inspect(file) {
  const ffprobe = binary("ffprobe");
  const { stdout } = await promisify(execFile)(
    ffprobe,
    [
      "-v",
      "error",
      "-protocol_whitelist",
      "file,pipe",
      "-select_streams",
      "v:0",
      "-show_entries",
      "stream=width,height:stream_side_data=rotation:format=duration",
      "-of",
      "json",
      file,
    ],
    { timeout: 30000 },
  ).catch(() => {
    throw Error("无法读取视频，请选择本地 MP4、MOV 或 WebM");
  });
  const { streams, format } = JSON.parse(stdout);
  let { width, height } = streams[0] || {};
  if (!width || !height || !(+format.duration > 0))
    throw Error("缺少视频画面或时长");
  if (Math.abs(streams[0].side_data_list?.[0]?.rotation) % 180 === 90)
    [width, height] = [height, width];
  const { size, mtimeMs } = fs.statSync(file);
  return {
    file,
    width,
    height,
    seconds: +format.duration,
    size,
    mtimeMs,
    name: path.basename(file),
  };
}
function limitText(value, max, x = false) {
  let out = "",
    n = 0;
  for (const c of value) {
    const cost = x && c.codePointAt(0) > 255 ? 2 : c.length;
    if (n + cost > max)
      return max < 3
        ? "…"
        : out
            .slice(0, -2)
            .replace(/[\ud800-\udbff]$/, "")
            .trimEnd() + "…";
    out += c;
    n += cost;
  }
  return out;
}
function adapt(a, video, d) {
  const spec = profile(a.identifier);
  if (!spec || a.disabled) throw Error("账号暂不支持自动发布");
  const [provider, limit, max, vertical] = spec;
  const portrait = vertical || video.height > video.width;
  const layout = portrait ? "1080:1920" : "1920:1080";
  let warning = "";
  if (video.seconds > max || video.seconds < 3)
    warning = "本地预设支持 3–" + max + " 秒，请更换视频或取消此账号";
  let text = (d.variants?.[a.id] ?? d.caption).trim();
  if (!text) warning = "请填写文案";
  const kind = a.identifier;
  const settings = { __type: kind };
  if (["youtube", "x", "instagram", "threads"].includes(kind))
    settings.made_with_ai = !!d.ai;
  if (["x", "instagram"].includes(kind)) settings.paid_partnership = !!d.paid;
  if (kind === "youtube") {
    const title = limitText(
      (d.title.trim() || text.split("\n")[0]).replace(/[<>]/g, "").trim(),
      100,
    );
    if (title.length < 2) warning = "YouTube 标题至少需要两个字符";
    if (!["public", "unlisted", "private"].includes(d.visibility))
      warning = "请选择 YouTube 可见范围";
    Object.assign(settings, {
      title,
      type: d.visibility,
      tags: [],
      ...(d.kids ? { selfDeclaredMadeForKids: d.kids } : {}),
    });
    text = text.replace(/[<>]/g, "");
  }
  if (kind === "x") settings.who_can_reply_post = "everyone";
  if (kind.startsWith("linkedin")) settings.post_as_images_carousel = false;
  if (vertical || kind === "facebook") settings.post_type = "post";
  if (vertical)
    Object.assign(settings, { is_trial_reel: false, collaborators: [] });
  const cap = Math.min(limit, a.maxLength || limit);
  const content = limitText(text, cap, kind === "x");
  return {
    id: a.id,
    name: a.name,
    provider,
    layout,
    settings,
    content,
    cut: content !== text,
    warning,
    cap,
  };
}
async function convert(src, layout, out) {
  const ffmpeg = binary("ffmpeg");
  await promisify(execFile)(
    ffmpeg,
    [
      "-nostdin",
      "-loglevel",
      "error",
      "-protocol_whitelist",
      "file,pipe",
      "-i",
      src,
      "-map",
      "0:v:0",
      "-map",
      "0:a:0?",
      "-map_metadata",
      "-1",
      "-vf",
      "scale=" +
        layout +
        ":force_original_aspect_ratio=decrease:force_divisible_by=2,pad=" +
        layout +
        ":(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=30",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-pix_fmt",
      "yuv420p",
      "-crf",
      "21",
      "-maxrate",
      "6500k",
      "-bufsize",
      "13000k",
      "-c:a",
      "aac",
      "-ar",
      "48000",
      "-b:a",
      "128k",
      "-movflags",
      "+faststart",
      out,
    ],
    { timeout: 1800000 },
  ).catch(() => {
    throw Error("本地转码失败，请检查视频格式、FFmpeg 编码器与磁盘空间");
  });
}
function makePublisher({
  read,
  write,
  encrypt,
  decrypt,
  pick,
  open,
  media,
  checkTargets,
}) {
  const files = new Map();
  let busy = false;
  const history = () => read("deliveries") || [];
  const config = () => {
    const c = read("postiz");
    if (!c) throw Error("请先连接 Postiz");
    return { ...c, key: decrypt(c.secret) };
  };
  function view() {
    const c = read("postiz");
    return {
      base: c?.base || cloud,
      connected: !!c,
      accounts: c?.accounts || [],
      providers: Object.entries(profiles).map(([id, [name]]) => ({ id, name })),
      jobs: history(),
      busy,
    };
  }
  async function sync(data) {
    const c = data
      ? {
          base: safeURL(data.base.trim()).href.replace(/\/+$/, ""),
          key: data.key.trim(),
        }
      : config();
    if (!c.key || /[?#]/.test(c.base))
      throw Error("请填写 Postiz API 地址与密钥");
    const raw = await request(c, "/integrations");
    if (!Array.isArray(raw)) throw Error("账号列表格式不兼容");
    const accounts = raw.map((a) => ({
      id: a.id,
      name: a.name || a.profile || a.id,
      handle: a.profile,
      identifier: a.identifier,
      disabled: !!(a.disabled || a.refreshNeeded),
      provider: profile(a.identifier)?.[0] || a.identifier,
      supported: !!profile(a.identifier),
    }));
    write("postiz", {
      base: c.base,
      secret: data ? encrypt(c.key) : c.secret,
      accounts,
    });
    return view();
  }
  function prepare(d) {
    checkTargets?.("distribution", d.pid, d.ids);
    const c = config(),
      v = media ? media.resolve(d, "distribution") : files.get(d.token);
    if (!v) throw Error("请重新选择视频");
    const info = fs.statSync(v.file);
    if (info.size !== v.size || info.mtimeMs !== v.mtimeMs)
      throw Error("视频已变化，请重新选择");
    const targets = c.accounts.filter((a) => d.ids.includes(a.id));
    if (!targets.length || targets.length !== d.ids.length)
      throw Error("请重新选择有效账号");
    const rows = targets.map((a) => adapt(a, v, d));
    const fingerprint = createHash("sha256")
      .update(JSON.stringify([c.base, v, rows, d.date, d.pid, d.type]))
      .digest("hex");
    return { c, v, rows, fingerprint };
  }
  async function preview(d) {
    const { c, rows } = prepare(d);
    for (const row of rows) {
      const a = c.accounts.find((x) => x.id === row.id);
      if (a.checked > Date.now() - 86400000) continue;
      const result = await request(
        c,
        "/integration-settings/" + encodeURIComponent(row.id),
      );
      const max = result.output?.maxLength;
      if (Number.isInteger(max) && max > 0) a.maxLength = max;
      a.checked = Date.now();
    }
    write("postiz", { base: c.base, secret: c.secret, accounts: c.accounts });
    const plan = prepare(d);
    return { rows: plan.rows, fingerprint: plan.fingerprint };
  }
  async function publish(d) {
    const { c, v, rows, fingerprint } = prepare(d);
    if (
      !["draft", "now", "schedule"].includes(d.type) ||
      d.fingerprint !== fingerprint ||
      rows.some((r) => r.warning)
    )
      throw Error("发布方案已变化，请重新预览");
    const date =
      d.type === "schedule"
        ? new Date(d.date).toISOString()
        : new Date().toISOString();
    const jobs = history();
    if (
      jobs.some(
        (j) =>
          j.fingerprint === fingerprint &&
          (j.type === "draft") === (d.type === "draft") &&
          j.rows.some((x) => x.state !== "FAILED"),
      )
    )
      throw Error("相同任务已提交或状态待核实，请在发布记录中检查");
    const tmp = await fs.promises.mkdtemp(path.join(os.tmpdir(), "as-video-"));
    const job = {
      id: randomUUID(),
      fingerprint,
      pid: d.pid,
      date,
      type: d.type,
      base: c.base,
      name: v.name,
      rows: rows.map((r) => ({
        id: r.id,
        name: r.name,
        provider: r.provider,
        state: "PREPARING",
      })),
    };
    jobs.unshift(job);
    const save = () => write("deliveries", jobs);
    try {
      save();
      const media = new Map();
      for (const layout of new Set(rows.map((r) => r.layout))) {
        const out = path.join(tmp, layout.replace(":", "x") + ".mp4");
        await convert(v.file, layout, out);
        const form = new FormData();
        form.append(
          "file",
          await fs.openAsBlob(out, { type: "video/mp4" }),
          "video.mp4",
        );
        const { id, path: url } = await request(c, "/upload", form);
        if (!id || !url) throw Error("未收到视频上传凭据");
        media.set(layout, { id, path: url });
      }
      if (d.type === "schedule" && Date.parse(date) <= Date.now() + 30000)
        throw Error("定时时间已过或太近，请选择更晚的时间");
      const posts = rows.map((r) => ({
        integration: { id: r.id },
        settings: r.settings,
        value: [{ content: r.content, image: [media.get(r.layout)] }],
      }));
      checkTargets?.("distribution", d.pid, d.ids);
      job.rows.forEach((x) => (x.state = "UNKNOWN"));
      save();
      const response = await request(c, "/posts", {
        type: d.type,
        date,
        shortLink: false,
        tags: [],
        posts,
      });
      for (const x of job.rows) {
        x.postId = response.find((y) => y.integration === x.id)?.postId;
        if (x.postId) x.state = d.type === "draft" ? "DRAFT" : "QUEUE";
      }
      save();
      return view();
    } catch (e) {
      job.rows.forEach((x) => {
        if (x.state === "PREPARING") x.state = "FAILED";
      });
      save();
      if (job.rows.some((x) => x.state === "UNKNOWN"))
        throw Error(
          "提交回执不完整，请在 Postiz 核实后再操作，避免重复发布。" +
            e.message,
        );
      throw e;
    } finally {
      await fs.promises.rm(tmp, { recursive: true, force: true });
    }
  }
  async function refresh(id) {
    const c = config(),
      jobs = history(),
      job = jobs.find((j) => j.id === id);
    if (!job || c.base !== job.base) throw Error("请切换回原发布服务");
    const time = Date.parse(job.date);
    const range = new URLSearchParams({
      startDate: new Date(time - 86400000).toISOString(),
      endDate: new Date(time + 86400000).toISOString(),
    });
    const result = await request(c, "/posts?" + range);
    for (const x of job.rows) {
      const post = result.posts.find((p) => x.postId && p.id === x.postId);
      if (post) {
        x.state = post.state;
        x.url = post.releaseURL;
      }
    }
    write("deliveries", jobs);
    return view();
  }
  const actions = {
    sync,
    preview,
    publish,
    refresh,
    disconnect: () => {
      write("postiz", null);
      return view();
    },
    authorize: async ({ id, refresh }) => {
      if (!profile(id)) throw Error("无效渠道");
      const { url } = await request(
        config(),
        "/social/" +
          id +
          (refresh ? "?refresh=" + encodeURIComponent(refresh) : ""),
      );
      if (new URL(url).protocol !== "https:") throw Error("授权地址无效");
      await open(url);
    },
    video: async (pid) => {
      if (media) return media.select(pid, "distribution");
      const file = await pick();
      if (!file) return;
      const v = await inspect(file),
        token = randomUUID();
      if (files.size >= 10) files.delete(files.keys().next().value);
      files.set(token, v);
      return { ...v, file: undefined, token };
    },
  };
  return async ({ action, data }) => {
    if (action === "view") return view();
    if (busy || !Object.hasOwn(actions, action))
      throw Error("正在处理上一个任务，请稍后再试");
    busy = true;
    try {
      const r = await actions[action](data);
      if (r && "busy" in r) r.busy = false;
      return r;
    } finally {
      busy = false;
    }
  };
}
module.exports = {
  binary,
  limitText,
  makePublisher,
  adapt,
  inspect,
  convert,
  profiles,
};
