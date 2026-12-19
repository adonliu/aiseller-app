import { tr, diagnostic, dateLocale, jobName } from "../shared/locale.mjs";
import guide from "../shared/onboarding.json";
import React, { useState } from "react";
import {
  Plus,
  ExternalLink,
  Monitor,
  ShieldCheck,
  FolderOpen,
  X,
  RefreshCw,
} from "lucide-react";
import { call, Modal } from "./dialogs";
import sites from "../shared/platforms.json";
import "./accounts.css";
const providers = {
  x: [
    "X",
    "使用具备 users.read、tweet.read、tweet.write 和 media.write 的 OAuth 2.0 用户令牌。应用令牌不可用，需有平台 API 额度。",
    "https://console.x.com/",
    "#161615",
    "𝕏",
  ],
  instagram: [
    "Instagram",
    "使用 Facebook Login for Business 的主页令牌。主页需关联 Instagram 专业账号，并授予 instagram_basic、instagram_content_publish 和 pages_read_engagement。",
    "https://developers.facebook.com/docs/instagram-platform/content-publishing/",
    "#cf3880",
    "◎",
  ],
  facebook: [
    "Facebook",
    "使用具备 pages_manage_posts 和 pages_read_engagement 的主页令牌。支持主页文字和 Reels，个人动态不可用。",
    "https://developers.facebook.com/tools/explorer/",
    "#1877f2",
    "f",
  ],
  linkedin: [
    "LinkedIn",
    "使用个人 OAuth 令牌，需 openid、profile 和 w_member_social。以个人身份公开发布。",
    "https://www.linkedin.com/developers/apps",
    "#0a66c2",
    "in",
  ],
  threads: [
    "Threads",
    "授权 threads_basic、threads_content_publish。可发文字。视频需提供无密钥的公开 HTTPS 直链，平台将自行读取。",
    "https://developers.facebook.com/docs/threads/",
    "#131313",
    "@",
  ],
  bluesky: [
    "Bluesky",
    "使用 bsky.social 托管账号和专用应用密码，视频需账号具有上传权限。",
    "https://bsky.app/settings/app-passwords",
    "#0085ff",
    "B",
  ],
  reddit: [
    "Reddit",
    "需获批的 Reddit API 应用和 identity、submit 授权。每次绑定一个社区，可重复添加。推广前请核对社区和商业使用许可。",
    "https://support.reddithelp.com/hc/en-us/articles/16160319875092-Reddit-Data-API-Wiki",
    "#ff4500",
    "r",
  ],
  devto: [
    "DEV.to",
    "在 DEV 设置的扩展页面创建 API Key。将以你的个人身份发布 Markdown 文章。",
    "https://dev.to/settings/extensions",
    "#161615",
    "D",
  ],
  tiktok: [
    "TikTok",
    "需要 user.info.basic 和 video.upload 授权。视频传到 TikTok 收件箱后，需在 TikTok 中填写文案并完成发布。",
    "https://developers.tiktok.com/docs/en/content-posting-api-reference-upload-video",
    "#161615",
    "♪",
  ],
  producthunt: [
    "Product Hunt",
    "为产品首发准备标题、文案和素材。在官网选择产品、检查资料后提交。",
    "https://help.producthunt.com/en/articles/479557-how-to-post-a-product",
    "#da552f",
    "P",
  ],
  hackernews: [
    "Hacker News",
    "准备 Show HN 文字，在官网检查标题、产品链接与社区规范后提交。",
    "https://news.ycombinator.com/showhn.html",
    "#ff6600",
    "Y",
  ],
  medium: [
    "Medium",
    "准备文章并到 Medium 编辑器完成发布。Medium 已停止支持旧版 API。",
    "https://medium.com/new-story",
    "#272625",
    "M",
  ],
  youtube: [
    "YouTube",
    "在 Google Cloud 启用 YouTube Data API v3，创建桌面应用 OAuth 客户端。授权在系统浏览器完成。",
    "https://console.cloud.google.com/apis/credentials",
    "#e73535",
    "▶",
  ],
  telegram: [
    "Telegram",
    "在 BotFather 创建机器人，将其设为频道管理员并允许发布消息。支持公开频道名或数字频道 ID。",
    "https://core.telegram.org/bots/features#creating-a-new-bot",
    "#229ed9",
    "➤",
  ],
  discord: [
    "Discord",
    "在目标频道的「编辑频道 → 整合 → Webhook」里创建并复制 URL。请使用普通文字频道。",
    "https://support.discord.com/hc/en-us/articles/228383668-Intro-to-Webhooks",
    "#5865f2",
    "D",
  ],
  mastodon: [
    "Mastodon",
    "在实例「首选项 → 开发」创建应用，令牌需具备 read:accounts、write:media 和 write:statuses 权限。按公开可见发布。",
    "https://docs.joinmastodon.org/client/token/",
    "#6b5adb",
    "M",
  ],
};
function savedStatus(a) {
  if (a.manual) return tr("仅保存备注，须到官网提交");
  if (a.canRefresh === undefined && a.browserAuthorized && a.expiresAt)
    return tr("已保存，可检查连接");
  if (
    a.canRefresh === false &&
    a.expiresAt &&
    a.expiresAt <= Date.now() + 60000
  )
    return tr("授权已到期或即将到期，请更新");
  const renewal = a.canRefresh || a.identifier === "youtube";
  return (
    (renewal
      ? tr("发布时按需续期")
      : a.expiresAt
        ? tr("有效至 ") + new Date(a.expiresAt).toLocaleDateString(dateLocale)
        : tr("已加密保存，失效后需更新")) +
    (a.identifier === "tiktok" ? tr(" · 仅上传到收件箱") : "")
  );
}

export function DirectAccounts({
  accounts,
  project,
  products,
  jobs,
  linked,
  apply,
  run,
  api,
  S,
  toast,
  initialProvider,
  openOnboarding,
  clearError,
}) {
  const first = accounts.find((a) => linked.includes(a.id)) || accounts[0];
  const defaults = project.directIds || [];
  const defaultFirst = !accounts.some(
    (a) => !a.manual && linked.includes(a.id) && defaults.includes(a.id),
  );
  const [id, I] = useState(
      Object.hasOwn(sites, initialProvider)
        ? initialProvider
        : first?.identifier || "youtube",
    ),
    [d, D] = useState({}),
    [adding, setAdding] = useState(false),
    [makeDefault, setDefault] = useState(defaultFirst),
    [remove, R] = useState(null);
  const saved = accounts.filter((a) => a.identifier === id);
  const form = adding || !saved.length;
  function switchPanel(next, editing = false) {
    clearError();
    I(next);
    D({});
    setAdding(editing);
    setDefault(defaultFirst);
  }
  function toggle(account, flag, on) {
    const id = account.id;
    const links = new Set(linked),
      preferred = new Set(defaults);
    if (flag === "linked") {
      if (on) links.add(id);
      else {
        links.delete(id);
        preferred.delete(id);
      }
    } else if (on) {
      preferred.add(id);
      links.add(id);
    } else preferred.delete(id);
    apply([...links], [...preferred]);
  }
  const [name, hint, url] = providers[id];
  const manual = sites[id].mode === "manual";
  function field(k, label, secret = false, placeholder = "") {
    return (
      <label>
        {label}
        <input
          type={secret ? "password" : "text"}
          autoComplete="off"
          placeholder={placeholder}
          value={d[k] || ""}
          onChange={(e) =>
            D({
              ...d,
              [k]: manual ? e.target.value : e.target.value.trim(),
            })
          }
        />
      </label>
    );
  }
  const valid = manual
    ? d.target?.trim()
    : id === "youtube"
      ? d.client_id && d.client_secret
      : d.token &&
        (!["telegram", "mastodon", "bluesky", "reddit"].includes(id) ||
          d.target) &&
        (id !== "reddit" || d.username);
  return (
    <>
      <div className="accountLayout">
        <div className="channelPicker">
          <div className="platformTitle">
            <h3>{tr("此 Mac 直接连接渠道")}</h3>
            <small>
              {tr("已保存")} {accounts.length} {tr("个账号及档案")}
            </small>
          </div>
          <div className="platformGrid">
            {Object.entries(sites).map(([key, site]) => {
              const [title, , , color, icon] = providers[key];
              const count = accounts.filter((a) => a.identifier === key).length;
              return (
                <button
                  key={key}
                  aria-pressed={id === key}
                  className={"outline " + (id === key ? "chosen" : "")}
                  onClick={() => switchPanel(key)}
                >
                  <span style={{ background: color }}>{icon}</span>
                  <div>
                    <b>{title}</b>
                    <small>{tr(site.badge)}</small>
                  </div>
                  {count > 0 && <strong>{count}</strong>}
                </button>
              );
            })}
          </div>
        </div>
        <div
          className="channelPanel card stack"
          key={id + (form ? "-form" : "-saved")}
        >
          <div className="between channelHeading">
            <h3>
              {name} ·{" "}
              {form
                ? manual
                  ? tr("官网提交档案")
                  : tr("添加或更新授权")
                : tr("已保存 ") + saved.length + tr(" 个")}
            </h3>
            {form && saved.length > 0 ? (
              <button className="sub" onClick={() => switchPanel(id)}>
                {tr("返回账号")}
              </button>
            ) : (
              openOnboarding && (
                <button
                  className={
                    guide[id].auth === "browser"
                      ? "outline preferredLogin"
                      : "sub"
                  }
                  onClick={() => openOnboarding(id)}
                >
                  {guide[id].auth === "browser"
                    ? tr("浏览器授权")
                    : tr("连接向导")}
                </button>
              )
            )}
          </div>
          {form ? (
            <>
              <p>
                {tr(hint)}{" "}
                <button className="under" onClick={() => call("link", url)}>
                  {tr("打开相关页面")}
                </button>
              </p>
              {manual ? (
                <>
                  {field(
                    "target",
                    tr("本机账号备注"),
                    false,
                    tr("例如：创始人账号"),
                  )}
                  <small>
                    {tr("不会登录或验证此账号。到官网后请确认当前身份。")}
                  </small>
                </>
              ) : id === "youtube" ? (
                <>
                  {field(
                    "client_id",
                    "OAuth Client ID",
                    false,
                    "…apps.googleusercontent.com",
                  )}
                  {field("client_secret", "Client Secret", true)}
                </>
              ) : (
                <>
                  {id === "bluesky" &&
                    field(
                      "target",
                      tr("Bluesky 用户名"),
                      false,
                      "studio.bsky.social",
                    )}
                  {id === "reddit" && (
                    <>
                      {field("username", tr("Reddit 用户名"), false, "u/name")}
                      {field("target", tr("目标社区"), false, "r/SideProject")}
                    </>
                  )}
                  {id === "telegram" &&
                    field(
                      "target",
                      tr("目标频道"),
                      false,
                      tr("@channel 或 -100…"),
                    )}
                  {id === "mastodon" &&
                    field(
                      "target",
                      tr("实例地址"),
                      false,
                      "https://mastodon.social",
                    )}
                  {field(
                    "token",
                    {
                      discord: tr("频道 Webhook URL"),
                      telegram: "Bot Token",
                      mastodon: "Access Token",
                      facebook: tr("主页访问令牌"),
                      instagram: tr("主页访问令牌"),
                      devto: "DEV API Key",
                      bluesky: tr("应用密码"),
                    }[id] || tr("OAuth 用户访问令牌"),
                    true,
                  )}
                </>
              )}
              {!manual && (
                <label className="row channelDefault">
                  <input
                    type="checkbox"
                    checked={makeDefault}
                    onChange={(e) => setDefault(e.target.checked)}
                  />
                  {tr("设为当前产品的默认发布账号")}
                </label>
              )}
              <div className="channelFoot">
                <small className="row">
                  <ShieldCheck size={15} />
                  {manual
                    ? tr("只保存提交资料，不能自动发帖")
                    : tr("凭据加密保存在这台 Mac，重启后可继续使用")}
                </small>
                <button
                  className="dark"
                  disabled={!valid}
                  onClick={() =>
                    run(
                      id === "youtube"
                        ? tr("请在浏览器中选择频道并授权…")
                        : manual
                          ? tr("正在保存备注…")
                          : tr("正在验证账号…"),
                      async () => {
                        const x = await api("add", { ...d, identifier: id });
                        D({});
                        await S(x, !manual && makeDefault);
                        setAdding(false);
                        toast(
                          manual
                            ? tr("档案已保存，需到官网提交")
                            : name +
                                tr(" 已保存并关联到「") +
                                project.name +
                                tr("」"),
                        );
                      },
                    )
                  }
                >
                  <Plus />
                  {manual ? tr("保存档案") : tr("连接 ") + name}
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="channelSaved">
                {saved.map((a) => {
                  const lock = jobs.some((j) =>
                    j.rows.some(
                      (r) =>
                        r.id === a.id &&
                        ["WAITING", "PAUSED", "SENDING", "PENDING"].includes(
                          r.state,
                        ),
                    ),
                  );
                  const checked = linked.includes(a.id);
                  const others = products.filter(
                    (p) =>
                      p.id !== project.id &&
                      (p.localLinks ?? p.directIds ?? []).includes(a.id),
                  );
                  return (
                    <div className="savedIdentity" key={a.id}>
                      <div className="between">
                        <b>
                          {a.name}
                          {a.manual ? tr(" · 官网提交") : ""}
                        </b>
                        {!a.manual && (
                          <button
                            className="sub"
                            onClick={() =>
                              run(tr("正在检查授权，不会发帖…"), async () => {
                                await S(await api("verify", a.id));
                                toast(
                                  tr("已确认 ") +
                                    a.name +
                                    tr(" 的身份，未发布内容"),
                                );
                              })
                            }
                          >
                            <RefreshCw size={14} />
                            {tr("检查连接")}
                          </button>
                        )}
                      </div>
                      <small>{savedStatus(a)}</small>
                      {a.checkedAt && !a.manual && (
                        <small>
                          {tr("上次验证身份 ·")}{" "}
                          {new Date(a.checkedAt).toLocaleString(dateLocale)}
                        </small>
                      )}
                      {others.length > 0 && (
                        <small>
                          {tr("也用于")}{" "}
                          {others.map((x) => x.name).join(tr("、"))}
                        </small>
                      )}
                      <div className="row savedActions">
                        <label className="row">
                          <input
                            type="checkbox"
                            disabled={checked && lock}
                            checked={checked}
                            onChange={(e) =>
                              toggle(a, "linked", e.target.checked)
                            }
                          />
                          {tr("关联当前产品")}
                        </label>
                        {!a.manual && (
                          <label className="row defaultChoice">
                            <input
                              type="checkbox"
                              checked={checked && defaults.includes(a.id)}
                              onChange={(e) =>
                                toggle(a, "default", e.target.checked)
                              }
                            />
                            {tr("默认")}
                          </label>
                        )}
                        <div className="spacer" />
                        <button
                          className="sub"
                          disabled={lock}
                          onClick={() => R(a)}
                        >
                          {tr("移除")}
                        </button>
                      </div>
                      {lock && (
                        <small>{tr("有待发任务，暂不可解除关联。")}</small>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="channelFoot">
                <small>
                  {manual
                    ? tr("发布时需前往官网完成提交。")
                    : tr("勾选后自动保存。再次连接同一账号可更新授权。")}
                </small>
                <button
                  className="outline"
                  onClick={() => switchPanel(id, true)}
                >
                  <Plus />
                  {manual ? tr("添加提交档案") : tr("添加账号或更新授权")}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
      {remove && (
        <Modal title={tr("移除本机账号？")} close={() => R(null)}>
          <p>
            {remove.provider} · {remove.name}
            {tr(
              "。移除后，所有产品都无法再使用此账号。平台上的授权不会被撤销。",
            )}
          </p>
          <button
            className="dark"
            onClick={() => {
              R(null);
              run(tr("移除本机记录"), async () =>
                S(await api("remove", remove.id)),
              );
            }}
          >
            {tr("确认移除")}
          </button>
        </Modal>
      )}
    </>
  );
}
export function LocalRecords({ jobs, run, api, S, types }) {
  const states = {
    EXPORTED: tr("本地素材包"),
    LOCAL_DRAFT: tr("本地草稿"),
    PAUSED: tr("已暂停"),
    WAITING: tr("等待执行"),
    PENDING: tr("准备上传"),
    SENDING: tr("上传中"),
    PUBLISHED: tr("已发布"),
    UPLOADED: tr("已上传 · 平台处理中"),
    FAILED: tr("失败"),
    UNKNOWN: tr("待核实"),
    CANCELLED: tr("已取消"),
    TT_PENDING: tr("已上传 · 待平台处理"),
    INBOX: tr("已送达 TikTok 收件箱"),
    HANDOFF: tr("待官网提交"),
    MANUAL_DONE: tr("已手动完成"),
  };
  const [draft, D] = useState(null),
    [handoff, H] = useState(null);
  function action(op, id, index) {
    run(tr("处理任务"), async () => {
      const result = await api("control", { op, id, index });
      if (result) S(result);
    });
  }
  return (
    <>
      <p>
        {tr(
          "本机任务每 10 秒检查一次。退出或休眠期间不会执行，普通到期任务会在下次运行时补发，连续推广错过 6 小时会暂停。视频副本保存在本机素材目录。",
        )}
      </p>
      {!jobs.length && (
        <div className="empty">
          <Monitor />
          {tr("此项目还没有本机任务")}
        </div>
      )}
      {jobs.map((j) => (
        <div key={j.id} id={"job-" + j.id} className="card stack">
          <div className="between">
            <div>
              <b>
                {jobName(j.name)} · {types[j.type]}
              </b>
              <p>{new Date(j.date).toLocaleString(dateLocale)}</p>
            </div>
            <div className="row">
              {j.type === "draft" && (
                <button className="dark" onClick={() => D(j)}>
                  {tr("发布草稿")}
                </button>
              )}
              {j.rows.some((x) => ["WAITING", "PAUSED"].includes(x.state)) && (
                <button
                  className="outline"
                  onClick={() => action("cancel", j.id)}
                >
                  <X />
                  {tr("取消待发")}
                </button>
              )}
              {!j.campaign && (
                <button
                  className="outline"
                  onClick={() => action("folder", j.id)}
                >
                  <FolderOpen />
                  {tr("打开素材目录")}
                </button>
              )}
            </div>
          </div>
          {j.rows.map((r, i) => (
            <div className="account between" key={r.id}>
              <span>
                {r.provider} · {r.name}
                <p>{diagnostic(r.error)}</p>
                {r.postId && !r.url && (
                  <small>
                    {tr("回执")} {r.postId}
                  </small>
                )}
              </span>
              <div className="row">
                <span
                  className={
                    r.state === "FAILED"
                      ? "err"
                      : ["UNKNOWN", "HANDOFF", "INBOX", "TT_PENDING"].includes(
                            r.state,
                          )
                        ? "muted"
                        : "ok"
                  }
                >
                  {states[r.state]}
                </span>
                {["TT_PENDING", "INBOX"].includes(r.state) && (
                  <button
                    className="sub"
                    onClick={() =>
                      run(tr("查询 TikTok 状态"), async () =>
                        S(await api("refresh", { id: j.id, index: i })),
                      )
                    }
                  >
                    <RefreshCw />
                    {tr("刷新状态")}
                  </button>
                )}
                {["HANDOFF", "INBOX"].includes(r.state) && (
                  <button
                    className="outline"
                    onClick={() => H({ row: r, index: i, id: j.id })}
                  >
                    {tr("继续发布")}
                  </button>
                )}
                {r.state === "FAILED" && (
                  <button
                    className="outline"
                    onClick={() => action("retry", j.id, i)}
                  >
                    <RefreshCw />
                    {tr("重试发布")}
                  </button>
                )}
                {r.url && (
                  <button className="under" onClick={() => call("link", r.url)}>
                    <ExternalLink size={14} /> {tr("查看")}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      ))}
      {handoff && (
        <Modal
          title={handoff.row.provider + tr(" · 完成发布")}
          close={() => H(null)}
        >
          <b>{handoff.row.name}</b>
          <p>{diagnostic(handoff.row.note)}</p>
          {handoff.row.settings.title && (
            <div className="between">
              <b>{handoff.row.settings.title}</b>
              <button
                className="under"
                onClick={() => call("copy", handoff.row.settings.title)}
              >
                {tr("复制标题")}
              </button>
            </div>
          )}
          <pre>{handoff.row.content}</pre>
          <div className="between">
            <button
              className="outline"
              onClick={async () => {
                await call("copy", handoff.row.content);
                const url = sites[handoff.row.settings.__type].compose;
                if (url) await call("link", url);
              }}
            >
              {handoff.row.state === "INBOX"
                ? tr("复制文案")
                : tr("复制正文并打开官网")}
            </button>
            <button
              className="dark"
              onClick={() => {
                action("complete", handoff.id, handoff.index);
                H(null);
              }}
            >
              {tr("我已手动完成")}
            </button>
          </div>
        </Modal>
      )}
      {draft && (
        <Modal title={tr("立即发布本机草稿？")} close={() => D(null)}>
          <b>{jobName(draft.name)}</b>
          {draft.rows.map((x) => (
            <div key={x.id}>
              <strong>
                {x.provider} · {x.name} {x.settings.type}
              </strong>
              <p>{diagnostic(x.note)}</p>
              <pre>
                {x.settings.title}
                {"\n"}
                {x.content}
              </pre>
            </div>
          ))}
          <p>
            {tr(
              "直连内容可能公开。官网提交只准备材料，TikTok 需在收件箱完成。",
            )}
          </p>
          <button
            className="dark"
            onClick={() => {
              action("start", draft.id);
              D(null);
            }}
          >
            {tr("确认立即发布")}
          </button>
        </Modal>
      )}
    </>
  );
}
