import { tr } from "../shared/locale.mjs";
import React, { useEffect, useState } from "react";
import { RefreshCw, FolderOpen, ChevronDown, ChevronUp } from "lucide-react";

export function Cli({ saved, done, call, onBusyChange, onUseApi }) {
  const [rows, setRows] = useState([]),
    [id, setId] = useState(saved?.id || ""),
    [path, setPath] = useState(saved?.file || ""),
    [model, setModel] = useState(saved?.model || ""),
    [result, setResult] = useState(null),
    [advanced, setAdvanced] = useState(false),
    [busy, setBusy] = useState("scan"),
    [error, setError] = useState("");

  const row = rows.find((x) => x.id === id);
  const config = {
    id,
    file: path.trim(),
    model: model.trim(),
    manual: !!path.trim() && path.trim() !== row?.file,
  };
  const active = result || (config.manual ? null : row);
  const detected = rows.filter(
    (x) =>
      x.file ||
      (x.id === id && config.file) ||
      (x.id === saved?.id && saved.manual && saved.file),
  );
  const loggedOut = active?.auth === "未登录";
  const scanning = busy === "scan";

  async function run(action, fn) {
    setBusy(action);
    setError("");
    // Discovery can take several seconds. Keep the other connection tabs usable.
    if (action !== "scan") onBusyChange?.(true);
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
      if (action !== "scan") onBusyChange?.(false);
    }
  }
  function choose(x, restore = true) {
    const old = restore && saved?.id === x.id ? saved : null;
    setId(x.id);
    setPath((old?.manual && old.file) || x.file || "");
    setModel(old?.model || "");
    setResult(null);
    setError("");
  }
  function scan(refresh) {
    run("scan", async () => {
      const list = await call("cliList", refresh);
      setRows(list);
      const current = list.find((x) => x.id === id);
      if (refresh && current && (current.file || config.manual)) {
        if (!config.manual) setPath(current.file);
        setResult(null);
        return;
      }
      const next =
        (current?.file || saved?.manual ? current : null) ||
        list.find((x) => x.auth === "已登录") ||
        list.find((x) => x.version && x.auth !== "未登录") ||
        list.find((x) => x.file) ||
        list[0];
      if (next) choose(next);
    });
  }
  useEffect(() => {
    scan(false);
  }, []);
  function changePath(v) {
    setPath(v);
    setResult(null);
    setModel("");
    setError("");
  }
  function toggleAdvanced() {
    if (advanced && !config.file && detected.length)
      choose(detected.find((x) => x.id === id) || detected[0]);
    setAdvanced(!advanced);
  }
  function status() {
    if (!config.file) return tr("请在下方选择程序文件。");
    if (active?.error)
      return tr("无法启动这个工具，请检查安装情况后重新检测。");
    if (loggedOut) return tr("请先打开 {0} 登录，然后重新检测。", row.name);
    if (active?.auth === "已登录") return tr("已登录，可直接使用当前账号。");
    if (active?.auth === "会话已建立") return tr("连接成功，可以启用。");
    if (!active) return tr("已手动选择程序，可在高级设置中检测登录。");
    if (result) return tr("程序可用，未能确认登录状态，请在工具内检查。");
    return tr("请确认已在这个工具里登录，登录后即可启用。");
  }
  return (
    <fieldset disabled={!!busy} className="cli">
      <p>{tr("使用电脑上已登录的 AI 工具，无需在这里填写密钥。")}</p>
      <div className="cliBox">
        <div className="between">
          <strong role="status">
            {scanning
              ? tr("正在查找电脑上的 AI 工具…")
              : advanced || detected.length
                ? tr("选择 AI 工具")
                : error
                  ? tr("检测未完成")
                  : tr("未找到 AI 工具")}
          </strong>
          <button className="sub" onClick={() => scan(true)}>
            <RefreshCw className={scanning ? "spin" : ""} />
            <span>{tr("重新检测")}</span>
          </button>
        </div>
        {row && (advanced || detected.length > 0) ? (
          <>
            <select
              aria-label={tr("选择 CLI")}
              value={id}
              onChange={(e) =>
                choose(rows.find((x) => x.id === e.target.value))
              }
            >
              {(advanced ? rows : detected).map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                  {!detected.includes(x) && tr(" · 手动选择程序")}
                </option>
              ))}
            </select>
            <p
              role="status"
              className={
                loggedOut || active?.error
                  ? "err"
                  : ["已登录", "会话已建立"].includes(active?.auth)
                    ? "ok"
                    : ""
              }
            >
              {status()}
            </p>
          </>
        ) : !scanning && !error ? (
          <p>
            {tr(
              "请先安装并登录 Codex CLI、Claude Code 等工具，再点「重新检测」。已有密钥也可以直接用 API Key。",
            )}
          </p>
        ) : null}
      </div>
      {row && (
        <div className="between">
          <button
            className="sub"
            aria-expanded={advanced}
            onClick={toggleAdvanced}
          >
            {advanced ? <ChevronUp /> : <ChevronDown />}
            <span>{tr("高级设置")}</span>
          </button>
          {config.file && (
            <small>
              {model.trim() ? tr("使用自选模型") : tr("使用默认模型")}
            </small>
          )}
        </div>
      )}
      {row && advanced && (
        <div className="cliBox">
          <div className="between">
            <strong>{tr("程序位置")}</strong>
            <button className="sub" onClick={() => choose(row, false)}>
              {tr("恢复自动查找")}
            </button>
          </div>
          <div className="row">
            <input
              aria-label={tr("CLI 路径")}
              placeholder={tr("输入完整路径，或点击右侧选择程序文件")}
              value={path}
              onChange={(e) => changePath(e.target.value)}
            />
            <button
              title={tr("选择可执行文件")}
              className="icon"
              onClick={() =>
                run("pick", async () => {
                  const f = await call("cliPick");
                  if (f) changePath(f);
                })
              }
            >
              <FolderOpen />
            </button>
          </div>
          <div className="between">
            <small>
              {[
                row.file === config.file && tr(row.via),
                active?.version && "v" + active.version,
              ]
                .filter(Boolean)
                .join(" · ")}
            </small>
            <button
              disabled={!config.file}
              className="under"
              onClick={() =>
                run("check", async () =>
                  setResult(await call("cliCheck", config)),
                )
              }
            >
              {busy === "check" ? tr("检测中…") : tr("检测登录与模型")}
            </button>
          </div>
          <p>{tr("只选择你信任的程序。检测可能会联网并创建空对话。")}</p>
          {active?.models?.length > 0 && (
            <label>
              {tr("选择模型")}
              <select
                aria-label={tr("候选模型")}
                value={active.models.includes(model) ? model : ""}
                onChange={(e) => setModel(e.target.value)}
              >
                <option value="">{tr("使用默认模型")}</option>
                {active.models.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          )}
          <label>
            {tr("模型 ID（选填）")}
            <input
              placeholder={tr("留空使用工具的默认模型")}
              value={model}
              onChange={(e) => setModel(e.target.value)}
            />
          </label>
        </div>
      )}
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
      {row && config.file ? (
        <>
          <p>
            {tr("生成时，资料会发送给所选工具的 AI 服务商，可能消耗账号额度。")}
          </p>
          <div className="end">
            <button
              className="dark"
              disabled={loggedOut || !!active?.error}
              onClick={() =>
                run("save", async () =>
                  done("cli", await call("cliSave", config)),
                )
              }
            >
              {busy === "save" ? tr("正在启用…") : tr("保存并启用")}
            </button>
          </div>
        </>
      ) : !scanning && onUseApi ? (
        <div className="end">
          <button className="dark" onClick={onUseApi}>
            {tr("改用 API Key")}
          </button>
        </div>
      ) : null}
    </fieldset>
  );
}
