import { tr } from "../shared/locale.mjs";
import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  ExternalLink,
  LoaderCircle,
  Mail,
  Shield,
} from "lucide-react";
import sites from "../shared/platforms.json";
import guide from "../shared/onboarding.json";
import { Modal, call } from "./dialogs";
import { ProductLabel } from "./brand";

const keys = Object.keys(sites);
const callback = "http://127.0.0.1:37685/oauth/callback";
const inboxDomains = [
  "gmail.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "qq.com",
  "163.com",
  "126.com",
  "icloud.com",
  "me.com",
  "yahoo.com",
];
const authorizationLabels = {
  browser: "浏览器授权",
  token: "令牌连接",
  appPassword: "应用密码",
  manual: "官网提交",
};
const validEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

export function onboardingIntent(text) {
  const request =
    /(?:注册|开通|开户|批量绑定|批量连接|批量配置|批量开通|账户开通|账号开通)|\b(?:register|sign up for|set up (?:channels?|accounts?)|connect channels?)\b/i.test(
      text,
    );
  if (
    !request ||
    /^(?:帮我)?(?:写|生成|撰写|翻译)|\b(?:do not|don['’]t|never|write|translate|generate|how (?:do|to))\b/i.test(
      text,
    )
  )
    return null;
  if (
    !/渠道|账号|帐号|账户|邮箱|邮件|\b(?:channels?|accounts?|email)\b|YouTube|Instagram|Facebook|LinkedIn|Bluesky|TikTok|Reddit|DEV\.to|Threads|Mastodon|Discord|Telegram|Product Hunt|Hacker News|Medium|\bX\b/i.test(
      text,
    )
  )
    return null;
  const email =
    text.match(/[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] ||
    "";
  return { email };
}

function localFields(id, email, product) {
  return {
    target:
      id === "mastodon"
        ? "https://mastodon.social"
        : id === "bluesky"
          ? email
          : sites[id].mode === "manual"
            ? product.name
            : "",
    username: "",
    client_id: "",
    client_secret: "",
    token: "",
    reuseApp: "",
    reusePage: "",
  };
}

export function Onboarding({
  project,
  saved,
  initial,
  selected,
  focused = false,
  onConnected,
  remember,
  bindAccount,
  close,
  toast,
  onBusy,
}) {
  const [accounts, setAccounts] = useState(null);
  const [plan, setPlan] = useState(() => ({
    email: initial || saved?.email || "",
    selected: selected?.length ? selected : saved?.selected || keys,
    step: focused ? selected[0] : saved?.step || "",
    progress: saved?.progress || {},
    activeEmail: saved?.activeEmail || saved?.email || "",
    started:
      focused ||
      (selected?.length || initial ? false : saved?.started || false),
    defaults: saved?.defaults ?? true,
  }));
  const [fields, setFields] = useState({});
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [manualToken, setManualToken] = useState(false);
  const [otherLogin, setOtherLogin] = useState(false);
  const [existing, setExisting] = useState("");
  const [done, setDone] = useState(false);
  const api = (action, data) => call("direct", { action, data });
  useEffect(() => {
    api("view")
      .then((view) => setAccounts(view.accounts))
      .catch((e) => setError(e.message));
  }, []);

  const current =
    plan.step && plan.selected.includes(plan.step)
      ? plan.step
      : plan.selected[0];
  const site = sites[current];
  const info = guide[current];
  const existingAccounts =
    accounts?.filter((a) => a.identifier === current) || [];
  const linked = project.localLinks || project.directIds || [];
  function status(id) {
    const entry = plan.progress[id];
    if (
      entry?.accountId &&
      accounts?.some((a) => a.id === entry.accountId) &&
      linked.includes(entry.accountId)
    ) {
      return sites[id].mode === "manual" ? "profile" : "connected";
    }
    if (entry?.state === "opened" || entry?.accountId) return "opened";
    if (entry?.state === "later") return "later";
    return "pending";
  }
  const completed = plan.selected.filter((id) =>
    ["connected", "profile"].includes(status(id)),
  ).length;
  const actual = plan.selected.filter(
    (id) => status(id) === "connected",
  ).length;

  function persist(next) {
    setPlan(next);
    if (!focused) remember(next);
  }
  function advancePlan(next) {
    const index = next.selected.indexOf(current);
    const rest = next.selected
      .slice(index + 1)
      .concat(next.selected.slice(0, index));
    const remaining = rest.find(
      (id) =>
        (!next.progress[id]?.accountId ||
          !accounts?.some((a) => a.id === next.progress[id].accountId)) &&
        next.progress[id]?.state !== "later",
    );
    if (remaining) persist({ ...next, step: remaining });
    else {
      persist(next);
      setDone(true);
    }
  }
  function activate(id) {
    setDone(false);
    persist({ ...plan, step: id });
  }
  useEffect(() => {
    if (!current) return;
    setFields(localFields(current, plan.email, project));
    setManualToken(false);
    setExisting("");
    setError("");
  }, [current, plan.started]);

  function setField(key, value) {
    setFields((prev) => ({ ...prev, [key]: value }));
  }
  function toggle(id) {
    const list = plan.selected.includes(id)
      ? plan.selected.filter((k) => k !== id)
      : [...plan.selected, id];
    persist({ ...plan, selected: keys.filter((k) => list.includes(k)) });
  }
  function start() {
    if (!validEmail(plan.email) || !plan.selected.length) return;
    const email = plan.email.trim();
    const changed = plan.activeEmail !== email;
    const next = {
      ...plan,
      email,
      activeEmail: email,
      progress: changed ? {} : plan.progress,
      started: true,
      step: changed
        ? plan.selected[0]
        : plan.selected.find(
            (id) => !["connected", "profile"].includes(status(id)),
          ) || plan.selected[0],
    };
    persist(next);
    setDone(false);
  }
  async function run(message, fn) {
    setBusy(message);
    onBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
      onBusy(false);
    }
  }
  async function openSignup() {
    await run(tr("正在打开官网…"), async () => {
      await call("onboardingOpen", {
        identifier: current,
        action: "signup",
        email: plan.email,
        instance: fields.target,
      });
      persist({
        ...plan,
        progress: {
          ...plan.progress,
          [current]: { ...plan.progress[current], state: "opened" },
        },
      });
      toast(
        plan.email
          ? tr("邮箱已复制，在浏览器注册页可直接粘贴")
          : tr("已打开官网，请登录或注册"),
      );
    });
  }
  async function finish(account) {
    if (!(await bindAccount(account.id, plan.defaults)))
      throw Error(tr("账号已连接，但产品关联保存失败。可在此重试关联。"));
    if (focused) {
      onConnected(account.id);
      toast(tr("已关联 ") + account.name);
      return;
    }
    const next = {
      ...plan,
      progress: { ...plan.progress, [current]: { accountId: account.id } },
    };
    advancePlan(next);
    toast(account.manual ? tr("提交档案已保存") : tr("已连接 ") + account.name);
  }
  async function connectAccount() {
    await run(
      browser ? tr("在浏览器完成注册或登录和授权…") : tr("正在验证账号…"),
      async () => {
        const result = await api("add", {
          identifier: current,
          ...fields,
          email: plan.email,
          authorization: browser ? "browser" : undefined,
        });
        setAccounts(result.accounts);
        const account = result.accounts.find(
          (a) => a.id === result.connectedId,
        );
        if (!account) throw Error(tr("未能确认账号，请重新打开渠道设置"));
        await finish(account);
      },
    );
  }
  const browser =
    info?.auth === "browser" && (!manualToken || current === "youtube");
  const reusable = existingAccounts.filter(
    (a) => a.reusableApp || a.identifier === "youtube",
  );
  const pageCredentials = ["facebook", "instagram"].includes(current)
    ? (accounts || []).filter(
        (a) =>
          a.identifier !== current &&
          ["facebook", "instagram"].includes(a.identifier),
      )
    : [];
  useEffect(() => {
    if (!focused || !accounts) return;
    if (existingAccounts.length === 1) setExisting(existingAccounts[0].id);
    if (reusable.length === 1) setField("reuseApp", reusable[0].id);
    if (pageCredentials.length === 1)
      setField("reusePage", pageCredentials[0].id);
    setPlan((old) => ({ ...old, defaults: !project.directIds?.length }));
  }, [focused, !!accounts, current]);
  const reuseOnly = focused && existingAccounts.length > 0 && !otherLogin;
  const needsClient = browser && current !== "mastodon";
  const needsSecret = needsClient && ["youtube", "tiktok"].includes(current);
  const profile = info?.auth === "manual";
  const needsTarget =
    ["mastodon", "telegram", "reddit", "bluesky"].includes(current) || profile;
  const hasClient =
    fields.reuseApp ||
    (fields.client_id?.trim() &&
      (!needsSecret || fields.client_secret?.trim()));
  const valid =
    (!needsTarget || fields.target?.trim()) &&
    (profile ||
      (browser
        ? !needsClient || hasClient
        : fields.token?.trim() || fields.reusePage)) &&
    (current !== "reddit" || fields.username?.trim());
  const field = (key, label, placeholder = "", secret = false) => (
    <label key={key}>
      {label}
      <input
        value={fields[key] || ""}
        autoComplete="off"
        type={secret ? "password" : "text"}
        placeholder={placeholder}
        onChange={(e) => setField(key, e.target.value)}
      />
    </label>
  );
  useEffect(() => {
    if (plan.started)
      document
        .querySelector(".onboard-list button.active")
        ?.scrollIntoView({ block: "nearest" });
  }, [current, plan.started, !!accounts]);
  const statusText = {
    connected: tr("已连接"),
    profile: tr("提交档案"),
    opened: tr("待完成"),
    later: tr("稍后"),
    pending: tr("待开通"),
  };

  if (!accounts && plan.started)
    return (
      <Modal title={tr("批量开通渠道")} close={close}>
        <div className="row">
          <LoaderCircle className="spin" />
          {error || tr("正在读取开通进度…")}
        </div>
      </Modal>
    );
  return (
    <Modal
      title={focused ? tr("连接 ") + site.name : tr("批量开通渠道")}
      wide
      close={!busy && close}
    >
      <div className="between">
        <ProductLabel p={project} />
        <small>
          <Shield size={13} /> {focused ? tr("本机保存") : tr("本机保存进度")}
        </small>
      </div>
      {error && (
        <p className="err notice" role="alert">
          {error}
        </p>
      )}
      {!plan.started ? (
        <>
          <p>
            {tr(
              "填写一次注册邮箱，选择想开通的平台。向导会带你依次注册、连接并关联到当前产品。",
            )}
          </p>
          <label>
            {tr("注册邮箱")}
            <div className="onboard-email">
              <Mail size={18} />
              <input
                autoFocus
                type="email"
                placeholder="you@example.com"
                aria-label={tr("注册邮箱")}
                value={plan.email}
                onChange={(e) => persist({ ...plan, email: e.target.value })}
              />
            </div>
          </label>
          <div className="between">
            <b>
              {tr("选择渠道 ·")} {plan.selected.length} / {keys.length}
            </b>
            <div className="row">
              <button
                className="sub"
                onClick={() => persist({ ...plan, selected: keys })}
              >
                {tr("全选")}
              </button>
              <button
                className="sub"
                onClick={() => persist({ ...plan, selected: [] })}
              >
                {tr("清空")}
              </button>
            </div>
          </div>
          <div className="onboard-grid">
            {keys.map((id) => (
              <label
                className={
                  "onboard-choice " +
                  (plan.selected.includes(id) ? "chosen" : "")
                }
                key={id}
              >
                <input
                  type="checkbox"
                  checked={plan.selected.includes(id)}
                  onChange={() => toggle(id)}
                />
                <span>
                  <strong>{sites[id].name}</strong>
                  <small>{tr(authorizationLabels[guide[id].auth])}</small>
                </span>
              </label>
            ))}
          </div>
          <label className="row">
            <input
              type="checkbox"
              checked={plan.defaults}
              onChange={(e) => persist({ ...plan, defaults: e.target.checked })}
            />
            {tr("设为当前产品的默认发布账号（官网提交档案除外）")}
          </label>
          <button
            className="dark"
            disabled={
              !accounts || !validEmail(plan.email) || !plan.selected.length
            }
            onClick={start}
          >
            {tr("开始开通")} <ArrowRight />
          </button>
        </>
      ) : (
        <>
          {!focused && (
            <div className="between">
              <div className="onboard-progress">
                <b>
                  {completed} / {plan.selected.length} {tr("已处理")}
                </b>
                <small>
                  {actual} {tr("个渠道已验证连接")}
                </small>
              </div>
              <button
                className="sub"
                disabled={!!busy}
                onClick={() => {
                  persist({ ...plan, started: false });
                  setDone(false);
                }}
              >
                {tr("编辑邮箱与渠道")}
              </button>
            </div>
          )}
          {!focused && (
            <div className="onboard-track">
              <div
                style={{
                  width:
                    (completed / Math.max(1, plan.selected.length)) * 100 + "%",
                }}
              />
            </div>
          )}
          <div className={"onboard-body" + (focused ? " singleChannel" : "")}>
            <div className="onboard-list">
              {plan.selected.map((id) => (
                <button
                  disabled={!!busy}
                  className={current === id ? "active" : ""}
                  key={id}
                  onClick={() => activate(id)}
                >
                  <span>{sites[id].name}</span>
                  <small
                    className={
                      ["connected", "profile"].includes(status(id)) ? "ok" : ""
                    }
                  >
                    {statusText[status(id)]}
                  </small>
                </button>
              ))}
            </div>
            <div className="onboard-detail" key={current}>
              {done ? (
                <>
                  <h3>{tr("本轮开通进度")}</h3>
                  <p>
                    {tr("已连接")} {actual} {tr("个渠道，另有")}{" "}
                    {completed - actual} {tr("个官网提交档案。剩余")}{" "}
                    {plan.selected.length - completed} {tr("个可随时继续。")}
                  </p>
                  <button className="dark" onClick={close}>
                    {tr("完成")}
                  </button>
                  {completed < plan.selected.length && (
                    <button
                      className="outline"
                      onClick={() =>
                        activate(
                          plan.selected.find(
                            (id) =>
                              !["connected", "profile"].includes(status(id)),
                          ),
                        )
                      }
                    >
                      {tr("继续未完成的渠道")}
                    </button>
                  )}
                </>
              ) : (
                <>
                  <div className="between">
                    <h3>{site.name}</h3>
                    <small>{statusText[status(current)]}</small>
                  </div>
                  <div className="onboardFields">
                    {!reuseOnly && (
                      <div className="notice onboard-hint">{tr(info.hint)}</div>
                    )}
                    <fieldset disabled={!!busy}>
                      {!reuseOnly && (
                        <>
                          {current === "mastodon" &&
                            field(
                              "target",
                              tr("实例地址"),
                              "https://mastodon.social",
                            )}
                          {!focused && (
                            <div className="onboard-emailrow">
                              <Mail size={16} />
                              <span>{plan.email}</span>
                              <button
                                className="sub"
                                onClick={() =>
                                  call("copy", plan.email).then(() =>
                                    toast(tr("邮箱已复制")),
                                  )
                                }
                              >
                                {tr("复制")}
                              </button>
                            </div>
                          )}
                          <button
                            className={focused ? "under" : "outline"}
                            onClick={openSignup}
                          >
                            <ExternalLink />
                            {tr("打开注册 / 登录页面")}
                          </button>
                          {!focused && (
                            <small>
                              {tr(
                                "首次开通请在官网完成邮箱、手机号或验证码验证，并核对账号身份。",
                              )}
                              {inboxDomains.includes(
                                plan.email.split("@").pop().toLowerCase(),
                              ) && (
                                <button
                                  className="under"
                                  onClick={() =>
                                    run(tr("打开邮箱…"), () =>
                                      call("onboardingInbox", plan.email),
                                    )
                                  }
                                >
                                  {tr("打开邮箱")}
                                </button>
                              )}
                            </small>
                          )}
                        </>
                      )}
                      {existingAccounts.length > 0 &&
                        (!focused || reuseOnly) && (
                          <div className="card stack">
                            <label>
                              {tr("复用已连接账号")}
                              <select
                                value={existing}
                                onChange={(e) => setExisting(e.target.value)}
                              >
                                <option value="">{tr("选择已有账号")}</option>
                                {existingAccounts.map((a) => (
                                  <option key={a.id} value={a.id}>
                                    {a.name}
                                    {a.manual ? tr("（官网提交）") : ""}
                                  </option>
                                ))}
                              </select>
                            </label>
                            {reuseOnly && (
                              <small>
                                {tr("使用本机保存的授权，关联到「")}
                                {project.name}
                                {tr("」。不会影响其他产品。")}
                              </small>
                            )}
                            <button
                              className={reuseOnly ? "dark" : "outline"}
                              disabled={!existing}
                              onClick={() =>
                                run(tr("关联账号…"), () =>
                                  finish(
                                    existingAccounts.find(
                                      (a) => a.id === existing,
                                    ),
                                  ),
                                )
                              }
                            >
                              {focused
                                ? tr("使用此账号")
                                : tr("使用此账号并继续")}
                            </button>
                          </div>
                        )}
                      {reuseOnly ? (
                        <button
                          className="sub"
                          onClick={() => setOtherLogin(true)}
                        >
                          {tr("添加其他账号或更新授权")}
                        </button>
                      ) : (
                        <>
                          <div className="between">
                            <b>
                              {profile
                                ? tr("官网提交档案")
                                : browser
                                  ? tr("浏览器授权")
                                  : tr("连接凭据")}
                            </b>
                            {!profile && current !== "mastodon" && (
                              <button
                                className="sub"
                                onClick={() =>
                                  call("onboardingOpen", {
                                    identifier: current,
                                    action: "setup",
                                  })
                                }
                              >
                                <ExternalLink size={13} />
                                {tr("获取配置")}
                              </button>
                            )}
                          </div>
                          {needsClient && reusable.length > 0 && (
                            <label>
                              {tr("开发者应用")}
                              <select
                                value={fields.reuseApp || ""}
                                onChange={(e) =>
                                  setField("reuseApp", e.target.value)
                                }
                              >
                                <option value="">
                                  {tr("使用新的开发者应用")}
                                </option>
                                {reusable.map((a) => (
                                  <option key={a.id} value={a.id}>
                                    {tr("复用")} {a.name} {tr("的应用配置")}
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}
                          {needsClient && !fields.reuseApp && (
                            <>
                              {current === "youtube" && (
                                <button
                                  className="outline"
                                  onClick={() =>
                                    run(
                                      tr("读取 Google OAuth 文件…"),
                                      async () => {
                                        const v = await call("readGoogleOAuth");
                                        if (v)
                                          setFields((old) => ({
                                            ...old,
                                            ...v,
                                          }));
                                      },
                                    )
                                  }
                                >
                                  {tr("导入 Google OAuth JSON")}
                                </button>
                              )}
                              {field(
                                "client_id",
                                current === "tiktok"
                                  ? "Client Key"
                                  : "OAuth Client ID",
                              )}
                              {needsSecret &&
                                field(
                                  "client_secret",
                                  "Client Secret",
                                  "",
                                  true,
                                )}
                              {["x", "tiktok", "reddit"].includes(current) && (
                                <div className="onboard-callback">
                                  <small>
                                    {tr("在开发者应用中添加回调地址")}
                                  </small>
                                  <code>{callback}</code>
                                  <button
                                    className="sub"
                                    onClick={() =>
                                      call("copy", callback).then(() =>
                                        toast(tr("回调地址已复制")),
                                      )
                                    }
                                  >
                                    {tr("复制回调地址")}
                                  </button>
                                </div>
                              )}
                            </>
                          )}
                          {current === "bluesky" &&
                            field(
                              "target",
                              tr("邮箱或 Bluesky 用户名"),
                              plan.email,
                            )}
                          {current === "reddit" && (
                            <>
                              {field("username", tr("Reddit 用户名"), "u/name")}
                              {field("target", tr("目标社区"), "r/SideProject")}
                            </>
                          )}
                          {current === "telegram" &&
                            field(
                              "target",
                              tr("Telegram 目标频道"),
                              "@channel",
                            )}
                          {profile &&
                            field("target", tr("账号备注"), tr("你的账号昵称"))}
                          {pageCredentials.length > 0 && (
                            <label>
                              {tr("关联主页授权")}
                              <select
                                value={fields.reusePage || ""}
                                onChange={(e) =>
                                  setField("reusePage", e.target.value)
                                }
                              >
                                <option value="">
                                  {tr("填写新的主页令牌")}
                                </option>
                                {pageCredentials.map((a) => (
                                  <option key={a.id} value={a.id}>
                                    {tr("复用")} {a.name} {tr("的主页授权")}
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}
                          {!browser &&
                            !profile &&
                            !fields.reusePage &&
                            field(
                              "token",
                              {
                                bluesky: tr("应用密码"),
                                telegram: "Bot Token",
                                discord: tr("频道 Webhook URL"),
                                devto: "DEV API Key",
                                facebook: tr("主页访问令牌"),
                                instagram: tr("主页访问令牌"),
                              }[current] || "Access Token",
                              "",
                              true,
                            )}
                          {info.auth === "browser" && current !== "youtube" && (
                            <button
                              className="sub"
                              onClick={() => {
                                setManualToken(!manualToken);
                                setError("");
                              }}
                            >
                              {manualToken
                                ? tr("改用浏览器授权")
                                : tr("已有令牌？手动连接")}
                            </button>
                          )}
                        </>
                      )}
                    </fieldset>
                  </div>
                  <fieldset className="onboardActions" disabled={!!busy}>
                    {!reuseOnly && (
                      <button
                        className="dark"
                        disabled={!valid}
                        onClick={connectAccount}
                      >
                        {profile
                          ? tr("保存提交档案")
                          : browser
                            ? tr("在浏览器授权并连接")
                            : tr("验证并连接")}
                        <ArrowRight size={16} />
                      </button>
                    )}
                    {profile && (
                      <small>
                        {tr(
                          "此渠道保存的是待官网提交的资料，不代表已获得自动发布权限。",
                        )}
                      </small>
                    )}
                    {!focused && (
                      <button
                        className="sub"
                        onClick={() =>
                          advancePlan({
                            ...plan,
                            progress: {
                              ...plan.progress,
                              [current]: {
                                ...plan.progress[current],
                                state: "later",
                              },
                            },
                          })
                        }
                      >
                        {tr("稍后处理，下一渠道")} <ArrowRight size={14} />
                      </button>
                    )}
                    {focused && !profile && (
                      <label className="row">
                        <input
                          type="checkbox"
                          checked={plan.defaults}
                          onChange={(e) =>
                            setPlan({ ...plan, defaults: e.target.checked })
                          }
                        />
                        {tr("同时设为该产品默认账号")}
                      </label>
                    )}
                  </fieldset>
                </>
              )}
              {busy && (
                <div className="notice row">
                  <LoaderCircle className="spin" />
                  {busy}
                  {browser && busy.includes(tr("浏览器")) && (
                    <button
                      className="sub"
                      onClick={() => api("cancelAuthorization")}
                    >
                      {tr("取消授权")}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </Modal>
  );
}
