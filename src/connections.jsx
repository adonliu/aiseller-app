import { tr } from "../shared/locale.mjs";
import React, { useState } from "react";
import {
  Blocks,
  ExternalLink,
  KeyRound,
  LoaderCircle,
  Monitor,
} from "lucide-react";
import { Modal, call } from "./dialogs";
import { Cli } from "./cli";
import { McpAccess } from "./mcp-access";
import { providers } from "./providers.mjs";
import "./connections.css";

const tabs = [
  ["cli", "本机 CLI", Monitor],
  ["api", "API Key", KeyRound],
  ["mcp", "MCP", Blocks],
];

function presetConfig(provider) {
  return {
    mode: "api",
    url: provider?.url || "",
    model: provider?.model || "",
  };
}
function providerFor(config) {
  const url = config.url
    ?.trim()
    .replace(/\/+$/, "")
    .replace(/\/chat\/completions$/, "");
  return providers.find((item) => item.url === url);
}
const newClient = {
  mode: "mcp",
  transport: "http",
  url: "",
  cmd: "",
  args: "[]",
  extra: "{}",
};

export function Settings({
  configs,
  mode,
  done,
  close,
  initialMode,
  project,
  access,
  setAccess,
}) {
  const [tab, setTab] = useState(
    initialMode || (mode === "local" ? "cli" : mode),
  );
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState(() => ({
    api: configs.api || presetConfig(providers[0]),
    mcp: configs.mcp || newClient,
  }));
  const current =
    mode === "cli"
      ? configs.cli?.name
      : mode === "api"
        ? providerFor(configs.api || {})?.name || configs.api?.model
        : mode === "mcp"
          ? configs.mcp?.tool
          : null;
  return (
    <Modal title={tr("连接 AI")} close={!busy && close}>
      <fieldset disabled={busy} className="aiSettings">
        <div className="tabs" aria-label={tr("连接方式")}>
          {tabs.map(([id, label, Icon]) => (
            <button
              key={id}
              aria-pressed={tab === id}
              className={tab === id ? "selected" : ""}
              onClick={() => setTab(id)}
            >
              <Icon size={16} aria-hidden="true" />
              <span>{tr(label)}</span>
            </button>
          ))}
        </div>
        {tab === "cli" ? (
          <Cli
            saved={configs.cli}
            done={done}
            call={call}
            onBusyChange={setBusy}
            onUseApi={() => setTab("api")}
          />
        ) : tab === "api" ? (
          <ModelForm
            key="api"
            config={draft.api}
            saved={configs.api}
            change={(api) => setDraft({ ...draft, api })}
            setBusy={setBusy}
            done={done}
          />
        ) : (
          <>
            <McpAccess
              project={project}
              access={access}
              setAccess={setAccess}
              setBusy={setBusy}
            />
            <details className="mcpClient">
              <summary>{tr("让 AISeller 调用外部生成工具（高级）")}</summary>
              <ModelForm
                key="mcp"
                config={draft.mcp}
                change={(mcp) => setDraft({ ...draft, mcp })}
                setBusy={setBusy}
                done={done}
              />
            </details>
          </>
        )}
        {current && (
          <div className="between aiCurrent">
            <small>
              {tr("当前创作工具 ·")} {current}
            </small>
            <button className="sub" onClick={() => done("local")}>
              {tr("停用创作工具")}
            </button>
          </div>
        )}
      </fieldset>
    </Modal>
  );
}

function ModelForm({ config: c, saved, change, setBusy, done }) {
  const api = c.mode === "api";
  const stdio = c.transport === "stdio";
  const [providerId, setProviderId] = useState(
    () => providerFor(c)?.id || "custom",
  );
  const provider = providers.find((p) => p.id === providerId);
  const [message, setMessage] = useState("");
  const [testing, setTesting] = useState(false);

  function update(patch) {
    const reset = ["url", "cmd", "args", "transport"].some((k) => k in patch);
    // Neither a saved secret nor a newly pasted one may follow an endpoint change.
    change({
      ...c,
      ...(reset ? { key: "", keep: false } : {}),
      ...(reset && !api ? { tools: null, tool: "", field: "" } : {}),
      ...patch,
    });
    setMessage("");
  }
  function selectProvider(id) {
    setProviderId(id);
    const next = providers.find((item) => item.id === id);
    change(
      saved && (providerFor(saved)?.id || "custom") === id
        ? saved
        : presetConfig(next),
    );
    setMessage("");
  }
  function input(k, label, attrs = {}) {
    return (
      <label>
        {label}
        <input
          value={c[k] || ""}
          onChange={(e) => update({ [k]: e.target.value })}
          {...attrs}
        />
      </label>
    );
  }
  function chooseTool(tools, name) {
    const props = Object.keys(
      tools.find((t) => t.name === name)?.schema?.properties || {},
    );
    update({
      tools,
      tool: name,
      field:
        props.find((k) =>
          ["prompt", "query", "message", "text", "input"].includes(k),
        ) ||
        props[0] ||
        "",
    });
  }
  async function run(test) {
    setBusy(true);
    setTesting(test);
    setMessage("");
    try {
      const config = { ...c, key: c.key?.trim() || "" };
      if (api) {
        config.model = c.model.trim();
        config.url = c.url.trim();
        if (!config.url || !config.model)
          throw Error(tr("请填写服务地址和模型名称"));
        if (provider && !config.keep && !config.key && !removing)
          throw Error(tr("请先粘贴 ") + tr(provider.name) + tr(" 的 API Key"));
      } else if (!test && (!c.tool || !c.field)) {
        throw Error(tr("请先测试连接，再选择文本生成工具和输入字段"));
      }
      const result = await call(test ? "test" : "config", config);
      if (!test) return done(c.mode, result, removing);
      if (!api) {
        const tools = result.tools;
        chooseTool(
          tools,
          tools.find((t) => t.name === c.tool)?.name || tools[0]?.name || "",
        );
        if (!tools.length) throw Error(tr("已连接，但服务未提供工具"));
      }
      setMessage(
        api
          ? tr("✓ 测试成功，可以保存并启用")
          : tr("✓ 已发现 ") +
              result.tools.length +
              tr(" 个工具，请确认所选工具能生成文本"),
      );
    } catch (e) {
      setMessage(e.message);
    } finally {
      setTesting(false);
      setBusy(false);
    }
  }
  const removing =
    api &&
    provider &&
    saved?.keep &&
    saved.url === c.url &&
    !c.keep &&
    !c.key?.trim();
  return (
    <div className="stack aiForm">
      {api ? (
        <>
          <p>{tr("选择服务商，粘贴 API Key，然后点「保存并启用」。")}</p>
          <label>
            {tr("服务商")}
            <select
              aria-label={tr("服务商")}
              value={providerId}
              onChange={(e) => selectProvider(e.target.value)}
            >
              {providers.map((item) => (
                <option key={item.id} value={item.id}>
                  {tr(item.name)}
                </option>
              ))}
              <option value="custom">{tr("自定义（兼容 OpenAI）")}</option>
            </select>
          </label>
          {!provider && (
            <>
              {input("url", tr("服务地址"), {
                placeholder: "https://example.com/v1",
              })}
              {input("model", tr("模型名称"), {
                placeholder: tr("填写服务商提供的模型 ID"),
              })}
            </>
          )}
        </>
      ) : (
        <>
          <p>
            {tr(
              "仅当你已有能生成文本的 MCP 服务时使用。保存后，AISeller 会用该工具创作。",
            )}
          </p>
          <label>
            {tr("传输方式")}
            <select
              aria-label={tr("传输方式")}
              value={c.transport}
              onChange={(e) => update({ transport: e.target.value })}
            >
              <option value="http">Streamable HTTP</option>
              <option value="stdio">{tr("Stdio · 本地进程")}</option>
            </select>
          </label>
          {stdio ? (
            <>
              <p>
                {tr(
                  "测试和生成时会运行本机程序。只选择可信程序，请勿把密钥放入参数。",
                )}
              </p>
              {input("cmd", tr("可执行文件绝对路径"), {
                placeholder: "/opt/homebrew/bin/node",
              })}
              {input("args", tr("启动参数 · JSON 数组"), {
                placeholder: '["/path/to/server.js"]',
              })}
            </>
          ) : (
            input("url", tr("MCP 服务器 URL"), {
              placeholder: "https://example.com/mcp",
            })
          )}
        </>
      )}
      <div className="aiKey">
        <div className="between">
          <label htmlFor="aiKey">
            {api
              ? "API Key"
              : stdio
                ? tr("MCP_API_KEY 环境变量（可选）")
                : tr("Bearer Token（可选）")}
          </label>
          {api && provider && (
            <button
              className="sub"
              onClick={() =>
                call("link", provider.keyUrl).catch((e) =>
                  setMessage(e.message),
                )
              }
            >
              {tr("去官网获取密钥")}
              <ExternalLink />
            </button>
          )}
        </div>
        <input
          id="aiKey"
          type="password"
          autoComplete="off"
          value={c.key || ""}
          onChange={(e) => update({ key: e.target.value })}
          placeholder={
            c.keep
              ? tr("已加密保存，留空沿用原密钥")
              : api && provider
                ? tr("粘贴 ") + tr(provider.name) + tr(" 的 API Key")
                : tr("如无需密钥，可留空")
          }
        />
        {c.keep && (
          <button
            className="sub"
            onClick={() => update({ keep: false, key: "" })}
          >
            {tr("清除已存密钥（保存后生效）")}
          </button>
        )}
      </div>
      {api && provider && (
        <details key={provider.id}>
          <summary>
            {tr("模型设置 ·")} {c.model || tr("请填写模型名称")}
          </summary>
          {input("model", tr("模型名称"), { placeholder: provider.model })}
        </details>
      )}
      {api && (
        <p>
          {saved?.keep &&
            saved.url !== c.url &&
            tr("保存后会替换原服务商的密钥。")}
          {tr("密钥在本机加密保存。测试会发送一条简短消息，服务商可能收费。")}
        </p>
      )}
      {!api && !!c.tools?.length && (
        <>
          <label>
            {tr("文本生成工具")}
            <select
              value={c.tool}
              onChange={(e) => chooseTool(c.tools, e.target.value)}
            >
              {c.tools.map((t) => (
                <option key={t.name}>{t.name}</option>
              ))}
            </select>
          </label>
          <details>
            <summary>{tr("查看输入结构")}</summary>
            <pre>
              {JSON.stringify(
                c.tools.find((t) => t.name === c.tool)?.schema,
                null,
                2,
              )}
            </pre>
          </details>
          {input("field", tr("提示词字段名"))}
          {input("extra", tr("其他参数 · JSON 对象（请勿填入密钥）"))}
        </>
      )}
      {message && (
        <p role="status" className={message.startsWith("✓") ? "ok" : "err"}>
          {message}
        </p>
      )}
      <div className="end">
        {!removing && (
          <button className="outline" onClick={() => run(true)}>
            {testing && <LoaderCircle className="spin" />}
            {tr("测试连接")}
          </button>
        )}
        <button className="dark" onClick={() => run(false)}>
          {removing ? tr("确认清除密钥") : tr("保存并启用")}
        </button>
      </div>
    </div>
  );
}
