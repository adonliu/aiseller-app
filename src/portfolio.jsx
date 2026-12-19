import {
  unit,
  tr,
  diagnostic,
  dateLocale,
  jobName,
} from "../shared/locale.mjs";
import React, { useState, useEffect } from "react";
import {
  Folders,
  ChevronRight,
  CalendarDays,
  ChevronLeft,
  LoaderCircle,
  CalendarPlus,
} from "lucide-react";
import { Badge, ProductLabel, pstyle } from "./brand";
import { contentTitle, uid, markets } from "./data";
import { call, Modal } from "./dialogs";

export const dayKey = (d) =>
  [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
function shift(d, n) {
  const dt = new Date(d);
  dt.setDate(dt.getDate() + n);
  return dt;
}
const dateLabel = (d) =>
  d.toLocaleDateString(dateLocale, { month: "short", day: "numeric" });
const weekDays = ["一", "二", "三", "四", "五", "六", "日"];
function weekOf(d) {
  return Array.from({ length: 7 }, (_, i) =>
    shift(d, i - ((d.getDay() + 6) % 7)),
  );
}

export const stateNames = {
  CANCELLED: "已取消",
  EXPORTED: "已导出",
  LOCAL_DRAFT: "本机草稿",
  HANDOFF: "待官网提交",
  TT_PENDING: "已上传 · 待平台处理",
  INBOX: "已送达 TikTok 收件箱",
  MANUAL_DONE: "已手动完成",
  DRAFT: "远端草稿",
  PAUSED: "已暂停",
  WAITING: "已排期",
  PENDING: "准备中",
  SENDING: "上传中",
  QUEUE: "已提交",
  PUBLISHED: "已发布",
  UPLOADED: "已上传",
  UNKNOWN: "待核实",
  FAILED: "失败",
  ERROR: "发布失败",
  PREPARING: "准备中",
};
export function ImportMany({ projects, done, close }) {
  const [rows, R] = useState([]),
    [busy, B] = useState(false),
    [err, E] = useState("");
  async function choose() {
    B(true);
    E("");
    try {
      const list = await call("importMany");
      if (list.length)
        R(
          list.map(({ project, folder, error }, i) => ({
            ...project,
            id: uid(),
            folder,
            error,
            checked: !!project,
            color: (projects.length + i) % 6,
            market: markets[0],
          })),
        );
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  const selected = rows.filter((x) => x.checked);
  const edit = (id, change) =>
    R(rows.map((r) => (r.id === id ? { ...r, ...change } : r)));
  const invalid = (x) =>
    !x.name?.trim() ||
    [...projects, ...selected].some(
      (y) =>
        x.id !== y.id &&
        y.name.trim().toLowerCase() === x.name.trim().toLowerCase(),
    );
  return (
    <Modal title={tr("批量导入产品")} wide close={!busy && close}>
      <p>
        {tr(
          "按住 ⌘ 选择多个产品的根目录。每个目录建立一份独立档案，只在本机读取。确认名称和市场后再保存。",
        )}
      </p>
      <button className="outline" disabled={busy} onClick={choose}>
        {busy ? <LoaderCircle className="spin" /> : <Folders />}
        {busy
          ? tr("正在读取…")
          : rows.length
            ? tr("重新选择文件夹")
            : tr("选择多个文件夹")}
      </button>
      {err && <p className="err">{err}</p>}
      {rows.map((x) =>
        x.error ? (
          <p key={x.id} className="err">
            {x.folder} · {diagnostic(x.error)}
          </p>
        ) : (
          <div key={x.id} className="importRow">
            <div className="row">
              <input
                type="checkbox"
                checked={x.checked}
                aria-label={tr("导入 ") + x.folder}
                onChange={() => edit(x.id, { checked: !x.checked })}
              />
              <Badge p={x} />
              <input
                aria-label={tr("产品名")}
                value={x.name}
                onChange={(e) => edit(x.id, { name: e.target.value })}
              />
              <select
                aria-label={tr("目标市场")}
                value={x.market}
                onChange={(e) => edit(x.id, { market: e.target.value })}
              >
                {markets.map((m) => (
                  <option key={m} value={m}>
                    {tr(m)}
                  </option>
                ))}
              </select>
            </div>
            {x.checked && invalid(x) && (
              <p className="err">{tr("请补充名称或改成不同的名字。")}</p>
            )}
            <details>
              <summary>
                {x.folder} · {x.files.length}{" "}
                {unit("个片段，编辑简介", x.files.length)}
              </summary>
              <textarea
                rows="3"
                value={x.desc}
                onChange={(e) => edit(x.id, { desc: e.target.value })}
              />
            </details>
          </div>
        ),
      )}
      <div className="end">
        <button
          className="dark"
          disabled={busy || !selected.length || selected.some(invalid)}
          onClick={() =>
            done(
              selected.map(({ checked, folder, error, ...x }) => ({
                ...x,
                name: x.name.trim(),
              })),
            )
          }
        >
          {tr("导入")} {selected.length} {unit("款产品", selected.length)}
        </button>
      </div>
    </Modal>
  );
}
export function useAgenda(active) {
  const [jobs, J] = useState([]),
    [err, E] = useState("");
  useEffect(() => {
    if (!active) return;
    let live = true;
    const load = () =>
      call("agenda")
        .then((a) => {
          if (live) {
            J(a);
            E("");
          }
        })
        .catch((e) => {
          if (live) E(e.message);
        });
    load();
    const timer = setInterval(load, 3500);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [active]);
  return { jobs, err };
}
export function Calendar({ s, activity, edit, records, filter }) {
  const [pid, P] = useState(filter || ""),
    [current, C] = useState(new Date()),
    [plan, D] = useState(null);
  const ps = s.projects.filter((p) => !pid || p.id === pid);
  const fits = (x) => ps.some((p) => p.id === x.pid);
  const days = weekOf(current),
    today = dayKey(new Date());
  const events = [
    ...s.items
      .filter((d) => d.plan && fits(d))
      .map((x) => ({ ...x, time: x.plan })),
    ...activity.jobs.filter(
      (x) =>
        fits(x) &&
        !["LOCAL_DRAFT", "DRAFT", "CANCELLED", "EXPORTED"].includes(x.state),
    ),
  ].sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
  const entries = (d) =>
    events.filter((x) => dayKey(new Date(x.time)) === dayKey(d));
  const drafts = s.items.filter(
    (x) => !x.plan && fits(x) && x.status !== "已发布",
  );
  const cur = entries(current);
  return (
    <div className="calendar">
      <div className="between">
        <b>{tr("按产品查看")}</b>
        <select
          aria-label={tr("筛选产品")}
          value={pid}
          onChange={(e) => P(e.target.value)}
        >
          <option value="">{tr("全部产品")}</option>
          {s.projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>
      <div className="bar">
        <div className="row">
          <button
            className="icon"
            title={tr("上一周")}
            onClick={() => C(shift(current, -7))}
          >
            <ChevronLeft />
          </button>
          <h3>
            {days[0].getFullYear()} {tr("年")} {dateLabel(days[0])} –{" "}
            {dateLabel(days[6])}
          </h3>
          <button
            className="icon"
            title={tr("下一周")}
            onClick={() => C(shift(current, 7))}
          >
            <ChevronRight />
          </button>
          <button className="outline" onClick={() => C(new Date())}>
            {tr("今天")}
          </button>
        </div>
        <button className="dark" onClick={() => D(current)}>
          <CalendarPlus />
          {tr("安排内容")}
        </button>
      </div>
      {activity.err && <p className="err">{diagnostic(activity.err)}</p>}
      <div className="week">
        {days.map((dt, i) => (
          <button
            key={i}
            className={
              (dayKey(dt) === dayKey(current) ? "chosen " : "") +
              (dayKey(dt) === today ? "today" : "")
            }
            onClick={() => C(dt)}
          >
            <small>
              {tr("周")}
              {tr(weekDays[i])}
            </small>
            <strong>{dt.getDate()}</strong>
            <div className="dots">
              {entries(dt)
                .slice(0, 5)
                .map((e, j) => (
                  <span
                    style={pstyle(ps.find((p) => p.id === e.pid))}
                    key={j}
                  />
                ))}
            </div>
            <small>
              {entries(dt).length ? entries(dt).length + tr(" 项") : "—"}
            </small>
          </button>
        ))}
      </div>
      <div className="sectionHead">
        <h2>
          {dateLabel(current)} {tr("的安排")}
        </h2>
        <small>{tr("内容计划仅作提醒。发视频可在对话里指定时间。")}</small>
      </div>
      <div className="list">
        {cur.map((x, i) => (
          <button
            key={i}
            className="dayTask"
            onClick={() =>
              x.jobId ? records(x.pid, x.route, x.jobId) : edit(x)
            }
          >
            <b>{new Date(x.time).toTimeString().slice(0, 5)}</b>
            <ProductLabel p={ps.find((p) => p.id === x.pid)} />
            <span>
              {contentTitle(
                x,
                ps.find((p) => p.id === x.pid),
              ) || jobName(x.name)}
            </span>
            <small>
              {x.jobId
                ? x.provider + " · " + tr(stateNames[x.state])
                : tr("内容计划 · ") + tr(x.status)}
            </small>
            <ChevronRight size={16} />
          </button>
        ))}
        {!cur.length && (
          <div className="empty">
            <CalendarDays />
            {tr("当天暂无安排")}
            <button className="under" onClick={() => D(current)}>
              {tr("选择内容安排日期")}
            </button>
          </div>
        )}
      </div>
      <div className="sectionHead">
        <h2>
          {tr("未安排的内容 ·")} {drafts.length}
        </h2>
      </div>
      <div className="list">
        {drafts.map((x) => (
          <button
            key={x.id}
            className="dayTask backlog"
            onClick={() => edit(x, dayKey(current) + "T10:00")}
          >
            <ProductLabel p={ps.find((p) => p.id === x.pid)} />
            <span>
              {contentTitle(
                x,
                ps.find((p) => p.id === x.pid),
              )}
            </span>
            <small>
              {tr("安排到")} {dateLabel(current)}
            </small>
            <CalendarPlus size={16} />
          </button>
        ))}
        {!drafts.length && <div className="empty">{tr("暂无未安排内容")}</div>}
      </div>
      {plan && (
        <Modal title={tr("安排到 ") + dateLabel(plan)} close={() => D(null)}>
          <p>{tr("选择草稿后可修改时间。只记录在本机日历，不会自动发帖。")}</p>
          <div className="switchList">
            {drafts.map((x) => (
              <button
                key={x.id}
                onClick={() => {
                  D(null);
                  edit(x, dayKey(plan) + "T10:00");
                }}
              >
                <Badge p={ps.find((p) => p.id === x.pid)} />
                {contentTitle(
                  x,
                  ps.find((p) => p.id === x.pid),
                )}
              </button>
            ))}
            {!drafts.length && <p>{tr("先在对话中生成内容。")}</p>}
          </div>
        </Modal>
      )}
    </div>
  );
}
