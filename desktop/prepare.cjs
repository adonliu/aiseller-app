const sites = require("../shared/platforms.json");
const { adapt, limitText } = require("./publish.cjs");
function adaptDirect(a, v, d) {
  const key = a.identifier,
    spec = sites[key];
  if (!spec || a.disabled) throw Error("请重新选择渠道账号");
  const manual = spec.mode === "manual",
    article = ["devto", "reddit"].includes(key);
  if (v && ["both", "video", "inbox"].includes(spec.mode)) {
    const row = adapt(a, v, d);
    if (a.offline) return row;
    if (key === "facebook") {
      row.layout = "1080:1920";
      if (v.seconds < 4 || v.seconds > 90)
        row.warning = "Facebook Reels 本机预设支持 4–90 秒";
    }
    if (key !== "youtube") {
      delete row.settings.paid_partnership;
      delete row.settings.made_with_ai;
      if (
        (d.paid && ["x", "instagram"].includes(key)) ||
        (d.ai && ["x", "instagram"].includes(key))
      )
        row.warning = "本机直连无法代填该平台的披露信息，请改用官网发布";
    }
    if (key === "tiktok")
      row.note =
        "仅上传到 TikTok 收件箱。收到通知后，请在 TikTok 里粘贴文案并完成发布。";
    if (key === "instagram")
      row.note = "发布至 Instagram Reels 并分享到主页动态";
    if (key === "facebook") row.note = "作为 Facebook 主页公开发布 Reels";
    return row;
  }
  if (!spec.limit) throw Error(spec.name + " 需要视频，请添加视频或取消该账号");
  const settings = { __type: key };
  let text = (d.variants?.[a.id] ?? d.caption).trim();
  const cap = Math.min(spec.limit, a.maxLength || spec.limit);
  let warning = "",
    note = manual
      ? "生成本机提交材料，需到官网核对登录账号并提交。"
      : v
        ? "此目标只发送文字，不会上传视频。"
        : "";
  if (!article && !manual) text = text.replace(/^#{1,6}[ \t]+/gm, "");
  if (article || manual) {
    const heading = text.match(/^#{1,3}\s+([^\n]+)\n+/);
    const title = (
      d.articleTitle?.trim() ||
      heading?.[1] ||
      text.split("\n")[0]
    ).trim();
    const max = key === "reddit" ? 300 : key === "hackernews" ? 80 : 128;
    settings.title = limitText(title, max);
    if (heading && text.slice(heading[0].length).trim())
      text = text.slice(heading[0].length).trim();
    if (!settings.title) warning = "请补充标题";
    if (key === "devto")
      note = "以 Markdown 正文公开发布文章" + (v ? "，不上传视频" : "");
    if (key === "reddit")
      note = "发布社区文字帖，请先核对社区推广规则" + (v ? "。不上传视频" : "");
  }
  if (key === "threads" && (v || d.videoUrl?.trim())) {
    try {
      const url = new URL(d.videoUrl);
      if (
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        /^(?:localhost|127\.|0\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.)|\.(?:local|internal|localhost)$/i.test(
          url.hostname,
        ) ||
        !url.hostname.includes(".")
      )
        throw Error();
      settings.videoUrl = url.href;
      note = "Threads 抓取此公开 MP4 链接，不会使用本地副本。";
    } catch {
      warning = "Threads 视频需要无密钥、无参数的公开 HTTPS 视频直链";
    }
  }
  const content = limitText(text, cap, key === "x");
  if (!content) warning = "请填写文案";
  if (content !== text && (article || manual))
    warning = "超出长度限制，请精简正文后再提交";
  return {
    id: a.id,
    name: a.name,
    provider: spec.name,
    layout: null,
    settings,
    content,
    cut: content !== text,
    warning,
    note,
    cap,
  };
}
module.exports = { adaptDirect };
