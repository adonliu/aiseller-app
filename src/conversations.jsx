import { unit, tr, dateLocale, jobName } from "../shared/locale.mjs";
import React, { useState } from "react";
import { stateNames } from "./portfolio";
import { AlertCircle } from "lucide-react";
import Markdown from "react-markdown";
import { Badge, marketOf } from "./brand";
import { Modal, call } from "./dialogs";
import { contentTitle, channels, kinds } from "./data";
import {
  Check,
  Search,
  Plus,
  Folders,
  SlidersHorizontal,
  ArrowUpRight,
  ChevronRight,
  Copy,
  Send,
  PenLine,
  Clock,
  CheckCircle2,
} from "lucide-react";
export function ProductPicker({ s, choose, manage, add, many, close }) {
  const [q, Q] = useState(""),
    [multi, M] = useState(false),
    [ids, I] = useState([s.current]),
    [n, N] = useState(0);
  const list = s.projects.filter((x) =>
    (x.name + " " + x.url).toLowerCase().includes(q.trim().toLowerCase()),
  );
  function pick(id) {
    if (!multi) choose(id);
    else I(ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]);
  }
  return (
    <Modal
      title={multi ? tr("选择本次创作的产品") : tr("我的产品")}
      close={close}
    >
      <div className="finder">
        <Search />
        <input
          autoFocus
          placeholder={tr("搜索产品名称或官网")}
          value={q}
          onChange={(e) => {
            Q(e.target.value);
            N(0);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (["ArrowDown", "ArrowUp"].includes(e.key)) {
              e.preventDefault();
              const i = Math.max(
                0,
                Math.min(list.length - 1, n + (e.key === "ArrowDown" ? 1 : -1)),
              );
              N(i);
              document
                .getElementById("choose-" + i)
                ?.scrollIntoView({ block: "nearest" });
            }
            if (e.key === "Enter" && list[n]) pick(list[n].id);
          }}
        />
      </div>
      <div className="switchList">
        {list.map((p, i) => (
          <div
            id={"choose-" + i}
            key={p.id}
            className={"pickrow " + (n === i ? "highlight" : "")}
          >
            <button onClick={() => pick(p.id)}>
              {multi && (
                <span className={"tick " + (ids.includes(p.id) ? "on" : "")}>
                  {ids.includes(p.id) && <Check size={13} />}
                </span>
              )}
              <Badge p={p} size={34} />
              <span className="switchName">
                <b>{p.name}</b>
                <small>
                  {[
                    p.demo ? tr("示例产品") : "",
                    tr(marketOf(p)),
                    s.items.filter((x) => x.pid === p.id).length +
                      tr(" 篇内容"),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </span>
              <div className="spacer" />
              {!multi && p.id === s.current && <Check />}
            </button>
            {!multi && (
              <button
                className="icon"
                title={tr("编辑 ") + p.name}
                onClick={() => manage(p.id)}
              >
                <SlidersHorizontal />
              </button>
            )}
          </div>
        ))}
        {!list.length && <p>{tr("没有匹配的产品")}</p>}
      </div>
      <div className="between">
        {!multi ? (
          <>
            <button className="sub" onClick={many}>
              <Folders />
              {tr("批量导入")}
            </button>
            <div className="row">
              {s.projects.length > 1 && (
                <button className="outline" onClick={() => M(true)}>
                  {tr("多选创作")}
                </button>
              )}
              <button className="dark" onClick={add}>
                <Plus />
                {tr("添加产品")}
              </button>
            </div>
          </>
        ) : (
          <>
            <button className="sub" onClick={() => M(false)}>
              {tr("返回")}
            </button>
            <button
              className="sub"
              onClick={() =>
                I(s.projects.filter((x) => !x.demo).map((x) => x.id))
              }
            >
              {tr("全选非示例产品")}
            </button>
            <button
              className="dark"
              disabled={!ids.length}
              onClick={() => choose(ids[0], ids)}
            >
              {tr("选择")} {ids.length} {unit("款", ids.length)}
            </button>
          </>
        )}
      </div>
    </Modal>
  );
}
export function History({ s, choose, edit, close, showRecords, startTab }) {
  const [q, Q] = useState(""),
    [pid, P] = useState(""),
    [tab, T] = useState(startTab || "对话");
  const ps = s.projects;
  const items = (tab === "对话" ? s.chats || [] : s.items)
    .filter((x) => {
      if (pid && !(x.pid === pid || x.pids?.includes(pid))) return false;
      const txt = x.turns
        ? x.turns
            .map(
              (t) =>
                t.ask +
                " " +
                (t.ids || [])
                  .map((id) => s.items.find((i) => i.id === id)?.body)
                  .join(" "),
            )
            .join(" ")
        : contentTitle(
            x,
            ps.find((p) => p.id === x.pid),
          ) +
          " " +
          x.body +
          " " +
          tr(channels[x.ch][0]);
      return txt.toLowerCase().includes(q.trim().toLowerCase());
    })
    .sort((a, b) => (b.modified || b.time) - (a.modified || a.time));
  return (
    <Modal title={tr("记录")} wide close={close}>
      <div className="between">
        <div className="tabs">
          {["对话", "内容", "营销日历", "发布记录", "推广效果"].map((x) => (
            <button
              key={x}
              className={x === tab ? "selected" : ""}
              onClick={() =>
                x === "营销日历" || x === "发布记录" || x === "推广效果"
                  ? showRecords(x, pid)
                  : T(x)
              }
            >
              {tr(x)}
            </button>
          ))}
        </div>
        <select
          value={pid}
          aria-label={tr("筛选产品")}
          onChange={(e) => P(e.target.value)}
        >
          <option value="">{tr("全部产品")}</option>
          {ps.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>
      <div className="finder">
        <Search />
        <input
          autoFocus
          placeholder={tr("搜索对话和内容")}
          value={q}
          onChange={(e) => Q(e.target.value)}
        />
      </div>
      <div className="historyItems">
        {items.map((x) => {
          const p = ps.find((p) => p.id === x.pid);
          if (!p) return null;
          return (
            <button key={x.id} onClick={() => (x.turns ? choose(x) : edit(x))}>
              <Badge p={p} size={33} />
              <span>
                <b>{x.turns ? x.turns[0]?.ask : contentTitle(x, p)}</b>
                <small>
                  {x.turns
                    ? x.pids
                        .map((id) => ps.find((p) => p.id === id)?.name)
                        .filter(Boolean)
                        .join(tr("、")) +
                      " · " +
                      x.turns.length +
                      unit(" 条请求", x.turns.length)
                    : [
                        p.name,
                        tr(channels[x.ch][0]),
                        tr(x.market),
                        tr(x.status),
                      ].join(" · ")}
                </small>
              </span>
              <small>
                {new Date(x.modified || x.time).toLocaleDateString(dateLocale)}
              </small>
              <ChevronRight />
            </button>
          );
        })}
        {!items.length && (
          <div className="empty">
            <Clock />
            {tr("还没有匹配的记录")}
          </div>
        )}
      </div>
    </Modal>
  );
}
export function Reply({ item, p, edit, send, toast, mode, settings }) {
  const [expanded, X] = useState(false);
  const long = item.body.length > 650 || item.body.split("\n").length > 14;
  return (
    <div className="reply">
      <div className="row replyTitle">
        <Badge p={p} size={22} />
        <b>{p.name}</b>
        <span>·</span>
        {tr(channels[item.ch][0])} {tr(kinds[item.t])}
        <div className="spacer" />
        <small>{item.template ? tr("离线英文模板") : tr(item.market)}</small>
      </div>
      <div className={"markdown " + (long && !expanded ? "clamped" : "")}>
        <Markdown
          allowedElements={[
            "h1",
            "h2",
            "h3",
            "h4",
            "p",
            "strong",
            "em",
            "ul",
            "ol",
            "li",
            "pre",
            "code",
            "blockquote",
            "br",
            "hr",
          ]}
          unwrapDisallowed
        >
          {item.body}
        </Markdown>
      </div>
      {long && (
        <button className="sub more" onClick={() => X(!expanded)}>
          {expanded ? tr("收起") : tr("展开全文")}
        </button>
      )}
      <div className="row replyTools">
        <button
          title={tr("复制")}
          onClick={async () => {
            await call("copy", item.body);
            toast(tr("已复制"));
          }}
        >
          <Copy />
          {tr("复制")}
        </button>
        <button onClick={() => edit(item)}>
          <PenLine />
          {tr("编辑")}
        </button>
        <button onClick={() => send(item)}>
          <Send />
          {tr("分发")}
        </button>
        {item.template && (
          <>
            <div className="spacer" />
            <button onClick={settings}>
              {tr("连接 AI")}
              <ArrowUpRight size={14} />
            </button>
          </>
        )}
      </div>
    </div>
  );
}

export function Receipt({ job, activity, open }) {
  const rows = activity.jobs.filter(
    (x) => x.jobId === job.id && x.route === job.route && x.pid === job.pid,
  );
  const statuses = [...new Set(rows.map((x) => x.state))];
  const problem = statuses.some((x) =>
    ["UNKNOWN", "ERROR", "FAILED", "PREPARING"].includes(x),
  );
  const label =
    statuses
      .map((x) =>
        x === "WAITING" && rows[0].kind === "now"
          ? tr("排队中")
          : tr(stateNames[x]) || x,
      )
      .join(" / ") || tr(job.label);
  const pending = statuses.some((x) =>
    [
      "WAITING",
      "PENDING",
      "SENDING",
      "QUEUE",
      "HANDOFF",
      "INBOX",
      "TT_PENDING",
    ].includes(x),
  );
  return (
    <button className="receipt" onClick={open}>
      {problem ? (
        <AlertCircle className="err" />
      ) : pending ? (
        <Clock />
      ) : (
        <CheckCircle2 className={statuses.includes("CANCELLED") ? "" : "ok"} />
      )}
      <span>
        {jobName(job.name)} · {label}
        {statuses.includes("WAITING") && rows[0].kind === "schedule"
          ? " · " + new Date(rows[0].time).toLocaleString(dateLocale)
          : ""}
      </span>
      <div className="spacer" />
      {tr("查看记录")}
      <ChevronRight />
    </button>
  );
}
