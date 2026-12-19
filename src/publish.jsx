import { unit, tr, diagnostic, dateLocale } from "../shared/locale.mjs";
import { contentTitle } from "./data";
import sites from "../shared/platforms.json";
import { Bindings, Variants, linksFor } from "./targets";
import { ProductLabel } from "./brand";
import { DirectAccounts, LocalRecords } from "./direct";
import React, { useEffect, useState } from "react";
import {
  Upload,
  RefreshCw,
  Plus,
  Send,
  ExternalLink,
  Video,
  LoaderCircle,
  Users,
  UserRoundPlus,
  CalendarClock,
} from "lucide-react";
import { call, Modal } from "./dialogs";

const status = {
  QUEUE: "已提交 · 等待发布",
  PUBLISHED: "已发布",
  DRAFT: "远端草稿",
  ERROR: "平台发布失败",
  UNKNOWN: "待核实 · 请检查 Postiz",
  FAILED: "未提交",
  PREPARING: "准备中或已中断",
};
const remoteTypes = {
  now: "立即发布",
  schedule: "定时发布",
  draft: "仅存远端草稿",
};
export default function Publish(props) {
  const [local, L] = useState(props.record?.route !== "distribution");
  return (
    <Publisher key={String(local)} {...props} local={local} switchMode={L} />
  );
}
function Publisher({
  project,
  items,
  save,
  toast,
  local,
  switchMode,
  record,
  mode,
  configs,
  scratch,
  remember,
  products,
  patch,
  section,
  seed,
  finish,
  onBusy,
  onVideo,
  cancel,
  openOnboarding,
}) {
  const route = local ? "direct" : "distribution";
  const [variant, VariantsOpen] = useState(false);
  const saved = scratch[route];
  const api = (action, data) =>
    call(local ? "direct" : "distribution", { action, data });
  const types = local
    ? {
        now: tr("立即发布"),
        schedule: tr("定时发布"),
        draft: tr("本机草稿"),
        export: tr("本地导出"),
      }
    : Object.fromEntries(
        Object.entries(remoteTypes).map(([k, v]) => [k, tr(v)]),
      );
  const [state, S] = useState(null),
    [tab, T] = useState(section || "视频分发"),
    [busy, B] = useState(""),
    [err, E] = useState(""),
    [key, K] = useState(""),
    [base, U] = useState(""),
    [provider, H] = useState("youtube"),
    [plan, P] = useState(null),
    [video, V] = useState(null),
    [confirm, C] = useState(false);
  const [d, D] = useState({
    ids: (local ? project.directIds : project.distribution) || [],
    exportIds: ["export-instagram", "export-linkedin"],
    format: "video",
    videoUrl: "",
    articleTitle: "",
    title: "",
    caption: "",
    type: "now",
    date: "",
    visibility: "",
    kids: "",
    ai: false,
    paid: false,
    variants: {},
    ...saved,
    ...(section === "视频分发" && seed?.route === route ? seed.values : {}),
  });
  const set = (diff) => {
    const next = {
      ...d,
      ...("caption" in diff ? { variants: {} } : {}),
      ...diff,
    };
    D(next);
    remember(route, next);
    E("");
  };
  async function run(text, fn) {
    E("");
    B(text);
    onBusy?.(true);
    try {
      await fn();
    } catch (e) {
      E(e.message);
      P(null);
      S(await api("view"));
    } finally {
      B("");
      onBusy?.(false);
    }
  }
  useEffect(() => {
    run(tr("读取账号"), async () => {
      const x = await api("view");
      S(x);
      U(x.base);
      if (section !== "视频分发") return;
      if (!x.connected) {
        T("渠道账号");
        return;
      }
      const active = linksFor(project, local, x.base);
      const accounts = x.accounts.filter(
        (a) => a.supported && !a.disabled && active.includes(a.id),
      );
      const cmd = seed?.route === route ? seed.command : null;
      let diff = {},
        missing = false;
      const resume =
        cmd &&
        seed.sourceToken &&
        seed.sourceToken === saved?.sourceToken &&
        saved?.userText === seed.userText;
      if (resume) {
        diff = { ...saved };
        D(diff);
      } else if (cmd) {
        diff = {
          ...seed.values,
          sourceToken: seed.sourceToken,
          userText: seed.userText,
        };
        if (!cmd.type && !accounts.length && local && diff.format !== "text")
          diff.type = "export";
        if (
          local &&
          diff.type !== "export" &&
          !cmd.platforms.length &&
          cmd.type &&
          !/默认账号|默认渠道|所有账号|所有渠道/.test(cmd.destination || "") &&
          /(?:发到|发布到|发至|发往|投放到|发给|post to|publish to).+/i.test(
            cmd.destination || "",
          )
        ) {
          diff.ids = [];
          missing = tr("指定渠道");
        }
        const pool = diff.type === "export" ? x.packages : accounts;
        if (cmd.platforms.length) {
          diff[diff.type === "export" ? "exportIds" : "ids"] = pool
            .filter((a) =>
              cmd.platforms.includes(
                a.identifier.replace("-page", "").replace("-standalone", ""),
              ),
            )
            .map((a) => a.id);
          const absent = cmd.platforms.filter(
            (code) =>
              !pool.some(
                (a) =>
                  a.identifier
                    .replace("-page", "")
                    .replace("-standalone", "") === code,
              ),
          );
          missing = absent.map((key) => sites[key]?.name || key).join(tr("、"));
          if (missing) diff[diff.type === "export" ? "exportIds" : "ids"] = [];
        }
        set(diff);
        if (missing)
          E(tr("当前未关联或不支持 ") + missing + tr("，请检查下方目标。"));
      } else if (local && !accounts.length && !saved?.type)
        D((v) => ({ ...v, type: "export" }));
      const isText =
        local && (diff.format || d.format) === "text" && diff.type !== "export";
      const v = isText
        ? null
        : !local && seed?.sourceToken
          ? await call("reuseMedia", {
              pid: project.id,
              token: seed.sourceToken,
            })
          : await call("restoreMedia", { pid: project.id, route });
      if (v) V(v);
      const chosen =
        diff.type === "export" ? diff.exportIds || d.exportIds : diff.ids;
      const pool = diff.type === "export" ? x.packages : accounts;
      const ready =
        chosen?.length &&
        chosen.every((id) =>
          pool.some(
            (a) =>
              a.id === id &&
              a.identifier !== "youtube" &&
              (!isText ||
                !["video", "inbox"].includes(sites[a.identifier]?.mode)) &&
              (!local || isText || a.identifier !== "threads" || diff.videoUrl),
          ),
        );
      if (
        cmd &&
        (v || isText) &&
        cmd.type &&
        !missing &&
        ready &&
        diff.caption.trim() &&
        (diff.type !== "schedule" || Date.parse(diff.date) > Date.now())
      ) {
        const payload = {
          ...d,
          ...diff,
          ids: chosen,
          token: v?.token,
          pid: project.id,
          date:
            diff.type === "schedule" ? new Date(diff.date).toISOString() : "",
        };
        P(await api("preview", payload));
      }
    });
  }, []);
  useEffect(() => {
    if (!local || tab !== "发布记录") return;
    const timer = setInterval(
      () =>
        api("view")
          .then(S)
          .catch(() => {}),
      2500,
    );
    return () => clearInterval(timer);
  }, [tab]);
  useEffect(() => {
    if (state && record?.jobId && tab === "发布记录") {
      const node = document.getElementById("job-" + record.jobId);
      if (node) {
        node.scrollIntoView({ block: "center" });
        node.classList.add("located");
      }
    }
  }, [!!state, tab, record?.jobId]);
  if (!state) return <p>{err || tr("正在读取发布设置…")}</p>;
  const offline = local && d.type === "export";
  const textOnly = local && !offline && d.format === "text";
  const selection = offline ? "exportIds" : "ids";
  const linked = linksFor(project, local, state.base);
  const accounts = state.accounts,
    available = offline
      ? state.packages
      : accounts.filter(
          (a) => linked.includes(a.id) && a.supported && !a.disabled,
        ),
    selected = available.filter((a) => d[selection].includes(a.id)),
    ids = selected.map((a) => a.id);
  const jobs = state.jobs.filter((j) => j.pid === project.id);
  const yt = selected.some((x) => x.identifier === "youtube");
  const payload = {
    ...d,
    format: textOnly ? "text" : "video",
    videoUrl: local ? d.videoUrl : "",
    pid: project.id,
    ids,
    token: textOnly ? null : video?.token,
    date: d.type === "schedule" && d.date ? new Date(d.date).toISOString() : "",
  };
  async function bind(list, preferred) {
    const kept = d.ids.filter((id) => list.includes(id));
    const defaults = (
      preferred ||
      (local ? project.directIds : project.distribution) ||
      []
    ).filter((id) => list.includes(id));
    const saved = await patch(
      local
        ? { localLinks: list, directIds: defaults }
        : { remoteLinks: list, distribution: defaults, remoteBase: state.base },
    );
    if (!saved) return;
    if (section === "视频分发") set({ ids: preferred ? defaults : kept });
    toast(tr("已保存「") + project.name + tr("」的账号关联"));
  }
  function sync(data) {
    run(tr("正在同步账号"), async () => {
      const r = await api("sync", data);
      S(r);
      K("");
      U(r.base);
      toast(
        tr("已同步 ") + r.accounts.length + unit(" 个账号", r.accounts.length),
      );
    });
  }
  function publish() {
    run(
      local
        ? tr("正在本机处理，请保持应用开启…")
        : tr("正在转码、上传并提交，请保持应用开启…"),
      async () => {
        const x = await api("publish", {
          ...payload,
          fingerprint: plan.fingerprint,
        });
        S(x);
        P(null);
        T("发布记录");
        V(null);
        set({
          caption: "",
          userText: "",
          sourceToken: null,
          title: "",
          paid: false,
          ai: false,
          visibility: "",
          kids: "",
          type: offline ? "export" : "draft",
          date: "",
          ids: (
            (local ? project.directIds : project.distribution) || []
          ).filter((id) => linked.includes(id)),
        });
        if (!textOnly && video)
          await call("clearMedia", {
            pid: project.id,
            route,
            token: video.token,
          });
        toast(local ? tr("本机任务已保存") : tr("已提交，请查看各账号回执"));
        finish?.(
          x.jobs.find((j) => j.pid === project.id),
          route,
        );
      },
    );
  }
  function toggle(id) {
    set({
      [selection]: ids.includes(id)
        ? ids.filter((x) => x !== id)
        : [...ids, id],
    });
  }
  return (
    <div
      className={
        "publish" + (local && tab === "渠道账号" ? " directSettings" : "")
      }
    >
      <div className="between routeBar">
        <ProductLabel p={project} />
        <div className="row">
          {local && tab === "渠道账号" && openOnboarding && (
            <button
              className="outline"
              disabled={!!busy}
              onClick={() => openOnboarding()}
              title={tr("用邮箱批量开通渠道")}
            >
              <UserRoundPlus size={16} />
              {tr("批量开通渠道")}
            </button>
          )}
          {state.connected && !local && tab === "渠道账号" && (
            <button
              className="outline"
              disabled={!!busy}
              onClick={() => sync()}
            >
              <RefreshCw />
              {tr("同步账号")}
            </button>
          )}
          {section === "视频分发" && (
            <button
              className="sub"
              disabled={!!busy}
              onClick={() => T(tab === "渠道账号" ? "视频分发" : "渠道账号")}
            >
              {tab === "渠道账号" ? tr("返回分发") : tr("管理账号")}
            </button>
          )}
          <select
            value={route}
            disabled={!!busy}
            aria-label={tr("发布方式连接")}
            onChange={(e) => switchMode(e.target.value === "direct")}
          >
            <option value="direct">{tr("本机直连")}</option>
            <option value="distribution">{tr("Postiz · 可选")}</option>
          </select>
        </div>
      </div>
      {err && <p className="err notice">{err}</p>}
      {busy && !plan && (
        <div className="notice row">
          <LoaderCircle className="spin" />
          {busy}
        </div>
      )}
      <fieldset disabled={!!busy}>
        {tab === "渠道账号" &&
          !local &&
          accounts.some((a) => a.supported && !a.disabled) && (
            <Bindings
              {...{
                accounts,
                products,
                project,
                local,
                base: state.base,
                apply: bind,
                linked,
                jobs,
              }}
            />
          )}
        {tab === "渠道账号" && local && (
          <DirectAccounts
            clearError={() => E("")}
            openOnboarding={openOnboarding}
            initialProvider={record?.provider || seed?.command?.platforms?.[0]}
            {...{
              accounts,
              project,
              products,
              jobs,
              linked,
              apply: bind,
              run,
              api,
              S: async (x, makeDefault) => {
                S(x);
                const added = x.accounts.find((a) => a.id === x.connectedId);
                if (added) {
                  const links = new Set([...linked, added.id]);
                  const preferred = new Set(
                    (project.directIds || []).filter(
                      (id) =>
                        links.has(id) && x.accounts.some((a) => a.id === id),
                    ),
                  );
                  if (makeDefault && !added.manual) preferred.add(added.id);
                  const saved = await patch({
                    localLinks: [...links],
                    directIds: [...preferred],
                  });
                  if (!saved) throw Error(tr("账号已保存，请重试保存产品关联"));
                  if (section === "视频分发" && (!available.length || offline))
                    set({ type: !offline ? d.type : "draft", ids: [added.id] });
                }
                if (x.accounts.length < state.accounts.length)
                  await bind(
                    linked.filter((id) => x.accounts.some((a) => a.id === id)),
                  );
              },
              toast,
            }}
          />
        )}
        {tab === "渠道账号" && !local && (
          <>
            <div className="card stack">
              <div className="between">
                <h3>{tr("Postiz 发布服务")}</h3>
                <button
                  className="sub"
                  onClick={() =>
                    call(
                      "link",
                      "https://docs.postiz.com/general/settings/developers",
                    )
                  }
                >
                  <ExternalLink />
                  {tr("获取密钥说明")}
                </button>
              </div>
              {!state.connected ? (
                <>
                  <p>
                    {tr(
                      "连接云端或自托管 Postiz，统一授权多个社交账号。视频和文案将上传至你指定的服务。需要开通 API 权限。",
                    )}
                  </p>
                  <label>
                    {tr("API 地址")}
                    <input value={base} onChange={(e) => U(e.target.value)} />
                  </label>
                  <label>
                    Postiz API Key
                    <input
                      type="password"
                      placeholder={tr("密钥通过系统加密保存在本机")}
                      value={key}
                      onChange={(e) => K(e.target.value)}
                    />
                  </label>
                  <div className="end">
                    <button
                      className="dark"
                      disabled={!key.trim() || !base.trim()}
                      onClick={() => sync({ base, key })}
                    >
                      {tr("连接并同步账号")}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="between">
                    <p>{state.base}</p>
                    <button className="err" onClick={() => C(true)}>
                      {tr("断开连接")}
                    </button>
                  </div>
                  <div className="row">
                    <select
                      aria-label={tr("授权平台")}
                      value={provider}
                      onChange={(e) => H(e.target.value)}
                    >
                      {state.providers
                        .filter((x) => x.id !== "bluesky")
                        .map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.name}
                          </option>
                        ))}
                    </select>
                    <button
                      className="dark"
                      onClick={() =>
                        run(tr("正在申请授权"), async () => {
                          await api("authorize", { id: provider });
                          toast(tr("请在浏览器中完成授权，然后同步账号"));
                        })
                      }
                    >
                      <Plus />
                      {tr("添加账号")}
                    </button>
                  </div>
                  <p>
                    {tr(
                      "首次连接需在浏览器完成授权，返回后点击「同步账号」。Bluesky 请先在 Postiz 绑定。",
                    )}
                  </p>
                </>
              )}
            </div>
            <div className="card stack">
              <div className="row">
                <Users />
                <h3>{tr("账号列表")}</h3>
              </div>
              {accounts.map((a) => (
                <div key={a.id} className="between account">
                  <div>
                    <b>
                      {a.provider}　{a.name}
                    </b>
                    <p>{a.handle || a.id}</p>
                  </div>
                  <div className="row">
                    <span
                      className={a.supported && !a.disabled ? "ok" : "muted"}
                    >
                      {a.disabled
                        ? tr("已停用或授权失效")
                        : a.supported
                          ? tr("支持视频")
                          : tr("仅同步")}
                    </span>
                    {a.supported && a.identifier !== "bluesky" && (
                      <button
                        className="under"
                        onClick={() =>
                          run(tr("请求重新授权"), async () => {
                            await api("authorize", {
                              id: a.identifier,
                              refresh: a.id,
                            });
                            toast(tr("授权后请同步账号"));
                          })
                        }
                      >
                        {tr("重新授权")}
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {!accounts.length && (
                <p>
                  {tr(
                    "暂无已连接的账号。支持 YouTube、Instagram、LinkedIn、Facebook、X、Threads 和 Bluesky 视频分发。",
                  )}
                </p>
              )}
            </div>
          </>
        )}
        {tab === "视频分发" && (
          <div className="distribution">
            <div className="card stack">
              <div className="between">
                <h3>{textOnly ? tr("文字内容") : tr("视频与文案")}</h3>
                {local && !offline && (
                  <div className="tabs">
                    <button
                      className={textOnly ? "selected" : ""}
                      onClick={() => set({ format: "text", videoUrl: "" })}
                    >
                      {tr("文字")}
                    </button>
                    <button
                      className={!textOnly ? "selected" : ""}
                      onClick={() => set({ format: "video" })}
                    >
                      {tr("视频")}
                    </button>
                  </div>
                )}
              </div>
              {!textOnly && (
                <button
                  className="drop"
                  onClick={() =>
                    run(tr("读取视频"), async () => {
                      const v = await api("video", project.id);
                      if (v) {
                        V(v);
                        if (local) onVideo?.(v);
                      }
                    })
                  }
                >
                  {video ? (
                    <>
                      <Video />
                      <b>{video.name}</b>
                      <small>
                        {video.width} × {video.height}　
                        {video.seconds.toFixed(1)} {tr("秒　·　更换视频")}
                      </small>
                    </>
                  ) : (
                    <>
                      <Upload />
                      <strong>{tr("选择本地视频")}</strong>
                      <small>{tr("MP4、MOV、WebM · 自动适配画幅")}</small>
                    </>
                  )}
                </button>
              )}
              {local &&
                !offline &&
                selected.some((a) =>
                  [
                    "reddit",
                    "devto",
                    "producthunt",
                    "hackernews",
                    "medium",
                  ].includes(a.identifier),
                ) && (
                  <label>
                    {tr("文章标题")}
                    <input
                      placeholder={tr("默认提取文案首行")}
                      value={d.articleTitle || ""}
                      onChange={(e) => set({ articleTitle: e.target.value })}
                    />
                  </label>
                )}
              {local &&
                !offline &&
                selected.some((a) => a.identifier === "threads") && (
                  <label>
                    {tr("Threads 公开视频直链")}
                    {textOnly ? tr("（可选）") : ""}
                    <input
                      placeholder="https://…/video.mp4"
                      value={d.videoUrl || ""}
                      onChange={(e) => set({ videoUrl: e.target.value })}
                    />
                    <small>
                      {tr("平台会抓取公开链接，不能读取本机文件。")}
                    </small>
                  </label>
                )}
              <div className="between">
                <b>{tr("发布文案")}</b>
                <select
                  aria-label={tr("导入文案")}
                  value=""
                  onChange={(e) =>
                    set({
                      caption:
                        items.find((x) => x.id === e.target.value)?.body || "",
                    })
                  }
                >
                  <option value="" disabled>
                    {tr("从内容库导入")}
                  </option>
                  {items.map((x) => (
                    <option key={x.id} value={x.id}>
                      {contentTitle(x, project)}
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                rows="6"
                value={d.caption}
                onChange={(e) => set({ caption: e.target.value })}
                placeholder={tr("输入一次文案，自动适配各账号的字数限制…")}
              />
              <div className="between">
                <small>
                  {d.caption.length}{" "}
                  {unit("字符 · 本机自动保存", d.caption.length)}
                </small>
                <button
                  className="sub"
                  disabled={!ids.length || !d.caption.trim()}
                  onClick={() => VariantsOpen(true)}
                >
                  {tr("分渠道文案")}
                  {ids.filter((id) => d.variants?.[id]).length
                    ? tr(" · 已定制")
                    : ""}
                </button>
              </div>
              {yt && !textOnly && (
                <>
                  <input
                    placeholder={tr("YouTube 标题 · 默认提取第一行")}
                    value={d.title}
                    onChange={(e) => set({ title: e.target.value })}
                  />
                  <div className="row">
                    <select
                      aria-label={tr("可见范围")}
                      value={d.visibility}
                      onChange={(e) => set({ visibility: e.target.value })}
                    >
                      <option value="">{tr("选择可见范围")}</option>
                      <option value="public">{tr("公开")}</option>
                      <option value="private">{tr("私密")}</option>
                      <option value="unlisted">{tr("不公开列出")}</option>
                    </select>
                    <select
                      value={d.kids}
                      onChange={(e) => set({ kids: e.target.value })}
                    >
                      <option value="">{tr("沿用频道受众设置")}</option>
                      <option value="no">{tr("非儿童内容")}</option>
                      <option value="yes">{tr("儿童内容")}</option>
                    </select>
                  </div>
                </>
              )}
              {!textOnly && (!local || offline || yt) && (
                <label className="row">
                  <input
                    type="checkbox"
                    checked={d.ai}
                    onChange={(e) => set({ ai: e.target.checked })}
                  />
                  {local && !offline ? "YouTube · " : ""}
                  {tr("含逼真的 AI 生成或合成画面")}
                </label>
              )}
              {(!local || offline) && (
                <label className="row">
                  <input
                    type="checkbox"
                    checked={d.paid}
                    onChange={(e) => set({ paid: e.target.checked })}
                  />
                  {tr("付费合作（X、Instagram）")}
                </label>
              )}
            </div>
            <div className="card stack">
              <div className="row">
                <CalendarClock />
                <h3>{tr("发布方式")}</h3>
              </div>
              <select
                aria-label={tr("发布方式")}
                value={d.type}
                onChange={(e) => set({ type: e.target.value })}
              >
                {Object.entries(types).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
              {d.type === "schedule" && (
                <label>
                  {tr("本机时间")}
                  <input
                    type="datetime-local"
                    value={d.date}
                    onChange={(e) => set({ date: e.target.value })}
                  />
                </label>
              )}
              <div className="between">
                <h3>
                  {offline ? tr("导出平台") : tr("分发账号")} ·{" "}
                  {selected.length}
                </h3>
                <button className="sub" onClick={() => T("渠道账号")}>
                  {offline ? tr("绑定账号") : tr("管理账号")}
                </button>
              </div>
              {available.map((a) => (
                <label className="row account" key={a.id}>
                  <input
                    type="checkbox"
                    checked={ids.includes(a.id)}
                    onChange={() => toggle(a.id)}
                  />
                  <span>
                    {a.provider}　{!offline && a.name}
                    <small>
                      {a.handle
                        ? "@" + a.handle
                        : local && !offline
                          ? " · " + tr(sites[a.identifier]?.badge)
                          : ""}
                    </small>
                  </span>
                </label>
              ))}
              {!available.length ? (
                <button className="outline" onClick={() => T("渠道账号")}>
                  <Plus />
                  {accounts.length
                    ? tr("选择本产品关联账号")
                    : tr("连接渠道账号")}
                </button>
              ) : (
                <div className="between">
                  <button
                    className="sub"
                    onClick={() =>
                      set({
                        [selection]:
                          ids.length === available.length
                            ? []
                            : available.map((a) => a.id),
                      })
                    }
                  >
                    {ids.length === available.length
                      ? tr("清空")
                      : tr("全选可用账号")}
                  </button>
                  {!offline && (
                    <button className="under" onClick={() => save(ids, local)}>
                      {tr("保存为项目默认")}
                    </button>
                  )}
                </div>
              )}
              <p>
                {offline
                  ? tr(
                      "离线生成视频、文案和发布参数，文件保存在此 Mac。无需账号，不上传。",
                    )
                  : local
                    ? d.type === "draft"
                      ? tr("草稿只保存在本机，不上传。")
                      : tr(
                          "直连内容可能公开，官网提交需要手动完成。定时任务需要应用运行，到期未执行会在下次运行时补发。",
                        )
                    : tr(
                        "本地转为 H.264 MP4。预览时只向发布服务获取账号规则，确认后上传。",
                      )}
              </p>
              <button
                className="dark publishAction"
                disabled={
                  (!textOnly && !video) ||
                  !ids.length ||
                  !d.caption.trim() ||
                  (d.type === "schedule" && !(Date.parse(d.date) > Date.now()))
                }
                onClick={() =>
                  run(tr("获取渠道规则"), async () =>
                    P(await api("preview", payload)),
                  )
                }
              >
                <Send />
                {tr("生成分发预览")}
              </button>
            </div>
          </div>
        )}
        {tab === "发布记录" && local && (
          <LocalRecords {...{ jobs, run, api, S, types }} />
        )}
        {tab === "发布记录" && !local && (
          <>
            {!jobs.length && (
              <div className="empty">
                <CalendarClock />
                {tr("此项目暂无分发记录")}
              </div>
            )}
            {jobs.map((j) => (
              <div className="card stack" id={"job-" + j.id} key={j.id}>
                <div className="between">
                  <b>
                    {j.name} · {types[j.type]}
                  </b>
                  <button
                    className="sub"
                    disabled={!state.connected}
                    onClick={() =>
                      run(tr("正在查询"), async () =>
                        S(await api("refresh", j.id)),
                      )
                    }
                  >
                    <RefreshCw />
                    {tr("刷新结果")}
                  </button>
                </div>
                <small>
                  {new Date(j.date).toLocaleString(dateLocale)} · {j.base}
                </small>
                {j.rows.map((r) => (
                  <div className="between account" key={r.id}>
                    <span>
                      {r.provider} · {r.name}
                      <p>{r.postId}</p>
                    </span>
                    <span className={r.state === "PUBLISHED" ? "ok" : ""}>
                      {tr(status[r.state]) || r.state}
                    </span>
                    {r.url && (
                      <button
                        className="under"
                        onClick={() => call("link", r.url)}
                      >
                        {tr("查看")}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ))}
          </>
        )}
      </fieldset>
      {variant && (
        <Variants
          {...{
            d,
            project,
            mode,
            configs,
            selected,
            close: () => VariantsOpen(false),
            done: (variants) => {
              set({ variants });
              VariantsOpen(false);
            },
          }}
        />
      )}
      {confirm && (
        <Modal title={tr("断开 Postiz？")} close={() => C(false)}>
          <p>
            {tr(
              "移除本机保存的密钥与账号列表。远端授权、已排期内容和本机发布记录将保留。",
            )}
          </p>
          <button
            className="dark"
            onClick={() => {
              C(false);
              run(tr("断开连接"), async () => {
                S(await api("disconnect"));
                set({ ids: [] });
              });
            }}
          >
            {tr("断开连接")}
          </button>
        </Modal>
      )}
      {plan && (
        <Modal
          title={tr("分发预览 · ") + types[d.type]}
          close={!busy && cancel}
          wide
        >
          <p>
            <ProductLabel p={project} />　{textOnly ? tr("文字") : video?.name}
            　·　
            {payload.date
              ? new Date(payload.date).toLocaleString(dateLocale)
              : local
                ? tr("本机处理")
                : tr("提交至 ") + state.base}
          </p>
          {plan.rows.map((r) => (
            <div className="card" key={r.id}>
              <div className="between">
                <b>
                  {r.provider}　{r.name}
                  {products.some(
                    (p) =>
                      p.id !== project.id &&
                      linksFor(p, local, state.base).includes(r.id),
                  ) && (
                    <small className="sharedAccount">　{tr("共享账号")}</small>
                  )}
                </b>
                <small>
                  {r.layout
                    ? r.layout.replace(":", " × ")
                    : r.settings.videoUrl
                      ? tr("视频直链")
                      : tr("文字")}
                  　{" · "}
                  {r.cut ? tr("文案已缩短") : tr("完整文案")}
                </small>
              </div>
              {r.settings.title && (
                <p>
                  {r.settings.title}
                  {r.settings.type ? " · " + r.settings.type : ""}
                </p>
              )}
              <pre>{r.content}</pre>
              {r.note && d.type !== "export" && (
                <p className="deliveryNote">
                  {d.type === "draft" ? tr("从草稿发布时 · ") : ""}
                  {diagnostic(r.note)}
                </p>
              )}
              {r.settings.videoUrl && <p>{r.settings.videoUrl}</p>}
              {r.settings.__type === "mastodon" && (
                <small>{tr("公开发布")}</small>
              )}
              {"made_with_ai" in r.settings && (
                <small>
                  {tr("AI 合成披露 ·")}{" "}
                  {r.settings.made_with_ai ? tr("是") : tr("否")}　
                </small>
              )}
              {"paid_partnership" in r.settings && (
                <small>
                  {tr("付费合作 ·")}{" "}
                  {r.settings.paid_partnership ? tr("是") : tr("否")}
                </small>
              )}
              {r.warning && <p className="err">{diagnostic(r.warning)}</p>}
            </div>
          ))}
          <p>
            {local
              ? offline || d.type === "draft"
                ? tr("仅在本机保存，不会发帖。")
                : tr(
                    "直连帖子可能公开。需人工完成的目标仅按上方提示处理。定时任务需保持应用运行，错过时间将在下次启动时补发。",
                  )
              : tr("确认后会向 ") +
                state.base +
                tr(
                  " 上传视频。未单独标明可见范围的账号按平台设置发布，内容可能公开。",
                )}
          </p>
          <div className="end previewActions">
            <button
              className="outline"
              disabled={!!busy}
              onClick={() => P(null)}
            >
              {tr("调整")}
            </button>
            <button
              className="dark"
              disabled={!!busy || plan.rows.some((x) => x.warning)}
              onClick={publish}
            >
              {busy ? (
                <>
                  <LoaderCircle className="spin" />
                  {busy}
                </>
              ) : (
                <>
                  {tr("确认")}
                  {local &&
                  !offline &&
                  d.type === "now" &&
                  selected.every((a) => a.manual)
                    ? tr("准备材料")
                    : local &&
                        !offline &&
                        d.type === "now" &&
                        selected.every((a) => a.identifier === "tiktok")
                      ? tr("上传收件箱")
                      : types[d.type]}{" "}
                  · {ids.length} {tr("个")}
                  {offline
                    ? unit("平台", ids.length)
                    : unit("账号", ids.length)}
                </>
              )}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
