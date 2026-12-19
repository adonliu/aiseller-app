import { tr } from "../shared/locale.mjs";
import React, { useEffect, useState } from "react";
import { ArrowUpRight, Check, Copy } from "lucide-react";
import { ProductLabel } from "./brand";
import { call } from "./dialogs";

const example =
  "请读取 AISeller 里的产品资料，写一条中文推广帖，并保存到 AISeller 草稿。";
const instructions = {
  cursor: "点下方按钮，在 Cursor 中确认安装。已有同名连接时，先移除旧连接。",
  codex:
    "在「设置 → MCP 服务器」添加 aiseller，选 Streamable HTTP。粘贴地址，在请求头 Authorization 里粘贴授权值，保存后重启连接。",
  claude:
    "在使用 Claude Code 的项目目录打开终端，粘贴命令并回车。重新打开 Claude Code，输入 /mcp 查看连接。若已添加过，请先运行 claude mcp remove aiseller。",
  manual:
    "在对方的 MCP 设置里新增 HTTP 服务，名称填 aiseller。粘贴地址，添加名为 Authorization 的请求头，粘贴授权值并保存。",
};

export function McpAccess({ project, access, setAccess, setBusy }) {
  const [client, setClient] = useState("cursor");
  const [copied, setCopied] = useState("");
  const [error, setError] = useState("");
  const { enabled, connected } = access;
  useEffect(() => {
    if (!enabled || connected) return;
    let active = true;
    const timer = setInterval(async () => {
      try {
        const next = await call("mcpStatus");
        if (active && (next.connected || !next.enabled)) setAccess(next);
      } catch (e) {
        if (active) setError(e.message);
      }
    }, 1500);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [enabled, connected, setAccess]);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(""), 3000);
    return () => clearTimeout(timer);
  }, [copied]);

  async function run(action) {
    setError("");
    setCopied("");
    setBusy(true);
    try {
      if (action === "toggle") {
        setAccess(await call(enabled ? "mcpStop" : "mcpStart", project.id));
      } else {
        if (action === "example") await call("copy", tr(example));
        else await call("mcpSetup", action);
        setCopied(action);
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  function copyButton(action, label, style = "outline") {
    const ok = copied === action;
    return (
      <button className={style} onClick={() => run(action)}>
        {ok ? <Check /> : <Copy />}
        <span>{ok ? tr("已复制") : label}</span>
      </button>
    );
  }
  return (
    <div className="stack mcpAccess">
      <div>
        <h3>{tr("让其他 AI 使用 AISeller")}</h3>
        <p>
          {tr(
            "本机的 AI 工具可以读取这款产品的公开档案，写好文案后请你确认保存。此连接不提供源文件、账号、密钥或发布权限。",
          )}
        </p>
      </div>
      <div className="mcpGrant">
        <div>
          <ProductLabel p={project} />
          <small className={enabled ? "ok" : ""} role="status">
            {!enabled
              ? tr("外部访问已关闭")
              : connected
                ? tr("已收到 AI 的连接")
                : tr("已开启，等待 AI 连接")}
          </small>
        </div>
        <button
          className={enabled ? "outline" : "dark"}
          onClick={() => run("toggle")}
        >
          {enabled ? tr("关闭访问") : tr("开启访问")}
        </button>
      </div>
      {error && (
        <p role="alert" className="err">
          {error}
        </p>
      )}
      <div className="mcpStep">
        <span>1</span>
        <div>
          <div className="between">
            <strong>
              {enabled ? tr("添加到你的 AI 工具") : tr("选择你常用的 AI 工具")}
            </strong>
            <select
              aria-label={tr("外部 AI 工具")}
              value={client}
              onChange={(e) => {
                setClient(e.target.value);
                setError("");
                setCopied("");
              }}
            >
              <option value="cursor">Cursor</option>
              <option value="codex">Codex</option>
              <option value="claude">Claude Code</option>
              <option value="manual">{tr("其他工具")}</option>
            </select>
          </div>
          {!enabled ? (
            <p>
              {tr(
                "点「开启访问」，再按提示添加 AISeller。无需在这里填写模型密钥。",
              )}
            </p>
          ) : (
            <>
              <p>{tr(instructions[client])}</p>
              <div className="row">
                {client === "cursor" ? (
                  <>
                    <button className="dark" onClick={() => run("cursor")}>
                      {tr("添加到 Cursor")}
                      <ArrowUpRight />
                    </button>
                    {copyButton("json", tr("复制手动配置"))}
                  </>
                ) : client === "manual" || client === "codex" ? (
                  <>
                    {copyButton("url", tr("复制地址"))}
                    {copyButton("authorization", tr("复制授权值"))}
                    {client === "manual" && copyButton("json", tr("复制 JSON"))}
                  </>
                ) : (
                  copyButton("claude", tr("复制添加命令"), "dark")
                )}
              </div>
              {client === "codex" && (
                <details>
                  <summary>{tr("找不到请求头设置？")}</summary>
                  <p>
                    {tr(
                      "打开 Codex 的 config.toml，把配置粘贴到末尾并保存。已有 aiseller 配置时请替换原段落，然后重启 Codex。",
                    )}
                  </p>
                  {copyButton("codex", tr("复制 Codex 配置"))}
                </details>
              )}
              {copied === "cursor" && (
                <small role="status">{tr("请在 Cursor 中确认添加。")}</small>
              )}
            </>
          )}
        </div>
      </div>
      <div className="mcpStep">
        <span>2</span>
        <div>
          <div className="between">
            <strong>{tr("在 AI 聊天框里试试这句话")}</strong>
            {copyButton("example", tr("复制示例"), "sub")}
          </div>
          <p className="mcpExample">{tr(example)}</p>
          {enabled && (
            <p>{tr("回到 AISeller 确认保存，在「记录 → 内容」查看草稿。")}</p>
          )}
        </div>
      </div>
      <small>
        {tr("切换产品、关闭访问或退出后，需要重新连接。")}
        {enabled && tr("配置含临时凭证，请勿发送给他人或粘贴到聊天里。")}
      </small>
    </div>
  );
}
