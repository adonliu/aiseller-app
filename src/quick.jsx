import { unit, tr, diagnostic } from "../shared/locale.mjs";
import React, { useState, useEffect } from "react";
import {
  Globe2,
  ArrowUpRight,
  LoaderCircle,
  Copy,
  PenLine,
  Send,
  Download,
  Sparkles,
  Monitor,
  ArrowRight,
  Link2,
} from "lucide-react";
import { call, Modal } from "./dialogs";
import { Badge, marketOf } from "./brand";
import { channels, markets, uid } from "./data";
import { writingIntent } from "./intent.mjs";
import {
  standard,
  platformIndex,
  quickPrompt,
  parseQuickResponse,
  quickBodies,
  publicLink,
  findProduct,
  quickAccounts,
  quickSeed,
  webComposer,
  ceiling,
  weight,
} from "./quick.mjs";
import "./quick.css";

export function QuickStart({
  input,
  projects,
  mode,
  modelLabel,
  market,
  close,
  done,
  campaign,
  settings,
}) {
  const [source, setSource] = useState(""),
    [product, setProduct] = useState(null);
  const [url, setUrl] = useState(input.url || ""),
    [goal, setGoal] = useState(input.goal || "");
  const [busy, setBusy] = useState(""),
    [error, setError] = useState("");
  const [notice, setNotice] = useState(""),
    [accounts, setAccounts] = useState([]);
  const [offline, setOffline] = useState(false);
  const [reuse, setReuse] = useState([]);
  const reusable = quickAccounts(
    { localLinks: accounts.map((a) => a.id) },
    accounts,
  );
  const [open, setOpen] = useState(false);
  const local = mode === "local" || offline;
  const existing = product && projects.find((p) => p.id === product.id);
  const collision =
    product &&
    projects.find(
      (p) =>
        p.id !== product.id &&
        p.name.toLowerCase().trim() === product.name.toLowerCase().trim(),
    );
  const linkChoice =
    !existing && reuse.length ? { localLinks: reuse, directIds: reuse } : {};
  const keys = [
    ...new Set([
      ...standard,
      ...(product
        ? quickAccounts({ ...product, ...linkChoice }, accounts).map(
            (a) => a.identifier,
          )
        : []),
    ]),
  ];
  const patch = (change) => {
    setProduct((p) => ({ ...p, ...change }));
    setError("");
  };
  const setData = ({ product: raw, source, warning }, saved) => {
    const match = saved || findProduct(projects, raw);
    const index = writingIntent(goal).index;
    const next = {
      id: uid(),
      color: projects.length % 6,
      files: [],
      audience: "",
      ...raw,
      ...match,
      market: markets[index] || market || marketOf(match || raw),
    };
    if (match) {
      next.desc = match.desc || raw.desc;
      next.url = match.url || raw.url;
      if (raw.seo) next.seo = raw.seo;
    }
    if (source === "site" && raw.seo) next.siteSeoUrl = raw.url;
    setReuse([]);
    setSource(source);
    setProduct(next);
    setNotice(warning || "");
    setError("");
  };
  async function load(v) {
    setBusy(v.url ? tr("正在读取公开网页…") : tr("正在读取产品信息…"));
    setError("");
    try {
      const data = v.url
        ? await call("quickSite", v.url)
        : v.file
          ? await window.dropProduct(v.file).then((r) => {
              if (r.error) throw Error(diagnostic(r.error));
              return r.result;
            })
          : await call("quickPick");
      if (data) {
        if (v.enrich) {
          setNotice(
            diagnostic(data.warning) ||
              (!data.product.desc ? tr("网页里没有找到简介，请补一句。") : ""),
          );
          patch({
            url: data.product.url,
            seo: data.product.seo,
            siteSeoUrl: data.product.url,
            desc: data.product.desc || product.desc,
          });
        } else setData(data);
      } else if (v.pick && !product) close();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  }
  useEffect(() => {
    call("direct", { action: "view" })
      .then((x) => setAccounts(x.accounts))
      .catch(() => {});
    if (input.product)
      setData({ source: "current", product: input.product }, input.product);
    else if (input.url || input.file || input.pick) load(input);
  }, []);
  async function generate(mission = input.mission) {
    if (
      !product ||
      busy ||
      collision ||
      !product.name.trim() ||
      !product.desc.trim()
    )
      return;
    const link = publicLink(product.url);
    if (link === null)
      return setError(tr("请填写公开的官网或下载页地址，或留空。"));
    const p = {
      ...product,
      ...linkChoice,
      name: product.name.trim(),
      desc: product.desc.trim(),
      url: link,
    };
    if (p.siteSeoUrl && p.siteSeoUrl !== link) {
      p.seo = "";
      delete p.siteSeoUrl;
    }
    if (mission) {
      setBusy(tr("正在保存产品…"));
      try {
        await campaign(p, { ...mission, goal: goal.trim() });
      } catch (e) {
        setError(e.message);
      } finally {
        setBusy("");
      }
      return;
    }
    setBusy(
      local
        ? tr("正在整理推广稿…")
        : tr("正在为 ") + keys.length + tr(" 个渠道写稿…"),
    );
    setError("");
    try {
      const response = local
        ? null
        : parseQuickResponse(
            await call("generate", {
              mode,
              prompt: quickPrompt(p, keys, goal),
            }),
            keys,
          );
      await done(p, quickBodies(p, keys, response), local, goal);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  }
  const canRead = !!publicLink(product?.url) && source !== "site";
  const eligible =
    !!product?.desc.trim() && !!product?.name.trim() && !collision;
  return (
    <Modal
      title={product ? tr("准备海外推广") : tr("推广新产品")}
      close={busy && product ? null : close}
    >
      {!product ? (
        busy ? (
          <div className="quickLoading">
            <LoaderCircle className="spin" />
            {busy}
          </div>
        ) : (
          <div className="quickEmpty">
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault();
                if (url.trim()) load({ url });
              }}
            >
              <input
                aria-label={tr("产品网址")}
                placeholder={tr("粘贴产品官网，例如 example.com")}
                autoFocus
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
              <button className="dark" disabled={!url.trim()}>
                {tr("读取官网")}
                <ArrowRight />
              </button>
            </form>
            <button className="outline" onClick={() => load({})}>
              <Monitor />
              {tr("选择 Mac 应用或项目文件夹")}
            </button>
            <p>
              {tr(
                "仅读取公开页面、应用的基本信息或所选文件夹中的文本。不会运行应用，也不会发帖。",
              )}
            </p>
          </div>
        )
      ) : (
        <fieldset disabled={!!busy} className="quickForm">
          <div className="row quickSource">
            <Badge p={product} size={38} />
            <div>
              <b>
                {existing
                  ? tr("沿用已有产品和账号关联")
                  : source === "app"
                    ? tr("已识别 Mac 应用")
                    : source === "site"
                      ? tr("来自产品官网")
                      : tr("来自项目文件夹")}
              </b>
              <small>
                {source === "site"
                  ? product.url
                  : source === "app"
                    ? product.name +
                      (product.appVersion ? " · v" + product.appVersion : "") +
                      tr(" · 未运行应用")
                    : source === "folder"
                      ? product.files.length + tr(" 个片段仅保存在本机")
                      : tr("本次修改会更新产品档案")}
              </small>
            </div>
            {!existing && (
              <button
                className="sub"
                onClick={() => {
                  setProduct(null);
                  setError("");
                  setNotice("");
                }}
              >
                {tr("换一个")}
              </button>
            )}
          </div>
          {notice && <p className="quickNotice">{notice}</p>}
          <div className="row quickFields">
            <label>
              {tr("产品名")}
              <input
                value={product.name}
                maxLength={100}
                onChange={(e) => patch({ name: e.target.value })}
              />
            </label>
            <label>
              {tr("目标市场")}
              <select
                value={product.market}
                onChange={(e) => patch({ market: e.target.value })}
              >
                {markets.map((m) => (
                  <option key={m} value={m}>
                    {tr(m)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {collision && (
            <p className="err">
              {tr("已有同名产品，请换个名称。")}
              {!collision.demo && (
                <button
                  className="under"
                  onClick={() =>
                    setData(
                      { source: "current", product: collision },
                      collision,
                    )
                  }
                >
                  {tr("使用原档案")}
                </button>
              )}
            </p>
          )}
          <label>
            {tr("它能帮用户做什么？")}
            <textarea
              rows={3}
              autoFocus={!product.desc}
              placeholder={tr("例如，把屏幕录制变成带英文字幕的产品演示。")}
              value={product.desc}
              onChange={(e) => patch({ desc: e.target.value })}
            />
          </label>
          <label>
            {tr("官网或下载页（选填）")}
            <div className="row">
              <input
                placeholder="https://…"
                value={product.url || ""}
                onChange={(e) => patch({ url: e.target.value })}
              />
              {canRead && (
                <button
                  type="button"
                  className="outline"
                  onClick={() => load({ url: product.url, enrich: true })}
                >
                  {tr("从官网填写简介")}
                </button>
              )}
            </div>
          </label>
          {/[?#]/.test(product.url) && (
            <p>{tr("推广链接会去掉问号、井号及后面的内容。")}</p>
          )}
          {!existing && reusable.length > 0 && (
            <details className="reuseAccounts">
              <summary>
                {reuse.length
                  ? tr("已选 ") + reuse.length + tr(" 个默认发布账号")
                  : tr("复用已连接的发布账号（选填）")}
              </summary>
              <div>
                {reusable.map((a) => (
                  <label key={a.id} className="row">
                    <input
                      type="checkbox"
                      checked={reuse.includes(a.id)}
                      onChange={(e) =>
                        setReuse(
                          e.target.checked
                            ? [...reuse, a.id]
                            : reuse.filter((id) => id !== a.id),
                        )
                      }
                    />
                    {channels[platformIndex[a.identifier]][0]} · {a.name}
                  </label>
                ))}
              </div>
              <p>
                {tr("勾选后会关联到新产品并设为默认账号。生成文案不会发帖。")}
              </p>
            </details>
          )}
          <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
            <summary>
              {goal
                ? tr("本次要求 · ") + goal.slice(0, 48)
                : tr("受众和本次要求（选填）")}
            </summary>
            <label>
              {tr("目标受众")}
              <input
                value={product.audience || ""}
                placeholder={tr("例如，独立开发者")}
                onChange={(e) => patch({ audience: e.target.value })}
              />
            </label>
            <label>
              {tr("补充要求")}
              <input
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder={tr("例如，强调数据留在本机，邀请用户试用")}
              />
            </label>
          </details>
          {input.mission ? (
            <div className="quickSummary">
              <b>
                {input.mission.days === 1
                  ? tr("单次推广")
                  : (input.mission.days || 7) + tr(" 天推广")}{" "}
                ·{" "}
                {input.mission.start?.replace("T", " ") || tr("下一步核对时间")}
              </b>
              <p>
                {tr(
                  "只保存上面的产品资料。核对账号和文案并确认整轮排期后才会发送。",
                )}
              </p>
            </div>
          ) : (
            <div className="quickSummary">
              <b>
                {keys.map((k) => channels[platformIndex[k]][0]).join("  ·  ")}
              </b>
              {local ? (
                <p>
                  {tr("本机初稿沿用简介原文，不翻译或处理额外要求。")}
                  {mode === "local" && (
                    <button className="under" onClick={settings}>
                      {tr("连接 AI 按市场写稿")}
                    </button>
                  )}
                </p>
              ) : (
                <details>
                  <summary>
                    {tr("向")} {modelLabel}{" "}
                    {tr("发送一次请求，不附带文件 · 查看")}
                  </summary>
                  <pre>{quickPrompt(product, keys, goal)}</pre>
                </details>
              )}
            </div>
          )}
          {error && (
            <p role="alert" className="err">
              {error}
            </p>
          )}
          <div className="between">
            {input.mission ? (
              <small>{tr("下一步选择或连接账号")}</small>
            ) : mode === "local" ? (
              <small>{tr("仅保存草稿，不会发布")}</small>
            ) : (
              <button
                className="sub"
                onClick={() => {
                  setOffline(!offline);
                  setError("");
                }}
              >
                {local ? tr("使用 AI") : tr("只在本机生成")}
              </button>
            )}
            <button
              className="dark"
              disabled={!eligible}
              onClick={() => generate()}
            >
              {busy ? (
                <>
                  <LoaderCircle className="spin" />
                  {busy}
                </>
              ) : (
                <>
                  <Sparkles />
                  {input.mission
                    ? tr("继续核对排期")
                    : tr("生成 ") + keys.length + tr(" 版推广稿")}
                </>
              )}
            </button>
          </div>
        </fieldset>
      )}
      {error && !product && (
        <p role="alert" className="err">
          {error}
        </p>
      )}
    </Modal>
  );
}

function ProductHunt({ body, copy }) {
  const parts = body.split(/^## /m);
  if (parts.shift()?.trim() || parts.length < 3)
    return <div className="quickText">{body}</div>;
  return (
    <div className="phFields">
      {parts.map((v, i) => {
        const [key, ...lines] = v.trim().split("\n");
        const value = lines.join("\n").trim();
        return (
          <div key={i}>
            <div className="between">
              <small>{key}</small>
              <button
                className="sub"
                title={tr("复制 ") + key}
                onClick={() => copy(value)}
              >
                <Copy />
                {tr("复制")}
              </button>
            </div>
            <div className="quickText">{value}</div>
          </div>
        );
      })}
    </div>
  );
}

export function QuickReply({
  turn,
  versions,
  project,
  accounts,
  toast,
  edit,
  preview,
  plan,
  connect,
  rewrite,
  seo,
}) {
  const [picked, select] = useState("");
  const item = versions.find((x) => x.platform === picked) || versions[0];
  if (!item) return <p>{tr("本次推广稿已删除。")}</p>;
  const key = item.platform,
    name = channels[item.ch][0];
  const seed = quickSeed(project, accounts, versions);
  const link = webComposer(item);
  const over = weight(item.body, key) > ceiling(key);
  async function copy(value) {
    try {
      await call("copy", value);
      toast(tr("已复制"));
    } catch (e) {
      toast(e.message);
    }
  }
  async function handoff() {
    try {
      if (!link) await call("copy", item.body);
      await call("link", link || channels[item.ch][2]);
      toast(
        (link ? tr("已打开编辑页") : tr("文案已复制")) +
          tr("，请在官网核对账号并提交"),
      );
    } catch (e) {
      toast(e.message);
    }
  }
  async function exportAll() {
    try {
      const body = versions
        .map((v) => "# " + v.title + "\n\n" + v.body)
        .join("\n\n---\n\n");
      if (
        await call("export", { title: project.name + tr(" 海外推广稿"), body })
      )
        toast(tr("已导出所有版本"));
    } catch (e) {
      toast(e.message);
    }
  }
  return (
    <div className="quickReply">
      <div className="row replyTitle">
        <Badge p={project} size={24} />
        <b>{project.name}</b>
        <span>·</span>
        {versions.length} {unit("版推广稿已保存", versions.length)}
        <div className="spacer" />
        <small>
          {turn.local ? tr("本机初稿 · 保留原文") : tr(item.market)}
        </small>
      </div>
      <div className="quickPaper">
        <div className="quickTabs" aria-label={tr("渠道版本")}>
          {versions.map((v) => (
            <button
              key={v.id}
              aria-pressed={v.id === item.id}
              onClick={() => select(v.platform)}
            >
              {channels[v.ch][0]}
            </button>
          ))}
        </div>
        {key === "producthunt" ? (
          <ProductHunt body={item.body} copy={copy} />
        ) : (
          <div className="quickText">{item.body}</div>
        )}
        {over && (
          <p className="err">{tr("超出本机渠道长度预设，请先精简文案。")}</p>
        )}
        <div className="row quickActions">
          <button className="sub" onClick={() => edit(item)}>
            <PenLine />
            {tr("编辑")}
          </button>
          <button className="sub" onClick={() => copy(item.body)}>
            <Copy />
            {tr("复制全文")}
          </button>
          <div className="spacer" />
          <button
            className={seed ? "outline" : "dark"}
            onClick={handoff}
            disabled={over}
          >
            {link ? tr("带稿打开 ") + name : tr("复制并打开 ") + name}
            <ArrowUpRight />
          </button>
        </div>
      </div>
      <div className="row quickBottom">
        <button className="sub" onClick={plan}>
          <ArrowRight />
          {tr("持续推广")}
        </button>
        <button className="sub" onClick={exportAll}>
          <Download />
          {tr("导出全部")}
        </button>
        {project.seo && (
          <button className="sub" onClick={seo}>
            <Globe2 />
            {tr("官网 SEO 检查")}
          </button>
        )}
        {turn.local && (
          <button
            className="sub"
            title={tr("根据产品档案重新生成各渠道版本")}
            onClick={rewrite}
          >
            <Sparkles />
            {tr("用 AI 改写")}
          </button>
        )}
        <div className="spacer" />
        {seed ? (
          <button className="dark" onClick={() => preview(seed)}>
            <Send />
            {tr("预览分发 ·")} {seed.values.ids.length}{" "}
            {unit("个账号", seed.values.ids.length)}
          </button>
        ) : (
          key !== "producthunt" && (
            <button className="sub" onClick={() => connect(key)}>
              <Link2 />
              {tr("连接")} {name} {tr("直发")}
            </button>
          )
        )}
      </div>
      <small className="quickFoot">
        {seed
          ? tr("将预览 ") +
            [
              ...new Set(
                accounts
                  .filter((a) => seed.values.ids.includes(a.id))
                  .map((a) => channels[platformIndex[a.identifier]][0]),
              ),
            ].join(tr("、")) +
            tr(" 的对应文案。确认前不会发布。")
          : tr("使用浏览器登录的账号，在官网确认后发布。")}
        {!turn.link ? tr(" 生成时未提供产品链接。") : ""}
      </small>
    </div>
  );
}
