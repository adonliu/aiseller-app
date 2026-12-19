const {
  campaignPreview,
  enqueueCampaign,
  manageCampaign,
  recordMetrics,
} = require("./campaign.cjs");
const fs = require("node:fs"),
  path = require("node:path");
const { randomUUID, createHash } = require("node:crypto");
const { adaptDirect } = require("./prepare.cjs");
const sites = require("../shared/platforms.json");
const { inspect, convert } = require("./publish.cjs");
const {
  connectDirect,
  checkConnection,
  deliver,
  refreshTikTok,
  refreshCredential,
} = require("./direct.cjs");
const packages = [
  "youtube",
  "instagram",
  "x",
  "linkedin",
  "facebook",
  "threads",
  "bluesky",
  "tiktok",
].map((identifier) => ({
  identifier,
  id: "export-" + identifier,
  provider: sites[identifier].name,
  name: "导出文件",
  supported: true,
  offline: true,
}));
const hash = (data) =>
  createHash("sha256").update(JSON.stringify(data)).digest("hex");
async function digest(file) {
  const h = createHash("sha256");
  for await (const chunk of fs.createReadStream(file)) h.update(chunk);
  return h.digest("hex");
}
function makeLocal({
  read,
  write,
  pick,
  open,
  encrypt,
  decrypt,
  root,
  reveal,
  media,
  checkTargets,
  authorized = () => true,
  send = deliver,
  connect = connectDirect,
}) {
  const files = new Map();
  function renewable(secret) {
    return !!(
      secret?.refresh_token ||
      (secret?.oauth?.refreshToken && secret.oauth.expiresAt)
    );
  }
  const refreshing = new Map();
  let authorization;
  let running = false,
    writing = false;
  const accounts = () => read("direct-accounts") || [];
  const jobs = () => read("direct-jobs") || [];
  const save = (list) => write("direct-jobs", list);
  function view() {
    return {
      connected: true,
      accounts: accounts().map(({ secret, ...rest }) => rest),
      packages,
      jobs: jobs(),
      base: "本机直连",
    };
  }
  async function add(data) {
    if (data?.reuseApp) {
      const previous = accounts().find(
        (a) =>
          a.id === data.reuseApp &&
          a.identifier === data.identifier &&
          (a.reusableApp || a.identifier === "youtube"),
      );
      if (!previous) throw Error("请重新选择开发者应用");
      const secret = JSON.parse(decrypt(previous.secret));
      data = {
        ...data,
        client_id: secret.client_id || secret.oauth?.clientId,
        client_secret: secret.client_secret || secret.oauth?.clientSecret,
      };
    }
    if (data?.reusePage) {
      const other = accounts().find(
        (a) =>
          a.id === data.reusePage &&
          a.identifier !== data.identifier &&
          ["facebook", "instagram"].includes(a.identifier) &&
          ["facebook", "instagram"].includes(data.identifier),
      );
      if (!other) throw Error("请选择关联的 Facebook 主页凭据");
      data = { ...data, token: JSON.parse(decrypt(other.secret)).token };
    }
    authorization = new AbortController();
    let result;
    try {
      result = await connect(data, open, authorization.signal);
    } finally {
      authorization = null;
    }
    const { secret, ...entry } = result;
    const list = accounts();
    const old = list.find(
      (x) => x.identifier === entry.identifier && x.remote === entry.remote,
    );
    const record = {
      ...entry,
      id: old?.id || randomUUID(),
      supported: true,
      canRefresh: renewable(secret),
      checkedAt: entry.manual ? undefined : Date.now(),
      reusableApp: !!(secret?.client_id || secret?.oauth?.clientId),
      browserAuthorized: !!(
        secret?.client_id ||
        secret?.oauth ||
        data?.authorization === "browser"
      ),
      ...(secret?.oauth?.expiresAt
        ? { expiresAt: secret.oauth.expiresAt }
        : {}),
      secret: entry.manual ? null : encrypt(JSON.stringify(secret)),
    };
    write("direct-accounts", [record, ...list.filter((x) => x !== old)]);
    return { ...view(), connectedId: record.id };
  }
  function remove(id) {
    if (
      jobs().some((j) =>
        j.rows.some(
          (r) =>
            r.id === id &&
            ["WAITING", "PAUSED", "SENDING", "PENDING"].includes(r.state),
        ),
      )
    )
      throw Error("请先取消此账号的待发任务，或等待上传结束");
    write(
      "direct-accounts",
      accounts().filter((x) => x.id !== id),
    );
    return view();
  }
  async function video(pid) {
    if (media) return media.select(pid, "direct");
    const file = await pick();
    if (!file) return;
    const v = await inspect(file),
      token = randomUUID();
    if (files.size >= 10) files.delete(files.keys().next().value);
    files.set(token, v);
    return { ...v, file: undefined, token };
  }
  function prepare(data) {
    if (data.type !== "export") checkTargets?.("direct", data.pid, data.ids);
    let v = null;
    if (data.format !== "text") {
      v = media ? media.resolve(data, "direct") : files.get(data.token);
      if (!v) throw Error("请重新选择视频");
      const stat = fs.statSync(v.file);
      if (stat.size !== v.size || stat.mtimeMs !== v.mtimeMs)
        throw Error("原视频已变化，请重新选择");
    } else if (data.type === "export") throw Error("离线视频导出需要选择视频");
    const source = data.type === "export" ? packages : accounts();
    const targets = source.filter((x) => data.ids.includes(x.id));
    if (!targets.length || targets.length !== data.ids.length)
      throw Error("请选择有效目标");
    const rows = targets.map((a) => {
      const row = adaptDirect(a, v, data);
      if (a.identifier === "youtube" && Buffer.byteLength(row.content) > 5000) {
        let text = "";
        for (const c of row.content) {
          if (Buffer.byteLength(text + c) > 4997) break;
          text += c;
        }
        row.content = text + "…";
        row.cut = true;
      }

      return row;
    });
    return {
      rows,
      fingerprint: hash([v, rows, data.type, data.date, data.pid]),
    };
  }
  const directory = (id) => path.join(root, id);
  function location(id, layout) {
    if (
      !/^[0-9a-f-]{36}$/.test(id) ||
      !["1080:1920", "1920:1080"].includes(layout)
    )
      throw Error("无效任务");
    return path.join(directory(id), layout.replace(":", "x") + ".mp4");
  }
  async function create(d) {
    const { rows, fingerprint } = prepare(d);
    if (
      !["now", "schedule", "export", "draft"].includes(d.type) ||
      d.fingerprint !== fingerprint ||
      rows.some((x) => x.warning)
    )
      throw Error("请重新预览分发内容");
    if (d.type === "schedule" && !(Date.parse(d.date) > Date.now()))
      throw Error("请选择未来的发布时间");
    if (
      ["now", "schedule"].includes(d.type) &&
      jobs().some(
        (j) =>
          j.fingerprint === fingerprint &&
          j.rows.some((r) => !["CANCELLED", "FAILED"].includes(r.state)),
      )
    )
      throw Error("已有相同的发布任务，请查看发布记录");
    const v =
        d.format === "text"
          ? null
          : media
            ? media.resolve(d, "direct")
            : files.get(d.token),
      id = randomUUID(),
      folder = directory(id);
    const state =
      d.type === "export"
        ? "EXPORTED"
        : d.type === "draft"
          ? "LOCAL_DRAFT"
          : "WAITING";
    const job = {
      id,
      fingerprint,
      pid: d.pid,
      name:
        v?.name ||
        "文字 · " +
          (d.articleTitle?.trim() || d.caption.trim().split("\n")[0]).slice(
            0,
            36,
          ),
      format: v ? "video" : "text",
      type: d.type,
      base: "此 Mac",
      date: d.type === "schedule" ? d.date : new Date().toISOString(),
      rows: rows.map((r) => ({ ...r, state })),
    };
    await fs.promises.mkdir(folder, { recursive: true, mode: 0o700 });
    try {
      for (const layout of new Set(rows.map((r) => r.layout).filter(Boolean))) {
        const output = location(id, layout);
        await convert(v.file, layout, output);
        const checksum = await digest(output);
        for (const r of job.rows.filter((x) => x.layout === layout)) {
          r.checksum = checksum;
          const max = { telegram: 50000000, discord: 10000000 }[
            r.settings.__type
          ];
          if (max && fs.statSync(output).size > max)
            throw Error(
              r.provider +
                " 超过本机上传预设 " +
                max / 1000000 +
                " MB，请压缩视频或取消此目标",
            );
        }
      }
      for (const r of job.rows) {
        fs.writeFileSync(
          path.join(folder, r.settings.__type + "-" + r.id + ".txt"),
          [r.settings.title, r.content].filter(Boolean).join("\n\n"),
          { mode: 0o600 },
        );
      }
      if (prepare(d).fingerprint !== fingerprint)
        throw Error("来源或账号已变化，请重新预览");
      fs.writeFileSync(
        path.join(folder, "manifest.json"),
        JSON.stringify(
          rows.map((r) => ({
            ...r,
            video: r.layout ? path.basename(location(id, r.layout)) : null,
          })),
          null,
          2,
        ),
      );
      save([job, ...jobs()]);
    } catch (e) {
      await fs.promises.rm(folder, { recursive: true, force: true });
      throw e;
    }
    if (state === "EXPORTED") await reveal(folder);
    kick();
    return view();
  }
  function update(id, index, patch) {
    const list = jobs(),
      j = list.find((x) => x.id === id);
    if (!j) throw Error("任务不存在");
    Object.assign(j.rows[index], patch);
    save(list);
  }
  async function credentials(id) {
    if (refreshing.has(id)) return refreshing.get(id);
    const promise = (async () => {
      const account = accounts().find((a) => a.id === id);
      if (!account) throw Error("账号已移除");
      if (account.manual) throw Error("官网提交档案没有发布授权");
      let prior;
      try {
        prior = JSON.parse(decrypt(account.secret));
      } catch {
        throw Error("无法读取本机凭据，请检查系统钥匙串或重新连接此账号");
      }
      const current = await refreshCredential(prior);
      if (current !== prior) {
        const list = accounts();
        const latest = list.find((a) => a.id === id);
        if (!latest || latest.secret !== account.secret)
          throw Error("授权已变化，请重试");
        latest.secret = encrypt(JSON.stringify(current));
        latest.expiresAt = current.oauth.expiresAt;
        latest.canRefresh = renewable(current);
        write("direct-accounts", list);
      }
      return { ...account, secret: current };
    })();
    refreshing.set(id, promise);
    try {
      return await promise;
    } finally {
      refreshing.delete(id);
    }
  }
  async function verify(id) {
    const account = await credentials(id);
    await checkConnection(account);
    const list = accounts();
    const latest = list.find((a) => a.id === id);
    if (!latest) throw Error("账号已移除");
    latest.checkedAt = Date.now();
    latest.canRefresh = renewable(account.secret);
    write("direct-accounts", list);
    return view();
  }
  async function tick() {
    if (running) return;
    running = true;
    try {
      while (authorized()) {
        const job = jobs()
          .reverse()
          .find(
            (j) =>
              Date.parse(j.date) <= Date.now() &&
              j.rows.some((x) => x.state === "WAITING"),
          );
        if (!job) return;
        // A sleeping Mac must never send an entire week of missed posts in a burst.
        if (job.campaign && Date.now() - Date.parse(job.date) > 6 * 3600000) {
          const list = jobs();
          manageCampaign(list, {
            pid: job.pid,
            cid: job.campaign.id,
            op: "pause",
          });
          for (const r of list.find((j) => j.id === job.id).rows)
            if (r.state === "PAUSED") r.error = "错过发布时间，请重新安排";
          save(list);
          continue;
        }
        const index = job.rows.findIndex((x) => x.state === "WAITING"),
          row = job.rows[index];
        let marked = false;
        try {
          checkTargets?.("direct", job.pid, [row.id]);
          const a = accounts().find((x) => x.id === row.id);
          if (!a) throw Error("账号已移除");
          if (a.manual) {
            if (sites[a.identifier]?.mode !== "manual")
              throw Error("请重新选择提交档案");
            update(job.id, index, { state: "HANDOFF" });
            continue;
          }
          const file = row.layout ? location(job.id, row.layout) : null;
          if (file && !fs.existsSync(file)) throw Error("任务视频已被移除");
          update(job.id, index, { state: "PENDING" });
          if (file && row.checksum !== (await digest(file)))
            throw Error("本机视频副本已变化，请新建发布任务");
          const auth = await credentials(a.id);
          if (!authorized()) {
            update(job.id, index, { state: "WAITING" });
            return;
          }
          const response = await send(auth, row, file, job.id, () => {
            update(job.id, index, { state: "SENDING" });
            marked = true;
          });
          update(job.id, index, response);
        } catch (e) {
          const uncertain =
            marked && !e.rejected && !/平台 HTTP 4\d\d/.test(e.message);
          update(job.id, index, {
            state: uncertain ? "UNKNOWN" : "FAILED",
            error: uncertain
              ? "请先到渠道核实，避免重复提交"
              : e.message.slice(0, 160),
          });
        }
      }
    } finally {
      running = false;
    }
  }
  function kick() {
    tick().catch(() => console.error("本地发布队列读取失败"));
  }
  function recover() {
    const list = jobs();
    let changed = false;
    for (const j of list)
      for (const r of j.rows) {
        if (r.state === "PENDING" || r.state === "SENDING") {
          r.state = r.state === "PENDING" ? "WAITING" : "UNKNOWN";
          changed = true;
        }
      }
    if (changed) save(list);
    kick();
  }
  function control({ id, op, index }) {
    const list = jobs(),
      job = list.find((x) => x.id === id);
    if (!job) throw Error("任务不存在");
    if (op === "folder" && !job.campaign) return reveal(directory(id));
    if (op === "complete") {
      const row = job.rows[index];
      if (!["HANDOFF", "INBOX"].includes(row?.state))
        throw Error("该任务无需人工确认");
      row.state = "MANUAL_DONE";
    }
    if (op === "start") {
      if (
        job.type !== "draft" ||
        job.rows.some((r) => r.state !== "LOCAL_DRAFT")
      )
        throw Error("此草稿已处理");
      if (job.rows.some((r) => !accounts().some((a) => a.id === r.id)))
        throw Error("原账号已移除，请新建任务");
      checkTargets?.(
        "direct",
        job.pid,
        job.rows.map((x) => x.id),
      );
      job.type = "now";
      job.date = new Date().toISOString();
      for (const r of job.rows) r.state = "WAITING";
    }
    if (op === "cancel")
      for (const r of job.rows) {
        if (["WAITING", "PAUSED"].includes(r.state)) r.state = "CANCELLED";
      }
    if (op === "retry") {
      if (job.rows[index]?.state !== "FAILED")
        throw Error("仅允许重试已确认失败的任务");
      checkTargets?.("direct", job.pid, [job.rows[index].id]);
      Object.assign(job.rows[index], { state: "WAITING", error: "" });
    }
    save(list);
    kick();
    return view();
  }
  async function refresh({ id, index }) {
    const job = jobs().find((j) => j.id === id);
    const row = job?.rows[index];
    if (!row?.postId || !["TT_PENDING", "INBOX"].includes(row.state))
      throw Error("无法查询该记录");
    const a = accounts().find(
      (a) => a.id === row.id && a.identifier === "tiktok",
    );
    if (!a) throw Error("请重新连接原 TikTok 账号");
    const result = await refreshTikTok(await credentials(a.id), row.postId);
    update(id, index, result);
    return view();
  }
  function previewCampaign(plan) {
    const p = read("workspace")?.projects.find((x) => x.id === plan.pid);
    return campaignPreview(plan, accounts(), checkTargets, p);
  }
  const actions = {
    previewCampaign,
    scheduleCampaign(plan) {
      const preview = previewCampaign(plan);
      save(enqueueCampaign(plan, preview, jobs()));
      kick();
      return view();
    },
    manageCampaign(input) {
      const list = jobs();
      manageCampaign(list, input);
      save(list);
      return view();
    },
    async xMetrics(input) {
      const rows = await require("./insights.cjs").getXMetrics(
        jobs(),
        input,
        credentials,
      );
      const list = jobs();
      recordMetrics(list, { ...input, rows }, "X");
      save(list);
      return rows.length;
    },
    metrics(input) {
      const list = jobs();
      recordMetrics(list, input);
      save(list);
      return view();
    },
    verify,
    refresh,
    video,
    preview: prepare,
    publish: create,
    add,
    remove,
    control,
  };
  async function handle({ action, data }) {
    if (action === "view") return view();
    if (action === "cancelAuthorization") {
      authorization?.abort();
      return true;
    }
    if (writing || !Object.hasOwn(actions, action))
      throw Error("请等待上个操作完成");
    writing = true;
    try {
      return await actions[action](data);
    } finally {
      writing = false;
    }
  }
  return {
    handle,
    tick,
    recover,
    active: (pid) =>
      writing ||
      jobs().some(
        (j) =>
          j.pid === pid &&
          j.rows.some((x) =>
            ["WAITING", "PENDING", "PAUSED", "SENDING"].includes(x.state),
          ),
      ),
  };
}
module.exports = { makeLocal };
