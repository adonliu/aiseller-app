import { tr, unit, diagnostic, dateLocale } from "../shared/locale.mjs";
import React, { useEffect, useState } from "react";
import {
  Pause,
  Play,
  ChartNoAxesCombined,
  RefreshCw,
  ArrowUpRight,
} from "lucide-react";
import { ProductLabel } from "./brand";
import { Modal, call } from "./dialogs";
import {
  fields,
  parseMetricsTable,
  summarize,
  suggestedTime,
} from "./campaign.mjs";
const labels = ["曝光", "点击", "访问", "注册"];
const states = {
  PUBLISHED: "已发布",
  WAITING: "待发",
  PAUSED: "已暂停",
  PENDING: "准备中",
  SENDING: "发布中",
  CANCELLED: "已取消",
  FAILED: "失败",
  UNKNOWN: "待核实",
};
const format = (n) => (n == null ? "—" : n.toLocaleString(dateLocale));
const direct = (action, data) => call("direct", { action, data });
const date = (v) =>
  new Date(v).toLocaleString(dateLocale, {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
export function Growth({ project: p, initial, close, start, records, toast }) {
  const [jobs, J] = useState(null),
    [ga, G] = useState(null),
    [pick, C] = useState(initial);
  const [busy, B] = useState(""),
    [error, E] = useState(""),
    [editor, M] = useState(null);
  const [property, Q] = useState(""),
    [event, F] = useState("sign_up"),
    [table, T] = useState(""),
    [startDate, D] = useState(suggestedTime());
  const pid = p.id;
  const analytics = (action) =>
    call("analytics", {
      action,
      pid,
      property: property.trim(),
      event: event.trim(),
    });
  const refresh = async () => {
    const [view, info] = await Promise.all([direct("view"), analytics("info")]);
    J(view.jobs.filter((j) => j.pid === pid && j.campaign));
    G(info);
  };
  useEffect(() => {
    let active = true;
    const tick = async () => {
      try {
        if (active) await refresh();
      } catch (e) {
        if (active) E(e.message);
      }
    };
    tick();
    const timer = setInterval(tick, 6000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [pid]);
  const list = [...new Set((jobs || []).map((j) => j.campaign.id))];
  const cid = pick || list[0],
    batch = (jobs || [])
      .filter((j) => j.campaign.id === cid)
      .sort((a, b) => a.campaign.day - b.campaign.day);
  const campaign = batch[0]?.campaign;
  const entries = batch.flatMap((j) =>
    j.rows.map((row) => ({ ...row, job: j })),
  );
  const result = summarize(batch);
  const {
    waiting,
    paused,
    published,
    failed,
    count,
    total,
    channels,
    winner,
    focus,
    advice,
  } = result;
  const past = batch.some(
    (j) =>
      j.rows.some((r) => r.state === "PAUSED") &&
      Date.parse(j.date) <= Date.now(),
  );
  const launch = (name, fn) => async () => {
    if (busy) return;
    B(name);
    E("");
    try {
      await fn();
      await refresh();
      M(null);
    } catch (e) {
      E(e.message);
    } finally {
      B("");
    }
  };
  const manage = (op) =>
    launch(tr("正在更新排期…"), () =>
      direct("manageCampaign", {
        pid,
        cid,
        op,
        start: past && op === "resume" ? startDate : "",
      }),
    );
  const go = () => {
    const keys = [...new Set(entries.map((r) => r.settings.__type))];
    start({
      days: 7,
      goal: campaign.goal,
      focus,
      requested: winner ? [winner] : keys,
      ids: [
        ...new Set(
          entries
            .filter((r) => !winner || r.settings.__type === winner)
            .map((r) => r.id),
        ),
      ],
    });
  };
  const edit = (value) => {
    M(value);
    E("");
    T("");
  };
  const setMetrics = (rows) => direct("metrics", { pid, cid, rows });
  const template = () =>
    [
      "utm_campaign,utm_content,impressions,clicks,visits,signups",
      ...entries
        .filter((r) => r.state === "PUBLISHED")
        .map((r) =>
          ["as_" + cid, r.ref, ...fields.map((f) => r.metrics?.[f] ?? "")].join(
            ",",
          ),
        ),
    ].join("\n");
  const report = () =>
    [
      "# " + p.name + tr(" · 推广效果"),
      campaign.goal,
      entries
        .map((r) =>
          [
            date(r.job.date),
            r.provider,
            r.name,
            r.ref,
            tr(states[r.state]),
            ...fields.map(
              (f, i) => tr(labels[i]) + " " + format(r.metrics?.[f]),
            ),
            r.url || "",
          ].join(" · "),
        )
        .join("\n"),
      advice,
    ].join("\n\n");
  return (
    <Modal title={tr("推广效果")} wide close={!busy && close}>
      <div className="between campaignHead">
        <ProductLabel p={p} />
        {list.length > 0 && (
          <select
            value={cid}
            aria-label={tr("选择推广轮次")}
            onChange={(e) => {
              C(e.target.value);
              edit(null);
            }}
          >
            {list.map((id) => {
              const j = jobs.find((j) => j.campaign.id === id);
              return (
                <option key={id} value={id}>
                  {date(j.campaign.created)} · {j.campaign.goal.slice(0, 23)}
                </option>
              );
            })}
          </select>
        )}
      </div>
      <div className="growthBody">
        {!jobs ? (
          <p>{tr("正在读取本机记录…")}</p>
        ) : !campaign ? (
          <div className="noGrowth">
            <ChartNoAxesCombined size={32} />
            <h3>{tr("还没有推广排期")}</h3>
            <p>
              {tr(
                "先安排一轮推广。每条链接会标记来源，发布后可在这里核对效果。",
              )}
            </p>
            <button className="dark" onClick={() => start({})}>
              {tr("安排推广")}
            </button>
          </div>
        ) : (
          <>
            <div className="growthNumbers">
              <div>
                <small>{tr("已发布")}</small>
                <strong>
                  {published} / {count}
                </strong>
              </div>
              {fields.map((f, i) => (
                <div key={f}>
                  <small>
                    {tr(labels[i])}
                    {i === 3 && result.target
                      ? tr(" · 目标 ") + result.target
                      : ""}
                  </small>
                  <strong>{format(total[f])}</strong>
                </div>
              ))}
            </div>
            <div className="between">
              <small>
                {tr("待发")} {waiting}　{tr("已暂停")} {paused}　{tr("待处理")}{" "}
                {failed}　{tr("·　— 表示暂无数据")}
              </small>
              <div className="row">
                {waiting > 0 && (
                  <button
                    disabled={!!busy}
                    className="outline"
                    onClick={manage("pause")}
                  >
                    <Pause />
                    {tr("暂停整轮")}
                  </button>
                )}
                {!!paused && (
                  <button
                    disabled={!!busy}
                    className="outline"
                    onClick={past ? () => edit("resume") : manage("resume")}
                  >
                    <Play />
                    {tr("继续排期")}
                  </button>
                )}
                {waiting + paused > 0 && (
                  <button className="sub" onClick={() => edit("cancel")}>
                    {tr("取消待发")}
                  </button>
                )}
              </div>
            </div>
            {!!channels.length && (
              <div className="metricTable">
                <div>
                  <b>{tr("渠道")}</b>
                  {labels.map((k) => (
                    <b key={k}>{tr(k)}</b>
                  ))}
                  <b>{tr("注册 / 访问")}</b>
                </div>
                {channels.map((g) => (
                  <div key={g.key}>
                    <b>
                      {g.provider} · {g.posts} {unit("条", g.posts)}
                    </b>
                    {fields.map((f) => (
                      <span key={f}>{format(g[f])}</span>
                    ))}
                    <span>
                      {g.rate == null ? "—" : (g.rate * 100).toFixed(1) + "%"}
                    </span>
                  </div>
                ))}
              </div>
            )}
            <div className="insight">
              <b>
                {published ? tr("下一步建议") : tr("已安排 · ") + campaign.goal}
              </b>
              <p>
                {published
                  ? advice
                  : paused
                    ? tr(
                        "排期已暂停。已在发送的内容无法撤回，错过 6 小时会自动暂停待发内容。",
                      )
                    : tr(
                        "保持 AISeller 运行并联网。到达约定时间后，这台 Mac 会执行已确认的排期。",
                      )}
              </p>
              {focus && (
                <p>
                  {tr("下一轮将优先试验「")}
                  {tr(focus)}
                  {tr("」这个角度。")}
                </p>
              )}
            </div>
            <div className="between">
              <h3>{tr("每条推广的结果")}</h3>
              <button className="sub" onClick={() => records()}>
                {tr("发布记录")} <ArrowUpRight size={14} />
              </button>
            </div>
            <div className="growthEntries">
              {entries.map((r) => (
                <div key={r.ref} className="growthEntry">
                  <details>
                    <summary>
                      {date(r.job.date)}　{r.provider} · {r.name} ·{" "}
                      {tr(r.job.campaign.topic)}
                    </summary>
                    <p>
                      {r.settings.title}
                      {"\n"}
                      {r.content}
                    </p>
                    <small>
                      {tr("编号")} {r.ref}{" "}
                      {r.source &&
                        " · " +
                          (r.source === "GA4"
                            ? tr("GA4 同步")
                            : r.source === "X"
                              ? tr("X 同步")
                              : tr("本机录入")) +
                          " " +
                          date(r.measuredAt)}
                    </small>
                    <p>
                      {fields
                        .map(
                          (k, i) =>
                            tr(labels[i]) +
                            " " +
                            format(r.metrics?.[k]) +
                            (r.sources?.[k]
                              ? " (" +
                                { manual: tr("手动"), GA4: "GA4", X: "X" }[
                                  r.sources[k]
                                ] +
                                ")"
                              : ""),
                        )
                        .join(" · ")}
                    </p>
                    {r.url?.startsWith("https://") && (
                      <button
                        className="under"
                        onClick={() => call("link", r.url)}
                      >
                        {tr("查看帖子")}
                      </button>
                    )}
                  </details>
                  <small
                    className={
                      r.error ? "err" : r.state === "PUBLISHED" ? "ok" : ""
                    }
                  >
                    {tr(states[r.state])} {diagnostic(r.error)}
                  </small>
                  {r.state === "PUBLISHED" && (
                    <button
                      className="sub"
                      onClick={() => edit({ ref: r.ref, ...r.metrics })}
                    >
                      {tr("记录数据")}
                    </button>
                  )}
                </div>
              ))}
            </div>
            <p>
              {tr(
                "按已记录的数据汇总，注册率只使用同时有访问和注册数据的帖子。",
              )}{" "}
              {campaign.tracking
                ? tr("链接标记为 as_") + cid + tr("。")
                : tr("本轮没有启用来源标记。")}
            </p>
          </>
        )}
        {entries.some(
          (r) =>
            r.state === "PUBLISHED" && r.settings.__type === "x" && r.postId,
        ) && (
          <div className="metricSource">
            <div>
              <b>{tr("X 曝光与链接点击")}</b>
              <small>
                {tr(
                  "使用原账号查询本轮已发布的 X 帖子编号。可能消耗平台付费额度，缺失的指标会保留原值。",
                )}
              </small>
            </div>
            <button
              disabled={!!busy}
              className="outline"
              onClick={launch(tr("正在读取 X…"), async () => {
                const n = await direct("xMetrics", { cid, pid });
                toast(tr("已更新 ") + n + tr(" 条 X 帖子"));
              })}
            >
              {tr("读取 X 数据")}
            </button>
          </div>
        )}
        {jobs && (
          <div className="metricSource">
            <div>
              <b>
                {ga?.connected
                  ? tr("已连接 GA4 · ") + ga.property
                  : tr("数据来源")}
              </b>
              <small>
                {ga?.connected
                  ? tr("每 6 小时同步一次访问及 ") +
                    ga.event +
                    tr(" 事件。上次同步 ") +
                    date(ga.last) +
                    tr("，匹配 ") +
                    ga.count +
                    tr(" 条。")
                  : tr(
                      "支持本机录入和表格导入。连接 Google Analytics 后自动同步访问和注册事件。",
                    )}
              </small>
              {ga?.message && <p className="err">{diagnostic(ga.message)}</p>}
            </div>
            {ga?.connected ? (
              <>
                <button
                  className="outline"
                  disabled={!!busy}
                  onClick={launch(tr("正在同步…"), () => analytics("sync"))}
                >
                  <RefreshCw />
                  {tr("同步")}
                </button>
                <button className="sub" onClick={() => edit("disconnect")}>
                  {tr("断开")}
                </button>
              </>
            ) : (
              <button className="outline" onClick={() => edit("connect")}>
                {tr("连接 GA4")}
              </button>
            )}
          </div>
        )}
      </div>
      {!editor && error && <p className="err">{error}</p>}
      {campaign && (
        <div className="between missionFoot">
          <div className="row">
            <button
              className="sub"
              onClick={() =>
                document
                  .querySelector(".growthBody .metricSource:last-child")
                  ?.scrollIntoView({ block: "end" })
              }
            >
              {tr("数据来源")}
            </button>
            <button
              disabled={!published}
              className="sub"
              onClick={() => edit("table")}
            >
              {tr("批量导入")}
            </button>
            <button
              className="sub"
              onClick={() =>
                call("export", {
                  title: p.name + tr(" 推广报告"),
                  body: report(),
                })
              }
            >
              {tr("导出报告")}
            </button>
          </div>
          {busy ? (
            <small>{busy}</small>
          ) : (
            <button className="dark" onClick={go}>
              {winner || focus ? tr("按效果调整下一轮") : tr("安排下一轮")}
              <ArrowUpRight size={15} />
            </button>
          )}
        </div>
      )}
      {editor && (
        <Modal
          title={
            editor === "connect"
              ? tr("连接 Google Analytics")
              : editor === "disconnect"
                ? tr("停止同步？")
                : editor === "cancel"
                  ? tr("取消剩余排期？")
                  : editor === "resume"
                    ? tr("重新安排时间")
                    : editor === "table"
                      ? tr("批量导入效果")
                      : tr("记录数据 · ") + editor.ref
          }
          close={!busy && (() => edit(null))}
        >
          {editor === "connect" ? (
            <>
              <p>
                {tr("仅为「")}
                {p.name}
                {tr(
                  "」读取访问与注册事件。请先为 Google Cloud 桌面应用启用 Analytics Data API。选择桌面 OAuth JSON 文件后，在浏览器授予只读权限。",
                )}
              </p>
              <label>
                {tr("GA4 媒体资源 ID")}
                <input
                  value={property}
                  placeholder={tr("纯数字，不是 G- 开头的衡量 ID")}
                  onChange={(e) => Q(e.target.value)}
                />
              </label>
              <label>
                {tr("注册事件名")}
                <input value={event} onChange={(e) => F(e.target.value)} />
              </label>
              <small>
                {tr(
                  "GA4 按会话来源归因。注册为事件次数，可能重复。同步会替换匹配帖子的访问和注册数，保留曝光和点击。凭据加密保存在本机。",
                )}
              </small>
              <button
                className="dark"
                disabled={!property || !event || !!busy}
                onClick={launch(tr("等待 Google 只读授权…"), () =>
                  analytics("connect"),
                )}
              >
                {tr("选择 JSON 并授权")}
              </button>
              {busy && (
                <button className="sub" onClick={() => analytics("cancel")}>
                  {tr("取消授权")}
                </button>
              )}
            </>
          ) : editor === "disconnect" ? (
            <>
              <p>
                {tr(
                  "清除这台 Mac 上的统计凭据，保留已同步的统计数据。需要撤销授权时，请在 Google 账号中处理。",
                )}
              </p>
              <button
                className="dark"
                onClick={launch(tr("断开中…"), () => analytics("remove"))}
              >
                {tr("断开同步")}
              </button>
            </>
          ) : editor === "cancel" ? (
            <>
              <p>
                {tr("将取消本轮")} {waiting + paused}{" "}
                {tr("条尚未发送的内容。已发送或正在发送的内容不受影响。")}
              </p>
              <button className="dark" onClick={manage("cancel")}>
                {tr("确认取消待发")}
              </button>
            </>
          ) : editor === "resume" ? (
            <>
              <p>
                {tr(
                  "有时间已过的排期，选择下一次发布时间，其余待发内容会按原间隔顺延。",
                )}
              </p>
              <input
                type="datetime-local"
                aria-label={tr("恢复首发时间")}
                value={startDate}
                onChange={(e) => D(e.target.value)}
              />
              <button className="dark" onClick={manage("resume")}>
                {tr("确认新时间并继续")}
              </button>
            </>
          ) : editor === "table" ? (
            <>
              <p>
                {tr(
                  "先复制本轮已发布内容的模板，填入累计曝光、点击、访问、注册数后粘贴回来。保留两列编号。空白指标保持原值，同一条数据再次导入会更新原值。",
                )}
              </p>
              <button
                className="outline"
                onClick={() =>
                  call("copy", template()).then(() =>
                    toast(tr("已复制带编号的模板")),
                  )
                }
              >
                {tr("复制本轮表格模板")}
              </button>
              <textarea
                rows={6}
                aria-label={tr("粘贴统计表格")}
                value={table}
                onChange={(e) => T(e.target.value)}
                placeholder={tr("支持 CSV 或从表格直接复制")}
              />
              <button
                className="dark"
                disabled={!!busy || !table}
                onClick={launch(tr("正在保存…"), () => {
                  const rows = parseMetricsTable(table);
                  if (rows.some((r) => r.campaign !== "as_" + cid))
                    throw Error(tr("编号不属于这一轮推广"));
                  return setMetrics(rows);
                })}
              >
                {tr("导入统计")}
              </button>
            </>
          ) : (
            <>
              <small>
                {tr("填写累计数据，留空表示未知。再次保存会覆盖之前的数值。")}
              </small>
              {fields.map((k, i) => (
                <label key={k}>
                  {tr(labels[i])}
                  <input
                    type="number"
                    min="0"
                    value={editor[k] ?? ""}
                    onChange={(e) =>
                      M({
                        ...editor,
                        [k]:
                          e.target.value === "" ? null : Number(e.target.value),
                      })
                    }
                  />
                </label>
              ))}
              <button
                className="dark"
                disabled={!!busy}
                onClick={launch(tr("正在保存…"), () => setMetrics([editor]))}
              >
                {tr("保存数据")}
              </button>
            </>
          )}
          {busy && <small>{busy}</small>}
          {error && <p className="err">{error}</p>}
        </Modal>
      )}
    </Modal>
  );
}
