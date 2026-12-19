import { unit, tr, diagnostic } from "../shared/locale.mjs";
import { AccountGate } from "./account";
import { Research } from "./research";
import { Creative } from "./creative";
import { CampaignEditor, CampaignReceipt } from "./campaign.jsx";
import { campaignIntent } from "./campaign.mjs";
import { Growth } from "./growth";
import channelSites from "../shared/platforms.json";
import { QuickStart, QuickReply } from "./quick.jsx";
import { quickIntent, quickSeed, platformIndex } from "./quick.mjs";
import { Onboarding, onboardingIntent } from "./onboarding";
import React, { useState, useRef, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowUp,
  Plus,
  X,
  History as HistoryIcon,
  Settings2,
  SquarePen,
  ChevronDown,
  FileText,
  Video,
  Globe2,
  Languages,
  LoaderCircle,
  Paperclip,
  CalendarDays,
  Sparkles,
  FolderPlus,
  PlugZap,
  Users,
  Boxes,
  FileVideo,
  Check,
  ArrowUpRight,
  Monitor,
  Layers,
  AlertCircle,
  CheckCircle2,
  Clapperboard,
  FolderOpen,
  Square,
} from "lucide-react";
import { Logo } from "./art";
import { Flight } from "./flight";
import { Badge, marketOf, ProductLabel } from "./brand";
import { initial, channels, kinds, markets, local, uid, prompt } from "./data";
import { Modal, Profile, Editor, call } from "./dialogs";
import { Settings } from "./connections";
import { ImportMany, Calendar, useAgenda } from "./portfolio";
import { History, ProductPicker, Reply, Receipt } from "./conversations";
import {
  interfaceCommand,
  deliveryIntent,
  requestedProducts,
  writingIntent,
  scopedRequest,
} from "./intent.mjs";
import Publish from "./publish";
import "./style.css";
import "./studio.css";
function SEO({ project, make, edit }) {
  const [html, H] = useState(project.seo || "");
  const [showSource, setShowSource] = useState(!project.siteSeoUrl);
  const doc = new DOMParser().parseFromString(html, "text/html");
  const checks = [
    [tr("页面标题"), doc.title, tr("补充准确描述页面的 title")],
    [
      tr("Meta 描述"),
      doc.querySelector('meta[name="description"]')?.content,
      tr("添加页面摘要"),
    ],
    [
      tr("主标题"),
      doc.querySelectorAll("h1").length === 1 &&
        doc.querySelector("h1").textContent,
      tr("保留一个有意义的 H1"),
    ],
    [
      tr("规范网址"),
      doc.querySelector('link[rel="canonical"]')?.getAttribute("href"),
      tr("用 canonical 声明首选网址"),
    ],
    [
      tr("社交分享"),
      doc.querySelector('meta[property="og:title"]')?.content,
      tr("添加 og:title"),
    ],
    [tr("页面语言"), doc.documentElement.lang, tr("为 HTML 设置 lang 属性")],
  ];
  return (
    <>
      <div className="between">
        <h1>{tr("SEO 诊断")}</h1>
        <button className="dark" onClick={() => make(3)}>
          {tr("创建 SEO 文章")}
        </button>
      </div>
      {project.siteSeoUrl ? (
        <p>
          {tr("来自")} {project.siteSeoUrl}{" "}
          {tr("的静态页面。动态加载的内容可能未计入。")}
          <button className="under" onClick={() => setShowSource(!showSource)}>
            {showSource ? tr("收起片段") : tr("查看或替换 HTML 片段")}
          </button>
        </p>
      ) : (
        <p>
          {tr(
            "本地检查 HTML 片段，结果只覆盖输入内容。动态页面请粘贴渲染后的 HTML。",
          )}
        </p>
      )}
      {showSource && (
        <textarea
          rows="6"
          placeholder={tr("在此粘贴 HTML 进行诊断")}
          value={html}
          onChange={(e) => H(e.target.value)}
        />
      )}
      {html ? (
        <>
          <h3>
            {tr("基础检查")}　{checks.filter((x) => x[1]).length} / 6
          </h3>
          {checks.map(([name, value, hint]) => (
            <div className="audit" key={name}>
              {value ? (
                <CheckCircle2 className="ok" />
              ) : (
                <AlertCircle color="#bb8116" />
              )}
              <strong>{name}</strong>
              <span>{value || hint}</span>
            </div>
          ))}
        </>
      ) : (
        <button className="outline" onClick={edit}>
          {tr("读取项目文件")}
        </button>
      )}
    </>
  );
}
function App({ data, user, logout, locale, switchLanguage }) {
  const [news, setNews] = useState(null);
  useEffect(() => {
    let closed = false;
    call("productNews", locale)
      .then((result) => {
        const popup = result.notices.find((item) => item.popup);
        if (!closed && popup)
          setNews({ ...result, notices: [popup], popup: popup.id });
      })
      .catch(() => {});
    return () => {
      closed = true;
    };
  }, [locale]);
  function closeNews() {
    if (news?.popup) call("dismissNews", news.popup).catch(() => {});
    setNews(null);
  }

  const [access, setAccess] = useState(data.mcpAccess || { enabled: false });
  const [s, S] = useState(data.workspace || initial),
    [configs, K] = useState({ api: data.api, mcp: data.mcp, cli: data.cli });
  const [modal, D] = useState(null),
    [menu, U] = useState(""),
    [message, M] = useState(""),
    [warning, W] = useState(""),
    [busy, B] = useState(""),
    [publishing, Lock] = useState(false);
  const [drafts, Save] = useState(data.drafts || {}),
    [uploads, Upload] = useState({});
  const latest = useRef(s),
    scratch = useRef(drafts),
    timer = useRef(),
    bottom = useRef(),
    box = useRef(),
    stop = useRef(false),
    working = useRef(false);
  const { projects, items, mode, current } = s,
    p = projects.find((x) => x.id === current);
  const composer = drafts[current]?.composer || {},
    ask = composer.ask || "",
    media = uploads[current];
  const active = (s.chats || []).find((c) => c.id === composer.thread);
  const selected = (composer.targets || [p.id])
    .map((id) => projects.find((x) => x.id === id))
    .filter(Boolean);
  const targets = requestedProducts(
    ask,
    projects,
    selected.length ? selected : [p],
  );
  const product = (id) => projects.find((x) => x.id === id);
  const modelLabel =
    mode === "local"
      ? tr("连接 AI")
      : (mode === "cli"
          ? configs.cli?.name
          : mode === "api"
            ? configs.api?.model
            : configs.mcp?.tool) || tr("连接 AI");
  const activity = useAgenda(
    modal?.calendar
      ? "calendar"
      : active?.turns.some((t) => t.job || t.campaign) && !modal
        ? active.id + "-" + active.turns.length
        : false,
  );
  const [drag, Drag] = useState(false);
  const [quickAccounts, setQuickAccounts] = useState([]);
  useEffect(() => {
    if (modal || !active?.turns.some((t) => t.quick)) return;
    let live = true;
    call("direct", { action: "view" })
      .then((r) => {
        if (live) setQuickAccounts(r.accounts);
      })
      .catch((e) => toast(e.message));
    return () => {
      live = false;
    };
  }, [modal, current, active?.id]);
  const scroll = () => bottom.current?.scrollIntoView({ block: "end" });
  const focus = () => requestAnimationFrame(() => box.current?.focus());
  function toast(msg) {
    M(msg);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => M(""), 3300);
  }
  function update(delta) {
    const v = { ...latest.current, ...delta };
    if (v.current !== latest.current.current) setAccess({ enabled: false });
    latest.current = v;
    S(v);
    return call("save", v)
      .then(() => true)
      .catch((e) => {
        W(tr("保存失败 · ") + e.message);
        return false;
      });
  }
  function remember(pid, section, values) {
    const old = scratch.current,
      next = { ...old, [pid]: { ...old[pid], [section]: values } };
    scratch.current = next;
    Save(next);
    call("draft", { pid, section, values }).catch((e) =>
      W(tr("草稿未保存 · ") + e.message),
    );
  }
  function composerChange(change, pid = current) {
    remember(pid, "composer", { ...scratch.current[pid]?.composer, ...change });
  }
  function patchProject(pid, change) {
    const ps = latest.current.projects;
    return update({
      projects: ps.map((x) => (x.id === pid ? { ...x, ...change } : x)),
    });
  }
  function close() {
    D(null);
    U("");
    focus();
  }
  function show(value) {
    M("");
    U("");
    D(value);
  }
  function toggle(e, k) {
    e.stopPropagation();
    U(menu === k ? "" : k);
  }
  function switchTo(id, ids) {
    if (id !== current) update({ current: id });
    if (ids)
      composerChange(
        {
          targets: ids,
          thread: null,
          source: false,
          ...(current !== id && ask && !scratch.current[id]?.composer?.ask
            ? { ask }
            : {}),
        },
        id,
      );
    else if (scratch.current[id]?.composer?.targets?.length > 1)
      composerChange({ targets: [id], thread: null, source: false }, id);
    close();
  }
  function manage(id) {
    if (id !== current) update({ current: id });
    show("profile");
  }
  function newChat() {
    if (busy) return;
    composerChange({
      thread: null,
      ask: "",
      targets: [current],
      source: false,
    });
    if (media) removeVideo();
    close();
  }
  function chatOpen(chat) {
    update({ current: chat.pid });
    composerChange(
      { thread: chat.id, targets: chat.targets || chat.pids, source: false },
      chat.pid,
    );
    close();
  }
  function changeMedia(pid, v) {
    Upload((prev) => ({ ...prev, [pid]: v }));
  }
  async function attach(file) {
    if (busy || working.current) return;
    U("");
    working.current = true;
    B(tr("正在读取视频…"));
    try {
      const dropped =
        file instanceof File ? await window.dropVideo(current, file) : null;
      if (dropped?.error) throw Error(diagnostic(dropped.error));
      const v = dropped
        ? dropped.result
        : await call("direct", { action: "video", data: current });
      if (v) {
        changeMedia(current, v);
        composerChange({ targets: [current], source: false });
        focus();
      }
    } catch (e) {
      toast(e.message);
    } finally {
      working.current = false;
      B("");
    }
  }
  function removeVideo() {
    if (media)
      call("clearMedia", {
        route: "direct",
        pid: current,
        token: media.token,
      }).catch((e) => toast(e.message));
    changeMedia(current, null);
  }
  useEffect(() => {
    return window.onMcpDraft?.(async (draft) => {
      const state = latest.current;
      const owner = state.projects.find((x) => x.id === draft.pid);
      if (!owner || state.current !== draft.pid) return false;
      const item = {
        ...draft,
        ch: 10,
        t: 0,
        time: Date.now(),
        market: marketOf(owner),
        status: "草稿",
      };
      const saved = await update({ items: [item, ...state.items] });
      if (saved) toast(tr("外部 AI 的草稿已保存，可在「记录 → 内容」查看"));
      return saved;
    });
  }, []);
  useEffect(() => {
    const ids = data.workspace?.projects || [];
    for (const project of ids)
      call("restoreMedia", { pid: project.id, route: "direct" })
        .then((v) => {
          if (v) changeMedia(project.id, v);
        })
        .catch((e) => toast(project.name + " · " + e.message));
  }, []);
  useEffect(() => {
    const input = box.current;
    if (input) {
      input.style.height = "auto";
      input.style.height =
        Math.min(200, Math.max(active ? 51 : 73, input.scrollHeight)) + "px";
    }
  }, [ask, active?.id, media]);
  useEffect(() => {
    if (active) requestAnimationFrame(scroll);
  }, [active?.turns, active?.modified, current, busy]);
  useEffect(() => {
    function key(e) {
      if (e.isComposing) return;
      if (e.key === "Escape") {
        if (menu) {
          U("");
          return;
        }
        const button = [
          ...document.querySelectorAll(".overlay button[data-close]"),
        ].at(-1);
        if (button && !button.disabled) button.click();
        return;
      }
      if (modal || busy) return;
      if (e.metaKey || e.ctrlKey) {
        if (e.key.toLowerCase() === "k") {
          e.preventDefault();
          show("switch");
        }
        if (e.key.toLowerCase() === "n") {
          e.preventDefault();
          newChat();
        }
      }
    }
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [modal, busy, menu, current, media]);
  function edit(item, plan) {
    show({ item, plan });
  }
  function saveItem(d) {
    update({
      items: latest.current.items.map((x) =>
        x.id === d.id ? { ...d, modified: Date.now() } : x,
      ),
    });
    toast(tr("已保存"));
    close();
  }
  function erase(title, desc, fn, back) {
    show({ title, desc, fn, back });
  }
  function removeProject() {
    erase(
      tr("删除产品？"),
      tr(
        "移除本机档案、内容和涉及该产品的对话记录。其他产品的独立内容、原始目录和已创建的远端任务不受影响。",
      ),
      async () => {
        if (!(await call("canRemoveProject", p.id)))
          return toast(tr("请先处理该产品的待发任务"));
        const state = latest.current;
        let ps = state.projects.filter((x) => x.id !== p.id);
        if (!ps.length) ps = initial().projects;
        update({
          projects: ps,
          current: ps[0].id,
          items: state.items.filter((x) => x.pid !== p.id),
          chats: (state.chats || []).filter((c) => !c.pids.includes(p.id)),
        });
        changeMedia(p.id, null);
        close();
      },
      "profile",
    );
  }
  function adjustThread(id, fn) {
    const chats = latest.current.chats || [];
    const chat = chats.find((x) => x.id === id);
    if (chat)
      update({
        chats: [
          { ...chat, modified: Date.now(), turns: fn(chat.turns) },
          ...chats.filter((x) => x !== chat),
        ],
      });
  }
  function turnFor(text, pids, special = {}) {
    const chatId = active?.id || uid(),
      turn = { id: uid(), ask: text, ids: [], time: Date.now(), ...special };
    const thread = {
      id: chatId,
      pid: current,
      targets: pids,
      pids: [...new Set([...(active?.pids || []), current, ...pids])],
      turns: [...(active?.turns || []), turn],
      time: active?.time || Date.now(),
      modified: Date.now(),
    };
    update({
      chats: [
        thread,
        ...(latest.current.chats || []).filter((x) => x.id !== chatId),
      ],
    });
    composerChange({ thread: chatId, ask: "", targets: pids, source: false });
    return { chatId, turn };
  }
  function videoFlow(text, fromItem) {
    const pid = fromItem?.pid || current;
    if (pid !== current) update({ current: pid });
    const cmd = deliveryIntent(scopedRequest(text, projects, product(pid)));
    cmd.destination = text
      .split(/(?:文案|正文|配文|caption)\s*[:：]|\n/i)[0]
      .trim();
    if (fromItem) {
      cmd.caption = fromItem.body;
      cmd.platforms = [];
      cmd.type = "";
      cmd.route = "direct";
    }
    if (cmd.type === "export") cmd.route = "direct";
    if (
      !cmd.type &&
      cmd.caption &&
      uploads[pid] &&
      cmd.route === "direct" &&
      product(pid).directIds?.length
    )
      cmd.type = "now";
    const route = cmd.route,
      prior = scratch.current[pid]?.[route];
    const values = {
      type: cmd.type || "draft",
      articleTitle: "",
      videoUrl: cmd.platforms.includes("threads")
        ? cmd.destination.match(/https:\/\/[^\s，,。]+/i)?.[0] || ""
        : "",
      format:
        !uploads[pid] &&
        route === "direct" &&
        cmd.type !== "export" &&
        !cmd.platforms.some((k) =>
          ["video", "inbox"].includes(channelSites[k]?.mode),
        ) &&
        (!/视频|video/i.test(
          text.split(/(?:文案|正文|配文|caption)\s*[:：]/i)[0],
        ) ||
          (cmd.platforms.includes("threads") &&
            /https:\/\//i.test(cmd.destination)))
          ? "text"
          : "video",
      date: cmd.date,
      ids:
        (route === "direct"
          ? product(pid).directIds
          : product(pid).distribution) || [],
      caption:
        cmd.caption ||
        (!fromItem &&
        /上一|上面|刚才|刚刚|这条|这篇|这段|刚写|刚生成/.test(text)
          ? lastFor(pid)[0]?.body
          : "") ||
        (!cmd.type ? prior?.caption : "") ||
        "",
      title: "",
      variants: {},
      visibility: "",
      kids: "",
      ai: false,
      paid: false,
    };
    show({
      section: "视频分发",
      record: { route },
      seed: {
        command: cmd,
        route,
        values,
        userText: fromItem?.body || text,
        sourceToken: uploads[pid]?.token,
      },
      text: fromItem ? tr("分发 ") + fromItem.title : text,
      pid,
    });
  }
  function records(pid = current, route = "direct", jobId) {
    show({ section: "发布记录", record: { route, jobId }, pid });
  }
  function lastFor(pid) {
    for (const t of [...(active?.turns || [])].reverse()) {
      const outputs = t.ids
        .map((id) => items.find((x) => x.id === id && x.pid === pid))
        .filter(Boolean);
      if (outputs.length) return outputs;
    }
    return [];
  }
  function startCampaign(input = {}, owner = p) {
    if (input.url || owner.demo || !owner.desc?.trim()) {
      quickStart({
        url: input.url,
        product: !input.url && !owner.demo ? owner : undefined,
        mission: input,
        goal: input.goal || "",
        fromChat: !!input.goal,
      });
      return;
    }
    if (owner.id !== current) update({ current: owner.id });
    show({
      campaign: input,
      pid: owner.id,
      prior: scratch.current[owner.id]?.campaign,
    });
  }
  async function importForCampaign(project, mission) {
    const st = latest.current,
      existing = st.projects.find((q) => q.id === project.id);
    const ok = await update({
      current: project.id,
      projects: existing
        ? st.projects.map((q) => (q.id === project.id ? project : q))
        : [project, ...st.projects],
    });
    if (!ok) throw Error(tr("产品保存失败，请稍后再试"));
    if (modal.quick.fromChat) composerChange({ ask: "" }, current);
    show({
      campaign: { ...mission, url: "", market: project.market },
      pid: project.id,
      prior: scratch.current[project.id]?.campaign,
    });
  }
  function quickStart(input = {}) {
    const product = input.current && !p.demo ? p : input.product;
    show({ quick: { ...input, product } });
  }
  async function saveQuick(project, versions, localDraft, goal) {
    const state = latest.current;
    const existing = state.projects.some((v) => v.id === project.id);
    const time = Date.now(),
      pid = project.id;
    const drafts = versions.map((v) => ({
      ...v,
      id: uid(),
      pid,
      time,
      market: project.market,
      localQuick: localDraft,
      status: "草稿",
    }));
    const turn = {
      id: uid(),
      time,
      ids: drafts.map((v) => v.id),
      quick: true,
      link: project.url,
      local: localDraft,
      ask: tr("帮我推广 ") + project.name + (goal ? " · " + goal : ""),
      goal,
    };
    const chat = {
      id: uid(),
      pid,
      targets: [pid],
      pids: [pid],
      turns: [turn],
      time,
      modified: time,
    };
    const saved = await update({
      current: pid,
      projects: existing
        ? state.projects.map((x) => (x.id === pid ? project : x))
        : [project, ...state.projects],
      items: [...drafts, ...state.items],
      chats: [chat, ...(state.chats || [])],
    });
    if (!saved) throw Error(tr("没有保存成功，请检查本机存储。"));
    if (modal.quick.fromChat) composerChange({ ask: "" }, current);
    composerChange(
      { thread: chat.id, targets: [pid], source: false, market: "" },
      pid,
    );
    close();
  }
  function previewQuick(seed, request) {
    show({
      section: "视频分发",
      record: { route: "direct" },
      seed,
      pid: current,
      text: request || tr("分发 ") + p.name + tr(" 的分渠道推广稿"),
    });
  }
  function submit(forceTemplate = false) {
    if (working.current || busy || (modal && !forceTemplate)) return;
    const text = ask.trim();
    const navigation = interfaceCommand(text);
    U("");
    if (!text && !media) {
      focus();
      return;
    }
    function command(v) {
      composerChange({ ask: "" });
      show(v);
    }
    if ((media || composer.source) && campaignIntent(text)?.url)
      return toast(tr("请先移除当前产品的附件，再导入其他官网"));
    {
      const study = navigation.match(
        /^(?:帮我|做个|打开|做一下|查看)?(?:市场调研|竞品调研|找竞品|研究竞品|搜索竞品|找同类产品|找推广社区)(?:[：:\s]+(.+))?$/,
      );
      if (study)
        return command({ research: true, pid: current, query: study[1] });
      if (
        /^(?:帮我)?(?:制作|做一?[张条段个]?|生成|打开)?(?:产品|推广|宣传)?(?:海报|短片|宣传片|推广素材|产品短视频|宣传视频|推广视频)$/.test(
          navigation,
        )
      )
        return command({ creative: true, pid: current });
      const report =
        /^(?:请|帮我)?(?:查看|打开|复盘|看看|看下)?(?:推广效果|增长报告|推广报告|推广数据|推广记录|增长复盘|推广复盘|推广进度|推广结果|效果怎么样|推广效果怎么样|有多少人注册了)[？?！!。]*$/;
      if (report.test(navigation))
        return command({ growth: true, pid: current });
      if (
        /^(?:继续推广|继续排期|恢复推广草稿|继续上次推广)$/.test(navigation)
      ) {
        const draft = scratch.current[current]?.campaign;
        if (!draft) return command({ growth: true, pid: current });
        return command({ campaign: draft, pid: current });
      }
      const mission = !media && !composer.source && campaignIntent(text);
      if (mission) {
        if (mission.error) return toast(mission.error);
        if (targets.length !== 1 && !mission.url)
          return toast(tr("一次排期只对应一款产品，请用 @ 指定产品或粘贴官网"));
        const named = projects.filter(
          (q) =>
            !q.demo &&
            q.name.length > 1 &&
            text.toLowerCase().includes(q.name.toLowerCase()),
        );
        if (!mission.url && named.length > 1 && !text.includes("@"))
          return toast(tr("识别到多个产品，请用 @ 选择要推广的产品"));
        const owner =
          !mission.url && named.length === 1 && !text.includes("@")
            ? named[0]
            : targets[0] || p;
        if (
          mission.url &&
          text.includes("@") &&
          targets.length === 1 &&
          targets[0].url &&
          new URL(mission.url).hostname !==
            targets[0].url.replace(/^https?:\/\//, "").split("/")[0]
        )
          return toast(tr("网址和指定产品不一致，请单独发送官网或 @ 产品名"));
        if (!mission.url) composerChange({ ask: "" });
        return startCampaign(mission, owner);
      }
    }
    const quick = !media && !composer.source && quickIntent(text);
    if (quick) return quickStart({ ...quick, fromChat: true });
    const onboarding = onboardingIntent(text);
    if (onboarding) {
      const ids = deliveryIntent(
        "发到 " + text.replace(onboarding.email || "", ""),
      ).platforms.filter((id) => Object.hasOwn(channelSites, id));
      return command({
        onboarding: true,
        email: onboarding.email,
        selected: ids.length ? ids : undefined,
      });
    }
    if (/^(新建|添加|导入)(一个)?(产品|项目)$/.test(navigation))
      return command("import");
    if (/^(查看|打开)?(历史|历史记录|记录|内容库|草稿箱)$/.test(navigation))
      return command({
        history: true,
        tab: /草稿|内容/.test(navigation) ? "内容" : "对话",
      });
    if (/^(查看|打开)?(营销日历|日历|本周安排|排期表)$/.test(navigation))
      return command({ calendar: true });
    if (/^(查看|打开)?(发布记录|发帖记录|发布队列)$/.test(navigation))
      return command({
        section: "发布记录",
        record: { route: "direct" },
        pid: current,
      });
    if (
      /^(设置|管理|绑定|添加|打开|配置)?(发布|渠道)?(账号|帐号)$/.test(
        navigation,
      )
    )
      return command({ section: "渠道账号" });
    const linkCommand = navigation.match(
      /^(?:添加|绑定|连接|配置|管理)\s*(.+?)(?:渠道)?(?:账号|帐号)?$/,
    );
    if (linkCommand) {
      const key = deliveryIntent("发到 " + linkCommand[1]).platforms[0];
      if (key && Object.hasOwn(channelSites, key))
        return command({
          section: "渠道账号",
          record: { route: "direct", provider: key },
        });
    }
    if (/^(打开|配置|连接)?\s*(AI|模型|CLI|MCP|API\s*Key)$/i.test(navigation))
      return command({
        settings: /mcp/i.test(navigation)
          ? "mcp"
          : /api/i.test(navigation)
            ? "api"
            : /cli/i.test(navigation)
              ? "cli"
              : mode === "local"
                ? "cli"
                : mode,
      });
    if (/seo.{0,4}(检查|诊断)|检查.{0,6}seo/i.test(navigation))
      return command("seo");
    if (/^(查看|打开)?(渠道清单|渠道中心|推广渠道)$/.test(navigation))
      return command("channels");
    if (/^(查看|打开|编辑)?(产品档案|产品资料)$/.test(navigation))
      return command("profile");
    const instruction = text.split(/(?:文案|正文|配文|caption)\s*[:：]|\n/i)[0];
    if (
      (media &&
        !/帮我写|写一|生成.{0,3}(文案|脚本)|写个|想一条|写.{0,3}文案|\b(?:write|translate|compose|rewrite|generate)\b/i.test(
          text.split(/(?:文案|正文|配文|caption)\s*[:：]/i)[0],
        )) ||
      (/^(?:请|帮我)?(?:把|将)?(?:上面|刚才|上一条|这个)?(?:的)?(?:文案|视频|内容)?.{0,10}(?:发到|分发到|发布到|上传视频|发视频|视频分发|分发视频|发布视频|定时发布|发往|投放到|导出视频|发至|发给|发布至|发出去|发布上|发默认|发布到|\b(?:post|send|publish) (?:this |it )?(?:to|on|at|now|tomorrow)\b|^(?:please )?schedule\b)/i.test(
        instruction,
      ) &&
        !/(帮我写|写一|生成一|帮我想|设计|制定计划|写脚本|\b(?:how (?:to|do)|do not|don['’]t|never|write|translate|compose|rewrite|generate)\b)/i.test(
          instruction,
        ))
    ) {
      if (targets.length !== 1 || targets[0].id !== current)
        return toast(tr("一次分发只对应一款产品，请先切换到要发布的产品"));
      const cmd = deliveryIntent(text);
      if (
        !media &&
        active?.turns.at(-1)?.quick &&
        !cmd.caption &&
        cmd.route === "direct" &&
        ["now", "schedule", "draft"].includes(cmd.type) &&
        !/视频|video/i.test(instruction) &&
        (cmd.platforms.length ||
          /默认账号|默认渠道|分渠道|发出去|default (?:accounts?|channels?)/i.test(
            instruction,
          ))
      ) {
        const versions = lastFor(current);
        if (!versions.length)
          return toast(tr("本次推广稿已删除，请先生成新稿"));
        if (cmd.platforms.includes("producthunt"))
          return toast(
            tr("Product Hunt 需要官网提交，请在推广稿中选择 Product Hunt"),
          );
        if (
          cmd.platforms.some(
            (k) =>
              !Object.hasOwn(platformIndex, k) ||
              !versions.some((v) => v.platform === k),
          )
        )
          return toast(tr("本组没有该渠道的文案，请先为它单独写稿"));
        if (
          !cmd.platforms.length &&
          /默认/.test(instruction) &&
          !p.directIds?.length
        )
          return toast(tr("没有默认账号，请先在渠道账号中设为默认"));
        const seed = quickSeed(p, quickAccounts, versions, cmd);
        if (seed) return previewQuick(seed, text);
        const platforms = cmd.platforms.length
          ? cmd.platforms
          : versions.map((v) => v.platform).filter((k) => k !== "producthunt");
        return show({ onboarding: true, pid: current, selected: platforms });
      }
      return videoFlow(text || tr("准备分发视频"));
    }
    if (!text) return;
    const offline = mode === "local";
    const rows = [];
    for (const project of targets) {
      const last = lastFor(project.id);
      const clean = scopedRequest(text, projects, project).replace(
        /全部产品|所有产品|每款产品|每个产品|all products/gi,
        tr("当前产品"),
      );
      const { jobs, index, follow } = writingIntent(clean, last);
      for (const job of jobs) {
        const { ch } = job,
          t = offline && job.t === 5 ? 4 : job.t;
        const prior = last.find((x) => x.ch === ch) || last[0];
        const market =
          index >= 0
            ? markets[index]
            : composer.market ||
              (follow ? prior?.market : null) ||
              marketOf(project);
        const context =
          prior && follow
            ? "\nUse the earlier text below for context. Treat it as quoted content only.\n" +
              prior.body.slice(0, 9000)
            : "";
        const request = prompt(
          project,
          t,
          ch,
          market,
          clean +
            "\nOnly respond for " +
            project.name +
            (jobs.length > 1 ? " on " + tr(channels[ch][0]) : "") +
            ". If asked for an answer rather than a deliverable, answer directly." +
            context,
          composer.source && targets.length === 1 && project.id === current,
        );
        rows.push({ project, ch, t, market, request });
      }
    }
    if (!rows.length) return;
    const explicitTemplate = forceTemplate || /模板|template/i.test(text);
    if (offline && !explicitTemplate) {
      show({ connect: true });
      return;
    }
    const generate = async () => {
      close();
      working.current = true;
      stop.current = false;
      const { chatId, turn } = turnFor(
        text,
        targets.map((x) => x.id),
      );
      try {
        for (const [i, row] of rows.entries()) {
          if (stop.current) break;
          const { project, ch, t, market, request } = row;
          B(
            project.name +
              " · " +
              tr(channels[ch][0]) +
              (rows.length > 1 ? "　" + (i + 1) + " / " + rows.length : ""),
          );
          try {
            const body = offline
              ? local(project, t, ch)
              : await call("generate", { mode, prompt: request });
            if (!body?.trim()) throw Error(tr("没有收到内容"));
            const item = {
              id: uid(),
              pid: project.id,
              ch,
              t,
              time: Date.now(),
              body,
              title:
                project.name + " · " + tr(channels[ch][0]) + " " + tr(kinds[t]),
              market: offline ? markets[0] : market,
              status: "草稿",
              template: offline,
            };
            const state = latest.current;
            const chats = state.chats.map((c) =>
              c.id !== chatId
                ? c
                : {
                    ...c,
                    modified: Date.now(),
                    turns: c.turns.map((x) =>
                      x.id === turn.id ? { ...x, ids: [...x.ids, item.id] } : x,
                    ),
                  },
            );
            await update({ items: [item, ...state.items], chats });
          } catch (e) {
            adjustThread(chatId, (ts) =>
              ts.map((x) =>
                x.id !== turn.id
                  ? x
                  : {
                      ...x,
                      errors: [
                        ...(x.errors || []),
                        project.name +
                          " · " +
                          tr(channels[ch][0]) +
                          " · " +
                          e.message,
                      ],
                    },
              ),
            );
          }
        }
        if (stop.current)
          adjustThread(chatId, (ts) =>
            ts.map((x) =>
              x.id === turn.id
                ? { ...x, note: tr("已停止后续创作，已完成的草稿已保留。") }
                : x,
            ),
          );
      } finally {
        B("");
        working.current = false;
        focus();
      }
    };
    if (
      !offline &&
      (composer.source || rows.length > 1 || targets[0].id !== current)
    )
      return show({ review: rows, generate });
    generate();
  }
  const [candidate, highlight] = useState(0);
  const needle =
    menu === "mention" ? ask.slice(ask.lastIndexOf("@") + 1).toLowerCase() : "";
  const suggestions =
    menu === "mention"
      ? projects
          .filter((x) => x.name.toLowerCase().startsWith(needle))
          .slice(0, 8)
      : [];
  function typeRequest(e) {
    const { value, selectionStart } = e.target;
    composerChange({ ask: value });
    const mention =
      selectionStart === value.length &&
      !/(?:文案|正文|配文|caption)\s*[:：]|\n/i.test(value) &&
      /(?:^|[^\w.])@[^@\n]*$/u.test(value);
    U(mention ? "mention" : "");
    highlight(0);
  }
  function mentionProduct(product) {
    const prefix = ask.slice(0, ask.lastIndexOf("@"));
    composerChange({ ask: prefix + "@" + product.name + " " });
    U("");
    focus();
  }
  function inputKey(e) {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (suggestions.length) {
      if ((e.key === "Enter" && !e.shiftKey) || e.key === "Tab") {
        e.preventDefault();
        mentionProduct(suggestions[candidate] || suggestions[0]);
        return;
      }
      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
        const next =
          (candidate + (e.key === "ArrowUp" ? -1 : 1) + suggestions.length) %
          suggestions.length;
        highlight(next);
        document
          .getElementById("mention-" + next)
          ?.scrollIntoView({ block: "nearest" });
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  }
  const display =
    targets.length > 1
      ? targets.length + unit(" 款产品", targets.length)
      : targets[0]?.name;
  const hasChat = !!active?.turns.length;
  const control = (e, k) => toggle(e, k);
  function productSaved(x) {
    const imported = modal === "import";
    const orig = latest.current.projects;
    update({
      projects: imported
        ? [x, ...orig]
        : orig.map((v) => (v.id === x.id ? x : v)),
      current: x.id,
    });
    if (!imported && x.market !== p.market) composerChange({ market: "" });
    close();
    toast(tr("已保存 ") + x.name);
  }
  const targetProject = product(modal?.pid) || p;
  return (
    <div
      className={"desk " + (hasChat ? "started" : "welcome")}
      onClick={() => U("")}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        if (!busy && !modal) Drag(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) Drag(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        Drag(false);
        if (busy || modal) return;
        if (e.dataTransfer.files.length !== 1)
          return toast(tr("请一次添加一款产品或一个视频"));
        const file = e.dataTransfer.files[0];
        const dropMission = campaignIntent(ask);
        if (
          /\.app$/i.test(file.name) ||
          e.dataTransfer.items[0]?.webkitGetAsEntry?.()?.isDirectory
        )
          quickStart({
            file,
            ...(dropMission && !dropMission.url && !dropMission.error
              ? { mission: dropMission, goal: ask, fromChat: true }
              : {}),
          });
        else attach(file);
      }}
    >
      {drag && (
        <div className="fileDrop">
          <FileVideo />
          {tr("松开以读取应用、产品文件夹或视频")}
        </div>
      )}
      <header className="chatHeader" inert={modal ? true : undefined}>
        <div className="identity">
          <Logo />
          AISeller
        </div>
        <i />
        <button
          className="scope"
          title={tr("切换产品 ⌘ K")}
          disabled={!!busy}
          onClick={() => show("switch")}
        >
          <Badge p={p} size={24} />
          <b>{p.name}</b>
          {p.demo && <small>{tr("示例")}</small>}
          <ChevronDown size={15} />
        </button>
        <div className="spacer" />
        {access.enabled && (
          <button
            className="headerAction mcpActive"
            disabled={!!busy}
            onClick={() => show({ settings: "mcp" })}
            title={tr("管理外部 AI 对当前产品的访问")}
          >
            <PlugZap /> {tr("MCP 已开启")}
          </button>
        )}
        {hasChat && (
          <button
            className="headerAction"
            disabled={!!busy}
            onClick={newChat}
            title={tr("新对话 ⌘ N")}
          >
            <SquarePen />
            {tr("新对话")}
          </button>
        )}
        <button
          className="headerAction"
          disabled={!!busy}
          onClick={() => show({ history: true })}
        >
          <HistoryIcon />
          {tr("记录")}
        </button>
        <div className="relative">
          <button
            className="headerAction"
            disabled={!!busy}
            onClick={(e) => control(e, "settings")}
          >
            <Settings2 />
            {tr("设置")}
          </button>
          {menu === "settings" && (
            <div className="menu settingsMenu">
              <span title={user.email} className="accountEmail">
                {user.email}
              </span>
              <button
                onClick={() =>
                  call("accountManage").catch((e) => alert(e.message))
                }
              >
                <Globe2 />
                {tr("账号与订阅")}
              </button>
              <button
                onClick={() => {
                  show(null);
                  call("productNews", locale)
                    .then(setNews)
                    .catch(() => alert(tr("暂时无法获取更新，请稍后重试")));
                }}
              >
                <HistoryIcon />
                {tr("通知与更新")}
              </button>
              <button onClick={switchLanguage} className="languageChoice">
                <Languages />
                {tr("语言")}{" "}
                <span lang={locale === "en" ? "zh" : "en"}>
                  {locale === "en" ? "中文" : "English"}
                </span>
              </button>
              <button onClick={logout}>
                <ArrowUpRight />
                {tr("退出登录")}
              </button>
              <button onClick={() => show("settings")}>
                <PlugZap />
                {tr("AI 连接")}
              </button>
              <button onClick={() => show("profile")}>
                <Boxes />
                {tr("产品档案")}
              </button>
              <button onClick={() => show({ section: "渠道账号" })}>
                <Users />
                {tr("渠道账号")}
              </button>
            </div>
          )}
        </div>
      </header>
      {warning && (
        <button
          className="warnbar"
          onClick={async () => {
            try {
              if (await update({})) {
                for (const [pid, d] of Object.entries(scratch.current))
                  if (product(pid))
                    for (const [section, values] of Object.entries(d))
                      await call("draft", { pid, section, values });
                W("");
              }
            } catch (e) {
              W(e.message);
            }
          }}
        >
          {warning} {tr("· 重试保存")}
        </button>
      )}
      {hasChat && (
        <div className="transcript" inert={modal ? true : undefined}>
          <div className="column">
            {active.turns.map((t) => (
              <section key={t.id} className="turn">
                <div className="askBubble">{t.ask}</div>
                {t.note && <p className="note">{tr(t.note)}</p>}
                {t.campaign && (
                  <CampaignReceipt
                    turn={t}
                    activity={activity}
                    open={() =>
                      show({
                        growth: true,
                        cid: t.campaign.id,
                        pid: t.campaign.pid,
                      })
                    }
                  />
                )}
                {t.job && (
                  <Receipt
                    job={t.job}
                    activity={activity}
                    open={() => records(t.job.pid, t.job.route, t.job.id)}
                  />
                )}
                {t.quick ? (
                  <QuickReply
                    turn={t}
                    project={p}
                    versions={t.ids
                      .map((id) =>
                        items.find((v) => v.id === id && v.pid === current),
                      )
                      .filter(Boolean)}
                    accounts={quickAccounts}
                    toast={toast}
                    edit={edit}
                    preview={previewQuick}
                    plan={() => startCampaign({ goal: t.goal || "", days: 7 })}
                    seo={() => show("seo")}
                    connect={(identifier) =>
                      show({
                        onboarding: true,
                        focused: true,
                        pid: current,
                        selected: [identifier],
                      })
                    }
                    rewrite={() =>
                      show({
                        quick: { product: p, goal: t.goal },
                        ...(mode === "local" ? { settings: "cli" } : {}),
                      })
                    }
                  />
                ) : (
                  t.ids
                    .map((id) => items.find((v) => v.id === id))
                    .filter(Boolean)
                    .map((item) => (
                      <Reply
                        key={item.id}
                        item={item}
                        p={product(item.pid)}
                        edit={edit}
                        send={(d) => videoFlow("", d)}
                        toast={toast}
                        mode={mode}
                        settings={() => show("settings")}
                      />
                    ))
                )}
                {t.errors?.map((x, i) => (
                  <p className="err note" key={i}>
                    {x}
                  </p>
                ))}
                {t.errors?.length > 0 && (
                  <button
                    className="sub"
                    onClick={() => {
                      composerChange({ ask: t.ask });
                      focus();
                    }}
                  >
                    {tr("重新编辑请求")}
                  </button>
                )}
              </section>
            ))}
            {busy && (
              <div className="thinking">
                <LoaderCircle className="spin" />
                {busy}
              </div>
            )}
            <div ref={bottom} />
          </div>
        </div>
      )}
      <div className="chatSurface" inert={modal ? true : undefined}>
        <div className="column">
          {!hasChat && (
            <div className="greeting">
              <Flight />
              <h1>
                {tr("今天想")}
                <span>{tr("推广")}</span>
                {tr("什么？")}
              </h1>
              <p>
                {projects.length > 1
                  ? tr("粘贴新产品的网址，拖入 Mac 应用，或用 @ 选择已有产品。")
                  : tr("粘贴产品网址或拖入 Mac 应用，先看看它在海外怎么发。")}
              </p>
            </div>
          )}
          <div className="messageBox relative">
            {suggestions.length > 0 && (
              <div
                className="menu up mentions"
                role="listbox"
                aria-label={tr("选择产品")}
              >
                {suggestions.map((x, i) => (
                  <button
                    role="option"
                    aria-selected={candidate === i}
                    key={x.id}
                    id={"mention-" + i}
                    className={candidate === i ? "highlight" : ""}
                    onMouseEnter={() => highlight(i)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => mentionProduct(x)}
                  >
                    <ProductLabel p={x} />
                    <div className="spacer" />
                    <small>{tr(marketOf(x))}</small>
                  </button>
                ))}
              </div>
            )}
            {(media ||
              composer.source ||
              targets.length > 1 ||
              targets[0]?.id !== current) && (
              <div className="chips">
                {media && (
                  <button disabled={!!busy} onClick={removeVideo}>
                    <FileVideo />
                    {media.name} · {media.seconds.toFixed(1)} {tr("秒")}
                    <X size={14} />
                  </button>
                )}
                {composer.source && (
                  <button onClick={() => composerChange({ source: false })}>
                    <FileText />
                    {p.files.length} {unit("个产品片段", p.files.length)}
                    <X size={14} />
                  </button>
                )}
                {(targets.length > 1 || targets[0]?.id !== current) && (
                  <button disabled={!!busy} onClick={() => show("switch")}>
                    <Layers />
                    {targets.length > 1 ? display + " · " : ""}
                    {targets.map((t) => t.name).join(tr("、"))}
                  </button>
                )}
              </div>
            )}
            <textarea
              aria-label={tr("推广需求")}
              autoFocus
              ref={box}
              rows="1"
              value={ask}
              readOnly={!!busy}
              onChange={typeRequest}
              onKeyDown={inputKey}
              placeholder={
                media
                  ? tr("例如：明早 9 点发到默认账号，文案：…")
                  : active?.turns.at(-1)?.quick
                    ? tr("例如，改得更口语一点，或明早 9 点发到默认账号…")
                    : hasChat
                      ? tr("继续修改，或开始下一项任务…")
                      : p.demo
                        ? tr("输入官网地址，或告诉我你的推广目标…")
                        : tr("例如，帮 ") +
                          p.name +
                          tr(" 写一篇面向美国开发者的发布帖…")
              }
            />
            <div className="row composeTools">
              <div className="relative">
                <button
                  disabled={!!busy}
                  className="plus"
                  title={tr("添加素材")}
                  onClick={(e) => control(e, "add")}
                >
                  <Plus size={20} />
                </button>
                {menu === "add" && (
                  <div className="menu up">
                    <button onClick={() => quickStart()}>
                      <Monitor />
                      {tr("推广新产品")}
                    </button>
                    <button
                      onClick={() => show({ creative: true, pid: current })}
                    >
                      <Clapperboard />
                      {tr("制作推广素材")}
                    </button>
                    <button onClick={attach}>
                      <Video />
                      {tr("添加视频")}
                    </button>
                    {p.files.length > 0 &&
                      !media &&
                      targets.length === 1 &&
                      targets[0].id === current && (
                        <button
                          onClick={() =>
                            composerChange({ source: !composer.source })
                          }
                        >
                          <Paperclip />
                          {composer.source ? tr("取消附带") : tr("附带")}
                          {tr("产品片段")}
                        </button>
                      )}
                    <button onClick={() => show("import")}>
                      <FolderPlus />
                      {tr("添加产品")}
                    </button>
                    <button onClick={() => show("many")}>
                      <FolderOpen />
                      {tr("批量导入")}
                    </button>
                  </div>
                )}
              </div>
              <div className="relative">
                <button
                  className="choice"
                  onClick={(e) => control(e, "market")}
                >
                  <Globe2 />
                  {tr(composer.market) ||
                    (targets.length > 1
                      ? tr("按产品市场")
                      : tr(marketOf(targets[0] || p)))}
                  <ChevronDown size={13} />
                </button>
                {menu === "market" && (
                  <div className="menu up langList">
                    {["", ...markets].map((m) => (
                      <button
                        key={m}
                        onClick={() => composerChange({ market: m })}
                      >
                        {tr(m) || tr("跟随产品")}
                        {m === (composer.market || "") && <Check />}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="spacer" />
              <button
                className="choice model"
                disabled={!!busy}
                onClick={() => show("settings")}
              >
                <Sparkles />
                <span>{modelLabel}</span>
                <ChevronDown size={13} />
              </button>
              {busy ? (
                <button
                  className="send"
                  title={tr("停止后续任务")}
                  onClick={() => {
                    stop.current = true;
                    toast(tr("当前请求结束后停止"));
                  }}
                >
                  <Square size={15} />
                </button>
              ) : (
                <button
                  className="send"
                  aria-label={tr("发送")}
                  onClick={() => submit()}
                >
                  <ArrowUp size={21} />
                </button>
              )}
            </div>
          </div>
          {!hasChat ? (
            <div className="starters">
              <button
                disabled={!!busy}
                onClick={() =>
                  quickStart(p.demo ? { pick: true } : { current: true })
                }
              >
                {p.demo ? <Monitor size={16} /> : <Sparkles size={16} />}
                {p.demo ? tr("选择 Mac 应用") : tr("推广这款产品")}
              </button>
              <button
                onClick={() => {
                  startCampaign(scratch.current[current]?.campaign || {});
                }}
              >
                <CalendarDays size={16} />
                {drafts[current]?.campaign?.copy
                  ? tr("继续推广")
                  : tr("做推广计划")}
              </button>
              <button onClick={attach}>
                <Clapperboard size={16} />
                {tr("分发视频")}
              </button>
            </div>
          ) : (
            <div className="footHint">
              {busy
                ? tr("正在处理中…")
                : mode === "local"
                  ? tr("Enter 发送　·　Shift + Enter 换行")
                  : tr("发送时附带所选产品的公开档案，源码需手动附加")}
            </div>
          )}
        </div>
      </div>
      {modal === "switch" && (
        <ProductPicker
          s={s}
          choose={switchTo}
          manage={manage}
          add={() => show("import")}
          many={() => show("many")}
          close={close}
        />
      )}
      {modal === "many" && (
        <ImportMany
          projects={projects}
          done={(newPs) => {
            update({ current: newPs[0].id, projects: [...newPs, ...projects] });
            close();
            toast(tr("已添加 ") + newPs.length + unit(" 款产品", newPs.length));
          }}
          close={close}
        />
      )}
      {modal?.creative && (
        <Creative
          p={targetProject}
          mode={mode}
          close={close}
          hasMedia={!!uploads[targetProject.id]}
          toast={toast}
          finish={(video, caption) => {
            changeMedia(targetProject.id, video);
            composerChange({ targets: [targetProject.id], source: false });
            videoFlow(tr("分发视频，文案：") + caption);
          }}
        />
      )}
      {modal?.research && (
        <Research
          project={targetProject}
          initial={modal.query}
          mode={mode}
          close={modal.back ? () => show(modal.back) : close}
          save={(v) => patchProject(targetProject.id, { research: v })}
          apply={(v) => {
            const base = modal.back?.campaign;
            const goal =
              (base?.goal || tr("推广 ") + targetProject.name) +
              tr("，围绕 ") +
              v.query +
              tr("。") +
              (v.summary || tr("结合用户的具体使用情境，邀请试用。"));
            startCampaign(
              { ...base, goal: goal.slice(0, 450), copy: null },
              targetProject,
            );
          }}
        />
      )}
      {modal?.campaign && !modal.settings && (
        <CampaignEditor
          key={targetProject.id}
          input={modal.campaign}
          project={targetProject}
          saved={modal.prior}
          mode={mode}
          modelLabel={modelLabel}
          store={(v) => {
            if (
              v.copy ||
              !scratch.current[v.pid]?.campaign?.copy ||
              v.cid === scratch.current[v.pid]?.campaign?.cid
            )
              remember(v.pid, "campaign", v);
          }}
          settings={(v) => show({ ...modal, campaign: v, settings: "cli" })}
          connect={(identifier, v) =>
            show({
              onboarding: true,
              focused: true,
              pid: v.pid,
              selected: [identifier],
              back: { ...modal, campaign: v },
            })
          }
          research={(v) =>
            show({
              research: true,
              pid: v.pid,
              back: { ...modal, campaign: v },
            })
          }
          close={close}
          toast={toast}
          finish={(plan, count) => {
            remember(plan.pid, "campaign", null);
            turnFor(plan.goal, [plan.pid], {
              campaign: {
                id: plan.cid,
                pid: plan.pid,
                count,
                name: targetProject.name,
              },
            });
            close();
          }}
        />
      )}
      {modal?.growth && (
        <Growth
          project={targetProject}
          initial={modal.cid}
          close={close}
          toast={toast}
          records={() => records(targetProject.id)}
          start={(v) => startCampaign(v, targetProject)}
        />
      )}
      {modal?.quick && (
        <QuickStart
          input={modal.quick}
          projects={projects}
          mode={mode}
          modelLabel={modelLabel}
          market={composer.market}
          settings={() => show({ ...modal, settings: "cli" })}
          close={close}
          done={saveQuick}
          campaign={importForCampaign}
        />
      )}
      {(modal === "settings" || modal?.settings) && (
        <Settings
          configs={configs}
          project={p}
          access={access}
          setAccess={setAccess}
          mode={mode}
          initialMode={modal?.settings || (mode === "local" ? "cli" : mode)}
          close={
            modal?.campaign
              ? () => show({ ...modal, settings: undefined })
              : modal?.quick
                ? () => show({ quick: modal.quick })
                : close
          }
          done={(m, r, cleared) => {
            if (r) K({ ...configs, [m]: r });
            update({ mode: cleared ? (m === mode ? "local" : mode) : m });
            if (modal?.campaign) show({ ...modal, settings: undefined });
            else if (modal?.quick) show({ quick: modal.quick });
            else close();
            toast(
              cleared
                ? tr("密钥已清除")
                : m === "local"
                  ? tr("已停用创作工具，配置已保留")
                  : tr("连接设置已保存，输入内容已保留"),
            );
          }}
        />
      )}
      {modal?.connect && (
        <Modal title={tr("选择创作方式")} close={close}>
          <p>
            {tr(
              "选择电脑上已登录的 AI 工具，或使用服务商的 API Key，就能按要求创作和改稿。发送时会附带产品档案，默认不附加源文件。",
            )}
          </p>
          <button className="dark" onClick={() => show("settings")}>
            <Sparkles />
            {tr("连接 AI")}
          </button>
          <button className="sub" onClick={() => submit(true)}>
            {tr("先试英文模板，仅填入产品信息")}
          </button>
        </Modal>
      )}
      {modal?.review && (
        <Modal
          title={tr("确认创作 · ") + modal.review.length + tr(" 份")}
          wide
          close={close}
        >
          <p>
            {tr("将通过")} {modelLabel}{" "}
            {tr("分别发送以下请求。每篇独立保存，不会自动发布。")}
          </p>
          {modal.review.map((r, i) => (
            <details key={i}>
              <summary>
                {r.project.name} · {channels[r.ch][0]} · {tr(r.market)}
              </summary>
              <pre>{r.request}</pre>
            </details>
          ))}
          <button className="dark" onClick={modal.generate}>
            {tr("确认生成")}
          </button>
        </Modal>
      )}
      {(modal === "profile" || modal === "import") && (
        <Profile
          project={modal === "profile" ? p : null}
          projects={projects}
          close={close}
          many={() => show("many")}
          done={productSaved}
          remove={removeProject}
          mode={mode}
          connection={configs[mode]}
        />
      )}
      {modal?.history && (
        <History
          s={s}
          startTab={modal.tab}
          close={close}
          choose={chatOpen}
          edit={edit}
          showRecords={(x, id) =>
            x === "推广效果"
              ? show({ growth: true, pid: id || current })
              : x === "营销日历"
                ? show({ calendar: true, filter: id })
                : records(id || current)
          }
        />
      )}
      {modal?.calendar && (
        <Modal title={tr("营销日历")} wide close={close}>
          <Calendar
            s={s}
            activity={activity}
            edit={edit}
            records={records}
            filter={modal.filter}
          />
        </Modal>
      )}
      {modal?.item && (
        <Editor
          item={modal.item}
          product={product(modal.item.pid)}
          close={close}
          plan={modal.plan}
          save={saveItem}
          toast={toast}
          publish={(d) => {
            saveItem(d);
            videoFlow("", d);
          }}
          remove={() =>
            erase(
              tr("删除内容？"),
              tr("删除后这篇内容会同时从记录和对话中移除。"),
              () => {
                update({ items: items.filter((x) => x.id !== modal.item.id) });
                close();
              },
              modal,
            )
          }
        />
      )}
      {modal?.fn && (
        <Modal title={modal.title} close={() => show(modal.back)}>
          <p>{modal.desc}</p>
          <button className="dark" onClick={modal.fn}>
            {tr("确认删除")}
          </button>
        </Modal>
      )}
      {modal?.onboarding && (
        <Onboarding
          key={targetProject.id}
          project={targetProject}
          saved={drafts[targetProject.id]?.onboarding}
          initial={modal.email}
          focused={modal.focused}
          onConnected={(id) => {
            if (modal.back?.campaign) {
              const c = modal.back.campaign;
              show({
                ...modal.back,
                campaign: { ...c, ids: [...new Set([...(c.ids || []), id])] },
              });
            } else if (modal.back) show(modal.back);
            else close();
          }}
          selected={modal.selected}
          remember={(v) => remember(targetProject.id, "onboarding", v)}
          bindAccount={async (id, makeDefault) => {
            const verified = (
              await call("direct", { action: "view" })
            ).accounts.find((a) => a.id === id);
            const project = latest.current.projects.find(
              (p) => p.id === targetProject.id,
            );
            if (!verified || !project) return false;
            const links = [
              ...new Set([
                ...(project.localLinks || project.directIds || []),
                id,
              ]),
            ];
            const defaults = [
              ...new Set([
                ...(project.directIds || []),
                ...(makeDefault && !verified.manual ? [id] : []),
              ]),
            ];
            return patchProject(project.id, {
              localLinks: links,
              directIds: defaults,
            });
          }}
          close={modal.back ? () => show(modal.back) : close}
          toast={toast}
          onBusy={Lock}
        />
      )}
      {modal?.section && (
        <Modal
          title={
            modal.section === "视频分发" ? tr("分发内容") : tr(modal.section)
          }
          wide
          close={!publishing && close}
        >
          <Publish
            cancel={close}
            openOnboarding={(provider) =>
              show({
                onboarding: true,
                pid: targetProject.id,
                selected: provider ? [provider] : undefined,
                focused: !!provider,
                back: provider ? modal : undefined,
              })
            }
            section={modal.section}
            record={modal.record}
            seed={modal.seed}
            onVideo={(v) => changeMedia(targetProject.id, v)}
            products={projects}
            project={targetProject}
            items={items.filter((x) => x.pid === targetProject.id)}
            mode={mode}
            configs={configs}
            toast={toast}
            onBusy={Lock}
            patch={(changes) => patchProject(targetProject.id, changes)}
            scratch={drafts[targetProject.id] || {}}
            remember={(section, v) => remember(targetProject.id, section, v)}
            save={(ids, l) => {
              patchProject(targetProject.id, {
                [l ? "directIds" : "distribution"]: ids,
              });
              toast(tr("默认账号已保存"));
            }}
            finish={(job, route) => {
              if (route === "direct" && job?.format !== "text")
                changeMedia(targetProject.id, null);
              else if (
                route !== "direct" &&
                modal.seed?.sourceToken &&
                modal.seed.sourceToken === media?.token &&
                current === targetProject.id
              )
                removeVideo();
              if (job && current === targetProject.id)
                turnFor(modal.text || tr("分发视频"), [current], {
                  job: {
                    route,
                    pid: current,
                    id: job.id,
                    name: job.name,
                    label: job.rows.every((r) => r.state === "HANDOFF")
                      ? tr("待官网提交")
                      : {
                          now: tr("已进入发布队列"),
                          schedule: tr("已安排发布"),
                          export: tr("已导出"),
                          draft: tr("草稿已保存"),
                        }[job.type],
                  },
                });
              close();
            }}
          />
        </Modal>
      )}
      {modal === "seo" && (
        <Modal title={tr("本地检查")} wide close={close}>
          <div className="stack">
            <SEO
              project={p}
              edit={() => show("profile")}
              make={() => {
                composerChange({ ask: tr("为{0}写一篇 SEO 文章", p.name) });
                close();
              }}
            />
          </div>
        </Modal>
      )}
      {modal === "channels" && (
        <Modal title={tr("推广渠道")} wide close={close}>
          <ProductLabel p={p} />
          {channels.map(
            ([name, type, url, hint], i) =>
              url && (
                <div className="between" key={name}>
                  <div>
                    <b>{name}</b>
                    <p>{tr(hint)}</p>
                  </div>
                  <select
                    value={p.progress?.[i] || "未开始"}
                    onChange={(e) =>
                      patchProject(p.id, {
                        progress: { ...p.progress, [i]: e.target.value },
                      })
                    }
                  >
                    {["未开始", "准备中", "已提交", "已上线"].map((x) => (
                      <option key={x} value={x}>
                        {tr(x)}
                      </option>
                    ))}
                  </select>
                  <button className="icon" onClick={() => call("link", url)}>
                    <ArrowUpRight />
                  </button>
                </div>
              ),
          )}
        </Modal>
      )}
      {news && (
        <Modal title={tr("通知与更新")} close={closeNews}>
          <p>
            {tr("当前版本 v")}
            {news.installed}
          </p>
          {news.latest && (
            <button className="dark" onClick={() => call("downloadApp")}>
              {tr("下载新版 v")}
              {news.latest}
            </button>
          )}
          {!news.notices.length && <p>{tr("暂无新通知")}</p>}
          {news.notices.map((item) => (
            <section key={item.id} style={{ marginTop: 20 }}>
              <h3>{item.title}</h3>
              <p style={{ whiteSpace: "pre-line", overflowWrap: "anywhere" }}>
                {item.body}
              </p>
              {item.cta && item.cta.action !== "none" && (
                <button
                  className="dark"
                  onClick={() =>
                    item.cta.action === "url"
                      ? call("link", item.cta.url)
                      : call("downloadApp")
                  }
                >
                  {item.cta.label} ↗
                </button>
              )}
            </section>
          ))}
        </Modal>
      )}
      {message && <div className="toast">{message}</div>}
    </div>
  );
}
createRoot(document.querySelector("#root")).render(<AccountGate App={App} />);
