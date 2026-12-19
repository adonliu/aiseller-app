// Translate application copy at the point of display. Never translate saved
// identifiers, user content or platform payloads by walking the DOM or the DB.
import english from "./en.json" with { type: "json" };

export let language = "zh";
export let dateLocale = "zh-CN";
export function setLanguage(value) {
  language = value === "en" ? "en" : "zh";
  dateLocale = language === "en" ? "en-US" : "zh-CN";
}

export function tr(key, ...args) {
  const value =
    language === "en" && Object.hasOwn(english, key) ? english[key] : key;
  return args.length ? value.replace(/\{(\d+)\}/g, (_, i) => args[i]) : value;
}

const singular = {
  " 次 × ": " round × ",
  " 个账号": " account",
  " 个渠道待连接": " channel to connect",
  "次请求。": "request.",
  " 份文案": " draft",
  " 条文案": " post",
  条: "post",
  条推广: "post",
  " 条请求": " request",
  " 款产品": " product",
  款产品: "product",
  款: "product",
  "个片段，编辑简介": "excerpt · Edit description",
  "字符 · 本机自动保存": "character · Saved locally",
  平台: "platform",
  账号: "account",
  "个文件片段 · 查看或移除": "file excerpt · View or remove",
  个产品片段: "product excerpt",
  版推广稿已保存: "draft saved",
  个账号: "account",
};
export function unit(key, count) {
  return language === "en" && count === 1 && Object.hasOwn(singular, key)
    ? singular[key]
    : tr(key);
}

// Stored job receipts and IPC errors keep the original messages. Translate
// only known diagnostic fragments, leaving file, product and account names alone.
const diagnosticParts = [
  "平台 HTTP ",
  " · 授权已失效或被拒绝，请在渠道账号中重新连接",
  " · 请检查授权与发布权限",
  " · 文件过大",
  " · 超出频率限制",
  " · 请检查 API Key",
  " · 请检查账号权限",
  " · 达到调用频率限制，请稍后重试",
  " · 视频过大",
  "缺少工具参数 ",
  " 需要视频，请添加视频或取消该账号",
  " 超过本机上传预设 ",
  " MB，请压缩视频或取消此目标",
  "发布目标未关联到「",
  "」，请先在渠道账号里确认关联",
  "未找到 ",
  "，请先安装 FFmpeg",
  "本地预设支持 3–",
  " 秒，请更换视频或取消此账号",
  "以 Markdown 正文公开发布文章",
  "，不上传视频",
  "发布社区文字帖，请先核对社区推广规则",
  "。不上传视频",
  "提交回执不完整，请在 Postiz 核实后再操作，避免重复发布。",
];
export function diagnostic(value) {
  if (language !== "en" || typeof value !== "string") return value;
  if (Object.hasOwn(english, value)) return tr(value);
  for (const part of diagnosticParts) {
    if (value.includes(part)) value = value.replace(part, tr(part));
  }
  return value;
}
export function jobName(value) {
  return value?.startsWith("文字 · ")
    ? tr("文字 · ") + value.slice("文字 · ".length)
    : value;
}
