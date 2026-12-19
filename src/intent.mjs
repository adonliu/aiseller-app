import { tr } from "../shared/locale.mjs";

// Match whole navigation commands only. Never rewrite a draft or its caption.
const commands = [
  [
    /^(?:open |show )?(?:market research|competitor research|research)(?:[:\s]+(.+))?$/i,
    "市场调研",
  ],
  [
    /^(?:open |make |create |generate )?(?:a )?(?:poster|video|promo video|campaign assets|creative assets)$/i,
    "推广素材",
  ],
  [
    /^(?:show |view |open )?(?:performance|campaign (?:results|report|performance|progress)|growth report)$/i,
    "推广效果",
  ],
  [/^(?:resume|continue) (?:my |last )?campaign$/i, "继续推广"],
  [/^(?:new|add|import|create) (?:a )?(?:product|project)$/i, "添加产品"],
  [/^(?:open |show |view )?(?:chat )?history$/i, "历史记录"],
  [/^(?:open |show |view )?(?:content(?: library)?|drafts)$/i, "内容库"],
  [/^(?:open |show |view )?(?:marketing )?calendar$/i, "日历"],
  [
    /^(?:open |show |view )?(?:publishing|post|publish) (?:log|history|queue|records)$/i,
    "发布记录",
  ],
  [/^(?:open |show |manage )?(?:channel |publishing )?accounts?$/i, "渠道账号"],
  [
    /^(?:open |connect |configure |set up )?(ai|cli|mcp|api key)(?: connections?)?$/i,
    "连接",
  ],
  [/^(?:open |run )?(?:seo (?:audit|check)|check seo)$/i, "检查SEO"],
  [
    /^(?:open |show |view )?(?:channel list|channels|marketing channels)$/i,
    "渠道清单",
  ],
  [/^(?:open |show |edit )?product profile$/i, "产品档案"],
  [/^(?:link|connect|add) ([\w. ]{1,30}?)(?: account)?$/i, "连接"],
];
export function interfaceCommand(input) {
  for (const [pattern, action] of commands) {
    const match = input.match(pattern);
    if (match) return action + (match[1] ? " " + match[1] : "");
  }
  return input;
}
const types = [
  [/product\s*hunt|\bph\b/i, 0, 1],
  [/推特|\b(?:twitter|tweets?)\b|(?:^|[^a-z])x(?![a-z])/i, 1, 0],
  [/油管|youtube/i, 2, 2],
  [/领英|linkedin/i, 3, 0],
  [/seo|博客|blog/i, 4, 3],
  [/reddit/i, 5, 0],
  [/hacker\s*news|\bhn\b/i, 6, 1],
  [/\bdev\.to\b/i, 7, 3],
  [/medium/i, 8, 3],
  [/tiktok/i, 9, 2],
  [/instagram|\big\b/i, 11, 0],
  [/facebook/i, 12, 0],
  [/threads/i, 13, 0],
  [/bluesky/i, 14, 0],
  [/telegram|电报/i, 15, 0],
  [/discord/i, 16, 0],
  [/mastodon|长毛象/i, 17, 0],
];
export function writingIntent(input, last = []) {
  const follow =
    /再来|上一|上面|刚才|刚刚|继续|换成|译成|翻译|调整|改[成写短长为一]|换个|再短|再长|短一点|长一点|口语|语气|重写|第二版|这篇|这条|补充|精简|缩短|加上|去掉|更.{0,5}(自然|一点|专业|简|口语|活泼)|rewrite|shorter|translate|more (?:casual|formal|concise)|try again|rephrase|make it longer/i.test(
      input,
    );
  let jobs = types
    .filter(([re]) => re.test(input))
    .map(([, ch, t]) => ({ ch, t }));
  if (
    /推广计划|营销计划|策划|营销方案|推广方案|launch plan/i.test(input) &&
    !follow
  )
    jobs = [{ ch: 10, t: 4 }];
  const match = jobs.length > 0;
  if (!match && follow && last.length)
    jobs = last.map(({ ch, t }) => ({ ch, t }));
  if (!jobs.length) {
    const t = /脚本|视频|video/i.test(input)
      ? 2
      : /seo|文章|博客|article/i.test(input)
        ? 3
        : /帖子?|贴文|推文|社媒|post/i.test(input)
          ? 0
          : /首发|上线|发布文案|launch/i.test(input)
            ? 1
            : /计划|方案|策略|plan|打法/i.test(input)
              ? 4
              : 5;
    jobs = [{ t, ch: [1, 0, 2, 4, 10, 10][t] }];
  }
  const locale = [
    /英语|英文|美国|\b(?:english|usa|united states)\b/i,
    /英国|英式|\b(?:british|uk|united kingdom)\b/i,
    /日本|日语|日文|japanese/i,
    /德国|德语|德文|german/i,
    /法国|法语|法文|french/i,
    /西班牙|西语|spanish/i,
    /巴西|葡萄牙|葡语|portuguese/i,
    /中国|中文|chinese/i,
  ];
  const index = locale[1].test(input)
    ? 1
    : locale.findIndex((re) => re.test(input));
  return {
    jobs,
    follow: follow || (!match && jobs[0].t === 5 && last.length > 0),
    index,
  };
}
function mentions(input, projects, project) {
  const [instruction] = input.split(/(?:文案|正文|配文|caption)\s*[:：]|\n/i);
  const sorted = [...projects].sort((a, b) => b.name.length - a.name.length);
  const ids = [];
  const re = new RegExp(
    "@(" +
      sorted
        .map((x) => x.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
        .join("|") +
      ")(?![a-z0-9_-])",
    "gi",
  );
  const clean = instruction.replace(re, (_, name) => {
    const found = sorted.find(
      (x) => x.name.toLowerCase() === name.toLowerCase(),
    );
    if (!found) return _;
    ids.push(found.id);
    return found.id === project?.id ? tr("当前产品") : "";
  });
  return project ? (clean + input.slice(instruction.length)).trim() : ids;
}
export const scopedRequest = (input, projects, project) =>
  mentions(input, projects, project);
export function requestedProducts(input, projects, selected) {
  if (
    /全部产品|所有产品|每款产品|每个产品|all products/i.test(
      input.split(/(?:文案|正文|配文|caption)\s*[:：]|\n/i)[0],
    )
  )
    return projects.some((p) => !p.demo)
      ? projects.filter((p) => !p.demo)
      : projects;
  const ids = mentions(input, projects);
  const explicit = projects.filter((p) => ids.includes(p.id));
  if (explicit.length) return explicit;
  return selected;
}
function number(s) {
  if (!s) return 0;
  if (/^\d+$/.test(s)) return Number(s);
  const chars = "零一二三四五六七八九";
  const n = (x) => chars.indexOf(x.replace("两", "二"));
  if (!s.includes("十")) return n(s);
  const [a, b] = s.split("十");
  return (a ? n(a) : 1) * 10 + (b ? n(b) : 0);
}
export function deliveryIntent(input, now = new Date()) {
  const split = input.match(/(?:文案|正文|配文|caption)\s*[:：]/i);
  const before = (
    split ? input.slice(0, split.index) : input.split("\n")[0]
  ).trim();
  const route = /postiz/i.test(before) ? "distribution" : "direct";
  const wants =
    /发到|发给|发至|发布到|发往|发[。！!，, ]*$|发(?:这条|视频)|发一条|投放|定时|发布|分发|发出去|发送|排期|上传|发布至|发默认|默认账号|发一下|直发|发这|发吧|\b(?:publish|schedule|send (?:this )?to|post (?:this |it )?(?:to|on|at|now|tomorrow))\b/i.test(
      before,
    );
  const isExport = /本地导出|离线|导出|素材包|export/i.test(before);
  const draft =
    /草稿|先别发|不.{0,2}发|暂缓|\bdraft\b|\b(?:do not|don['’]t|never)\s+(?:post|publish|send|schedule)\b/i.test(
      before,
    );
  const instruction = wants || isExport || draft;
  const type = draft ? "draft" : isExport ? "export" : wants ? "now" : "";
  const caption = split
    ? input.slice(split.index + split[0].length).trim()
    : !instruction
      ? input.trim()
      : input.split("\n").slice(1).join("\n").trim();
  const time =
    before.match(
      /(?<!\d)(\d{1,2}|[一二三四五六七八九十两]{1,3})\s*(?:[:：点时])\s*(半|\d{1,2})?(?!\d)/,
    ) || before.match(/\b(\d{1,2})\s*(?=[ap]m\b)/i);
  const meridiem =
    time &&
    before
      .slice(time.index + time[0].length)
      .match(/^\s*([ap]m)\b/i)?.[1]
      .toLowerCase();
  const abs = before.match(/(?:(\d{4})[-年/])?(\d{1,2})[-月/](\d{1,2})日?/);
  const offset = /后天|day after tomorrow/i.test(before)
    ? 2
    : /明天|明早|明晚|明日|tomorrow/i.test(before)
      ? 1
      : 0;
  let date = "",
    needsTime = !!(
      time ||
      abs ||
      offset ||
      /定时|今晚|今天|周[一二三四五六日天]|排期|schedule|下周|下个月|下月|星期|分钟后|小时后|明午|tomorrow|next |tonight|today|yesterday|\bat\s+\d|\bin \w+ (?:minutes?|hours?|days?)\b|\b(?:mon|tues|wednes|thurs|fri|satur|sun)day\b/i.test(
        before,
      )
    );
  if (time) {
    const d = new Date(now);
    let h = number(time[1]),
      m = time[2] === "半" ? 30 : number(time[2]);
    if (
      (/下午|晚上|今晚|明晚|傍晚/.test(before) || meridiem === "pm") &&
      h < 12
    )
      h += 12;
    if ((/凌晨|上午|早上|明早/.test(before) || meridiem === "am") && h === 12)
      h = 0;
    if (abs)
      d.setFullYear(
        Number(abs[1] || now.getFullYear()),
        Number(abs[2]) - 1,
        Number(abs[3]),
      );
    else d.setDate(d.getDate() + offset);
    d.setHours(h, m, 0, 0);
    const pad = (x) => String(x).padStart(2, "0");
    if (
      (!meridiem || (number(time[1]) >= 1 && number(time[1]) <= 12)) &&
      h >= 0 &&
      h < 24 &&
      d.getHours() === h &&
      m < 60 &&
      (!abs ||
        (d.getMonth() + 1 === Number(abs[2]) &&
          d.getDate() === Number(abs[3]))) &&
      !/周|星期|下月|下个月|分钟后|小时后|next |时区|时间|UTC|GMT|yesterday|\bin \w+ (?:minutes?|hours?|days?)\b|纽约|东京|美东|美西|太平洋|\b(?:[pmce][sd]?t|cet|bst|jst|(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/i.test(
        before,
      )
    )
      date =
        d.getFullYear() +
        "-" +
        pad(d.getMonth() + 1) +
        "-" +
        pad(d.getDate()) +
        "T" +
        pad(h) +
        ":" +
        pad(m);
  }
  const targetText = before.replace(/https?:\/\/[^\s，,。]+/gi, "");
  const platforms = [
    ["youtube", /youtube|油管/i],
    ["telegram", /telegram|电报|\btg\b/i],
    ["discord", /discord/i],
    ["mastodon", /mastodon|长毛象/i],
    ["x", /推特|twitter|(?:^|[^a-z])x(?![a-z])/i],
    ["instagram", /instagram|\big\b/i],
    ["linkedin", /linkedin|领英/i],
    ["facebook", /facebook/i],
    ["threads", /threads/i],
    ["bluesky", /bluesky/i],
    ["tiktok", /tiktok/i],
    ["抖音", /抖音/],
    ["hackernews", /hacker\s*news|\bhn\b/i],
    ["devto", /\bdev\.to\b|\bdevto\b/i],
    ["reddit", /reddit/i],
    ["producthunt", /product\s*hunt/i],
    ["medium", /medium/i],
    ["小红书", /小红书|rednote/i],
    ["bilibili", /bilibili|哔哩哔哩|B站/i],
  ];
  return {
    route,
    type: type === "now" && needsTime ? "schedule" : type,
    caption,
    date,
    platforms: instruction
      ? platforms.filter(([, re]) => re.test(targetText)).map(([id]) => id)
      : [],
  };
}
