import { unit, tr, diagnostic, dateLocale } from "../shared/locale.mjs";
import React, { useEffect, useState, useRef } from "react";
import {
  ArrowLeft,
  CalendarDays,
  ChevronRight,
  LoaderCircle,
  Plus,
  Send,
  Sparkles,
} from "lucide-react";
import { call, Modal } from "./dialogs";
import { ProductLabel } from "./brand";
import sites from "../shared/platforms.json";
import { markets } from "./data";
import {
  newCampaign,
  brief,
  contentTasks,
  localCampaignCopy,
  readCampaignCopy,
  campaignPrompt,
  candidateIds,
  toEntries,
} from "./campaign.mjs";
import "./campaign.css";
const direct = (action, data) => call("direct", { action, data });
const stamp = (v) =>
  new Date(v).toLocaleString(dateLocale, {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
const usable = (k) =>
  Object.hasOwn(sites, k) && !!sites[k].limit && sites[k].mode !== "manual";
const supported = Object.keys(sites).filter(usable);

export function CampaignEditor({
  project: p,
  input,
  mode,
  modelLabel,
  saved,
  store,
  close,
  connect,
  settings,
  finish,
  research,
}) {
  const [plan, P] = useState(() => (input.cid ? input : newCampaign(p, input)));
  const [accounts, A] = useState(null),
    [busy, B] = useState(""),
    [error, E] = useState(""),
    [review, R] = useState(false),
    [preview, V] = useState(null),
    [day, D] = useState(0);
  const [local, L] = useState(mode === "local" || input.localCopy === true),
    [expand, X] = useState(false);
  const right = useRef(null),
    cancel = useRef(false);
  const linked = p.localLinks ?? p.directIds ?? [];
  const available = (accounts || []).filter(
    (a) =>
      usable(a.identifier) &&
      a.supported &&
      !a.disabled &&
      linked.includes(a.id),
  );
  const ids = plan.ids ?? candidateIds(p, available, plan.requested);
  const selected = available.filter((a) => ids.includes(a.id));
  const missing = plan.requested.filter(
    (k) => !selected.some((a) => a.identifier === k),
  );
  const stale = ids.length - selected.length;
  const platforms = [
    ...new Set([...plan.requested, ...selected.map((a) => a.identifier)]),
  ];
  const keys = platforms.length ? platforms.filter(usable) : ["x", "linkedin"];
  const schedule = brief(plan);
  const tasks = contentTasks(p, plan, keys);
  const complete = !!(
    tasks.length && tasks.every((t) => plan.copy?.[t.id]?.trim())
  );
  const ready = !!selected.length && !missing.length && !stale;
  const current = preview?.batches[day];
  const blocked =
    preview?.batches
      .flatMap((b, i) => b.rows.map((r) => ({ ...r, i })))
      .filter((r) => r.warning) || [];
  const dirty = () => ({ ...plan, ids });
  const update = (changes, reset = false) => {
    P((old) => ({ ...old, ...changes, ...(reset ? { copy: null } : {}) }));
    V(null);
    E("");
  };
  useEffect(() => {
    let live = true;
    direct("view")
      .then((r) => {
        if (live) A(r.accounts);
      })
      .catch((e) => E(e.message));
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (accounts && plan.cid) store(dirty());
  }, [plan, accounts]);
  useEffect(() => {
    if (right.current) right.current.scrollTop = 0;
  }, [day, review]);
  function toggle(a, on) {
    const next = on ? [...ids, a.id] : ids.filter((id) => id !== a.id);
    update({
      ids: next,
      requested: on
        ? plan.requested
        : plan.requested.filter((k) => k !== a.identifier),
    });
  }
  function bind(k) {
    connect(k, dirty());
  }
  function payload(data) {
    return {
      pid: p.id,
      cid: data.cid,
      goal: data.goal,
      tracking: data.tracking,
      entries: toEntries(data, selected),
    };
  }
  async function previewNow(data) {
    const r = await direct("previewCampaign", payload(data));
    V(r);
    const i = r.batches.findIndex((b) => b.rows.some((row) => row.warning));
    if (i >= 0) D(i);
  }
  async function generate(rebuild = false) {
    if (busy) return;
    cancel.current = false;
    E("");
    V(null);
    const next = dirty();
    try {
      if (!schedule.length || Date.parse(plan.start) <= Date.now())
        throw Error(tr("请先选择未来的首发时间"));
      if (!p.desc?.trim()) throw Error(tr("请先在产品档案中补充产品简介"));
      B(tr("正在准备文案…"));
      const todo = tasks.filter(
        (t) => rebuild || !next.copy?.[t.id] || next.localCopy !== local,
      );
      const copy = { ...next.copy };
      if (todo.length) {
        if (local) {
          const templates = localCampaignCopy(p, plan, keys);
          for (const { id } of todo) copy[id] = templates[id];
        } else {
          for (let i = 0; i < todo.length; i += 8) {
            B(
              tr("正在写稿 · ") +
                (i + 1) +
                "–" +
                Math.min(i + 8, todo.length) +
                " / " +
                todo.length,
            );
            const batch = todo.slice(i, i + 8);
            const text = await call("generate", {
              mode,
              prompt: campaignPrompt(p, plan, batch),
            });
            if (cancel.current) return;
            Object.assign(copy, readCampaignCopy(text, batch));
            if (!rebuild && !next.localCopy)
              P({ ...next, copy: { ...copy }, localCopy: false });
          }
        }
        next.copy = copy;
        next.localCopy = local;
      }
      P(next);
      D(0);
      R(true);
      if (ready) await previewNow(next);
    } catch (e) {
      E(e.message);
    } finally {
      B("");
    }
  }
  async function submit() {
    if (!preview || busy || blocked.length || !ready) return;
    E("");
    try {
      for (const a of selected) {
        B(tr("核对 ") + sites[a.identifier].name + " · " + a.name + "…");
        try {
          await direct("verify", a.id);
        } catch (e) {
          throw Error(a.name + " · " + e.message);
        }
      }
      B(tr("正在保存排期…"));
      await direct("scheduleCampaign", {
        ...payload(plan),
        digest: preview.digest,
      });
      finish(plan, preview.count);
    } catch (e) {
      E(e.message);
      V(null);
    } finally {
      B("");
    }
  }
  const periods = [...new Set([1, 7, 30, plan.days])].sort((a, b) => a - b);
  const datesCount = schedule.length;
  const hint = ready
    ? datesCount +
      unit(" 次 × ", datesCount) +
      selected.length +
      unit(" 个账号", selected.length)
    : missing.length
      ? tr("还有 ") + missing.length + unit(" 个渠道待连接", missing.length)
      : tr("可先准备文案，连接后再排期");
  const cannot = plan.requested.filter((k) => !usable(k));
  const draftOnly = !!plan.cid && plan.copy;
  const lastDraft = saved && saved.cid !== plan.cid && saved.copy;
  const footer = review && preview && !blocked.length;
  return (
    <Modal
      title={review ? tr("核对每次发布") : tr("安排推广")}
      wide
      close={busy ? null : close}
    >
      <div className="campaignHead between">
        <ProductLabel p={p} />
        <small>
          {review
            ? tr(plan.market) +
              " · " +
              (plan.localCopy ? tr("本机初稿") : tr("AI 文案"))
            : tr("在这台 Mac 上执行 · ") +
              Intl.DateTimeFormat().resolvedOptions().timeZone}
        </small>
      </div>
      <fieldset className="mission" disabled={!!busy}>
        {!review ? (
          <div className="missionSetup">
            <div className="missionForm">
              {lastDraft && (
                <button
                  className="under"
                  onClick={() => {
                    P(saved);
                    E("");
                  }}
                >
                  {tr("恢复上次未安排的文案")}
                </button>
              )}
              <div className="goalField">
                <div className="between">
                  <b>{tr("本轮想达成什么？")}</b>
                  <button className="under" onClick={() => research(dirty())}>
                    {tr("找竞品与选题")}
                  </button>
                </div>
                <textarea
                  rows={2}
                  aria-label={tr("推广目标")}
                  maxLength={450}
                  value={plan.goal}
                  onChange={(e) => update({ goal: e.target.value }, true)}
                />
              </div>
              <div className="missionTimes">
                <label>
                  {tr("持续时间")}
                  <select
                    value={plan.days}
                    onChange={(e) => update({ days: +e.target.value, step: 1 })}
                  >
                    {periods.map((n) => (
                      <option key={n} value={n}>
                        {n === 1 ? tr("只发一次") : n + tr(" 天")}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {tr("频率")}
                  <select
                    disabled={plan.days === 1}
                    value={plan.step}
                    onChange={(e) => update({ step: +e.target.value })}
                  >
                    {[...new Set([1, 2, 3, 7, plan.step])]
                      .filter((n) => n <= plan.days)
                      .map((n) => (
                        <option key={n} value={n}>
                          {plan.days === 1
                            ? tr("一次")
                            : n === 1
                              ? tr("每天")
                              : n === 7
                                ? tr("每周")
                                : tr("每 ") + n + tr(" 天")}
                        </option>
                      ))}
                  </select>
                </label>
              </div>
              <label>
                {tr("首发时间 · 本机时间")}
                <input
                  type="datetime-local"
                  aria-label={tr("首发时间")}
                  value={plan.start}
                  onChange={(e) => update({ start: e.target.value })}
                />
              </label>
              {(!plan.start || Date.parse(plan.start) <= Date.now()) && (
                <small className="err">
                  {tr("时间不明确或已过，请选定未来时间。")}
                </small>
              )}
              <label>
                {tr("目标市场")}
                <select
                  value={plan.market}
                  onChange={(e) => update({ market: e.target.value }, true)}
                >
                  {markets.map((m) => (
                    <option key={m} value={m}>
                      {tr(m)}
                    </option>
                  ))}
                </select>
              </label>
              {p.url ? (
                <label className="row">
                  <input
                    type="checkbox"
                    checked={plan.tracking}
                    onChange={(e) => update({ tracking: e.target.checked })}
                  />
                  {tr("为每条链接添加来源标记（UTM）")}
                </label>
              ) : (
                <small>
                  {tr("产品未填官网，本轮不附链接，可手动记录效果。")}
                </small>
              )}
              {plan.focus && (
                <small className="ok">
                  {tr("根据上轮效果，优先测试「")}
                  {tr(plan.focus)}
                  {tr("」。")}
                </small>
              )}
            </div>
            <div className="missionTargets">
              <div className="between">
                <h3>{tr("发布到")}</h3>
                <button className="sub" onClick={() => X(!expand)}>
                  <Plus size={15} />
                  {tr("添加渠道")}
                </button>
              </div>
              {!accounts ? (
                <small>{tr("正在读取账号…")}</small>
              ) : (
                <>
                  {available.map((a) => (
                    <label
                      className={
                        "missionAccount " + (ids.includes(a.id) ? "picked" : "")
                      }
                      key={a.id}
                    >
                      <input
                        type="checkbox"
                        checked={ids.includes(a.id)}
                        onChange={(e) => toggle(a, e.target.checked)}
                      />
                      <span>
                        <b>{sites[a.identifier].name}</b>
                        <small>{a.name}</small>
                      </span>
                      <button
                        type="button"
                        className="sub"
                        onClick={(e) => {
                          e.preventDefault();
                          bind(a.identifier);
                        }}
                      >
                        {tr("管理")}
                      </button>
                    </label>
                  ))}
                  {stale > 0 && (
                    <button
                      className="under err"
                      onClick={() => update({ ids: selected.map((a) => a.id) })}
                    >
                      {tr("移除已失效的")} {stale} {tr("个关联")}
                    </button>
                  )}
                  {missing.map((k) => (
                    <div className="missingTarget" key={k}>
                      <div>
                        <b>{sites[k]?.name || k}</b>
                        <small>
                          {usable(k)
                            ? tr("尚未选择直发账号")
                            : sites[k]?.mode === "manual"
                              ? tr("请用单次推广准备官网材料")
                              : tr("请单独使用视频分发或官网")}
                        </small>
                      </div>
                      {usable(k) && (
                        <button className="outline" onClick={() => bind(k)}>
                          {tr("连接")} {sites[k].name}
                        </button>
                      )}
                      <button
                        className="sub"
                        onClick={() =>
                          update({
                            requested: plan.requested.filter((v) => v !== k),
                          })
                        }
                      >
                        {tr("移除")}
                      </button>
                    </div>
                  ))}
                  {((!available.length && !missing.length) || expand) && (
                    <div className="accountPills">
                      <small>
                        {tr("选择文字渠道，可复用这台 Mac 已保存的账号。")}
                      </small>
                      {(expand
                        ? supported
                        : [
                            "x",
                            "linkedin",
                            "bluesky",
                            ...accounts
                              .filter((a) => usable(a.identifier))
                              .map((a) => a.identifier),
                          ]
                      )
                        .filter((v, i, arr) => arr.indexOf(v) === i)
                        .map((k) => (
                          <button
                            className="outline"
                            key={k}
                            onClick={() => bind(k)}
                          >
                            {sites[k].name}
                          </button>
                        ))}
                    </div>
                  )}
                  {cannot.length > 0 && (
                    <small className="err">
                      {tr("这轮只支持文字直发，请单独处理上面的渠道。")}
                    </small>
                  )}
                </>
              )}
              <div className="copymode">
                {local ? (
                  <>
                    <b>{tr("本机初稿")}</b>
                    <p>
                      {tr(
                        "沿用产品简介的语言，按主题整理。要翻译或执行自定义要求，请使用 AI。",
                      )}
                    </p>
                    <button
                      className="under"
                      onClick={() =>
                        mode === "local" ? settings(dirty()) : L(false)
                      }
                    >
                      {mode === "local"
                        ? tr("连接 AI")
                        : tr("使用 ") + modelLabel}
                    </button>
                  </>
                ) : (
                  <>
                    <b>{modelLabel}</b>
                    <p>
                      {tr(
                        "按目标市场写稿，发送公开产品资料与本轮目标，不附文件或账号。最多",
                      )}{" "}
                      {Math.ceil(tasks.length / 8)}{" "}
                      {unit("次请求。", Math.ceil(tasks.length / 8))}
                    </p>
                    <button className="under" onClick={() => L(true)}>
                      {tr("只在本机生成")}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="missionReview">
            <div
              className={
                "missionDays" + (schedule.length <= 7 ? " compactDays" : "")
              }
            >
              {schedule.map((b, i) => (
                <button
                  key={i}
                  className={day === i ? "chosen" : ""}
                  onClick={() => D(i)}
                >
                  <span>{stamp(b.date)}</span>
                  <b>{tr(b.topic)}</b>
                  {preview?.batches[i].rows.some((r) => r.warning) && (
                    <small className="err">{tr("需精简")}</small>
                  )}
                </button>
              ))}
            </div>
            <div className="missionCopy" ref={right}>
              <h3>
                {tr(schedule[day]?.topic)} · {stamp(schedule[day].date)}
              </h3>
              {keys.map((k) => {
                const index = "d" + (day + 1) + "_" + k;
                const rows = current?.rows.filter(
                  (r) => r.settings.__type === k,
                );
                return (
                  <div key={k} className="reviewVersion">
                    <label>
                      {sites[k].name} ·{" "}
                      {selected
                        .filter((a) => a.identifier === k)
                        .map((a) => a.name)
                        .join(tr("、")) || tr("待连接")}
                      <textarea
                        aria-label={
                          sites[k].name + tr(" 第 ") + (day + 1) + tr(" 次文案")
                        }
                        rows={3}
                        maxLength={10000}
                        value={plan.copy[index] || ""}
                        onChange={(e) =>
                          update({
                            copy: { ...plan.copy, [index]: e.target.value },
                          })
                        }
                      />
                    </label>
                    {rows?.map((row) => (
                      <div key={row.id} className="reviewLink">
                        {row.link && (
                          <small title={row.link}>
                            {row.name} · {row.link}
                          </small>
                        )}
                        {row.warning && (
                          <small className="err">
                            {diagnostic(row.warning)}
                          </small>
                        )}
                        <details>
                          <summary>
                            {tr("实际发送内容 ·")} {row.name}
                          </summary>
                          <div>
                            {row.settings.title && (
                              <b>
                                {row.settings.title}
                                {"\n"}
                              </b>
                            )}
                            {row.content}
                          </div>
                        </details>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </fieldset>
      {error && (
        <p role="alert" className="err">
          {error}
        </p>
      )}
      {review && ready && (
        <small>
          {tr(
            "确认后按计划自动发布。需保持应用运行和网络连接，错过 6 小时会暂停。请核对链接和社区规则。",
          )}
        </small>
      )}
      <div className="between missionFoot">
        {review ? (
          <button
            disabled={!!busy}
            className="sub"
            onClick={() => {
              R(false);
              E("");
            }}
          >
            <ArrowLeft size={15} />
            {tr("调整计划")}
          </button>
        ) : (
          <small>{hint}</small>
        )}
        {busy ? (
          <div className="row">
            <LoaderCircle className="spin" />
            {busy}
            {busy.includes(tr("写稿")) && (
              <button
                className="sub"
                onClick={() => {
                  cancel.current = true;
                  B(tr("完成本次请求后停止…"));
                }}
              >
                {tr("停止")}
              </button>
            )}
          </div>
        ) : (
          <div className="row">
            {draftOnly && review && (
              <button className="sub" onClick={close}>
                {tr("保存草稿")}
              </button>
            )}
            {draftOnly && !review && (
              <button className="sub" onClick={() => generate(true)}>
                {tr("全部重写")}
              </button>
            )}
            {!review ? (
              <button
                className="dark"
                disabled={
                  !accounts ||
                  !plan.goal.trim() ||
                  !keys.length ||
                  !datesCount ||
                  !!cannot.length ||
                  !plan.start ||
                  Date.parse(plan.start) <= Date.now()
                }
                onClick={() => generate()}
              >
                <Sparkles size={16} />
                {complete && plan.localCopy === local
                  ? tr("核对文案")
                  : complete
                    ? tr("按所选方式重写")
                    : tr("准备 ") +
                      tasks.length +
                      unit(" 份文案", tasks.length)}
              </button>
            ) : !ready ? (
              <button className="dark" onClick={() => R(false)}>
                {tr("选择发布账号")}
              </button>
            ) : footer ? (
              <button className="dark" onClick={submit}>
                <Send size={15} />
                {tr("确认排期 ·")} {preview.count} {unit("条", preview.count)}
              </button>
            ) : (
              <button
                className="dark"
                disabled={!complete || !!blocked.length}
                onClick={async () => {
                  E("");
                  try {
                    await previewNow(plan);
                  } catch (e) {
                    E(e.message);
                  }
                }}
              >
                {blocked.length
                  ? tr("请调整 ") +
                    blocked.length +
                    unit(" 条文案", blocked.length)
                  : tr("重新核对排期")}
              </button>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
export function CampaignReceipt({ turn, activity, open }) {
  const rows = activity.jobs.filter(
    (j) => j.pid === turn.campaign.pid && j.campaignId === turn.campaign.id,
  );
  const pending = rows.filter((r) => r.state === "WAITING").length,
    paused = rows.filter((r) => r.state === "PAUSED").length,
    success = rows.filter((r) => r.state === "PUBLISHED").length,
    failed = rows.filter((r) => ["FAILED", "UNKNOWN"].includes(r.state)).length;
  const measured = rows.filter((r) => r.state === "PUBLISHED" && r.metrics);
  const amount = (key) =>
    measured.some((r) => r.metrics[key] != null)
      ? measured.reduce((n, r) => n + (r.metrics[key] || 0), 0)
      : "—";
  return (
    <button className="receipt" onClick={open}>
      <CalendarDays />
      <span>
        <b>
          {turn.campaign.name} · {turn.campaign.count}{" "}
          {unit("条推广", turn.campaign.count)}
        </b>
        <small>
          {rows.length
            ? tr("已发布 ") +
              success +
              tr(" · 待发 ") +
              pending +
              (paused ? tr(" · 已暂停 ") + paused : "") +
              (failed ? tr(" · 待处理 ") + failed : "")
            : tr("已保存排期")}
        </small>
        {!!measured.length && (
          <small>
            {tr("访问")} {amount("visits")} {tr("· 注册")} {amount("signups")}{" "}
            {tr("· 已记录")} {measured.length} {unit("条", measured.length)}
          </small>
        )}
      </span>
      <div className="spacer" />
      {tr("查看效果与排期")}
      <ChevronRight />
    </button>
  );
}
